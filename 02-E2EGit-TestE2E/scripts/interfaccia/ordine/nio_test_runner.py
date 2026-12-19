#!/usr/bin/env python3
"""Runner NIO a singolo test (<t, t>) in modalita' entire-suite per Playwright.

Implementa il protocollo di Wei et al. (ICSE '22, "Preempting Flaky Tests via
Non-Idempotent-Outcome Tests") adattato a Playwright senza modificare i test
delle repository: esegue l'intera suite in un singolo container con AppServer
persistente, ripetendo ciascun test due volte consecutive nello stesso worker
(`--workers=1 --retries=0 --repeat-each=2 -g "<regex>$"`).

Salva i risultati in `<results_root>/<commit_sha>/`:
  - nio_test_runs.csv
  - nio_test_results.csv
  - nio_test_summary.txt
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
from datetime import datetime
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import time

from .analyzer import _short, is_fail, is_pass
from .runner import (
    AppServer,
    _append_csv,
    _chmod,
    _extra_pw_args,
    _is_cypress,
    _load_json,
    _pw_cmd,
    _pw_env,
    _strip_pw_filters,
)

NIO_RUNS_FIELDS = [
    "run_id",
    "repo",
    "commit_sha",
    "mode",
    "total_tests",
    "total_executions",
    "idempotent_pass",
    "nio_candidate",
    "fail_then_pass",
    "always_fail",
    "other",
    "duration_ms",
]

NIO_RESULTS_FIELDS = [
    "run_id",
    "test_rank",
    "repeat_idx",
    "test_id",
    "file",
    "project",
    "start_time",
    "status",
    "duration_ms",
    "error_summary",
]


def _js_regex_escape(s: str) -> str:
    """Esegue l'escape dei soli metacaratteri RegExp JavaScript."""
    return re.sub(r"([.*+?^${}()|[\]\\/])", r"\\\1", s)


def _load_csv(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _has_project_flag(test_cmd: str, extra_args: list[str]) -> bool:
    if re.search(r"(?:^|\s)--project(?:=|\s|$)", test_cmd):
        return True
    return any(a == "--project" or a.startswith("--project=") for a in extra_args)


def discover_tests(cfg: dict, test_dir: str) -> list[dict]:
    """Scopre tutti i singoli test Playwright nell'ordine nativo della suite."""
    if _is_cypress(cfg):
        raise RuntimeError(
            "nio_test_runner supporta solo Playwright: Cypress non dispone di -g e --repeat-each nativi."
        )

    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
        tmp = Path(tf.name)
    try:
        cmd = _pw_cmd(cfg["test_cmd"], [*_extra_pw_args(cfg), "--list", "--reporter=json"])
        res = subprocess.run(
            cmd,
            shell=True,
            cwd=test_dir,
            env=_pw_env({"PLAYWRIGHT_JSON_OUTPUT_NAME": str(tmp)}),
            capture_output=True,
            text=True,
        )
        data = _load_json(tmp, res.stdout)
        if not data:
            raise RuntimeError(
                f"Discovery test fallito (exit={res.returncode}): {(res.stderr or res.stdout)[-400:]}"
            )

        tests: list[dict] = []
        seen: set[tuple[str, str, str]] = set()

        def walk(suites: list[dict], parents: tuple[str, ...] = (), suite_file: str = "") -> None:
            for s in suites:
                title = s.get("title") or ""
                titles = (*parents, title) if title else parents
                cur_file = suite_file or s.get("file") or ""
                for sp in s.get("specs", []):
                    sp_title = sp.get("title") or ""
                    full_parts = [p for p in (*titles, sp_title) if p]
                    test_id = " > ".join(full_parts)
                    file_name = cur_file or sp.get("file") or ""
                    grep_parts = full_parts
                    if (
                        file_name
                        and len(full_parts) > 1
                        and Path(full_parts[0]).name == Path(file_name).name
                    ):
                        grep_parts = full_parts[1:]
                    grep_regex = r"(?:^|\s)" + r"\s+".join(_js_regex_escape(p) for p in grep_parts) + "$"
                    for t in sp.get("tests", []):
                        proj = t.get("projectName", "")
                        dedup_key = (proj, file_name, test_id)
                        if dedup_key in seen:
                            continue
                        seen.add(dedup_key)
                        tests.append({
                            "file": file_name,
                            "project": proj,
                            "test_id": test_id,
                            "grep_parts": full_parts,
                            "grep_regex": grep_regex,
                        })
                walk(s.get("suites", []), titles, cur_file)

        walk(data.get("suites", []))
        return tests
    finally:
        tmp.unlink(missing_ok=True)


def _extract_repeat_rows(
    data: dict,
    run_id: str,
    target_file: str,
    target_test_id: str,
    target_project: str,
    test_rank: int,
) -> list[dict]:
    """Estrae tutte le ripetizioni di un singolo test dal report JSON di Playwright."""
    matched: list[dict] = []

    def walk(suites: list[dict], parents: tuple[str, ...] = (), suite_file: str = "") -> None:
        for s in suites:
            title = s.get("title") or ""
            titles = (*parents, title) if title else parents
            cur_file = suite_file or s.get("file") or ""
            for sp in s.get("specs", []):
                sp_title = sp.get("title") or ""
                tid = " > ".join(p for p in (*titles, sp_title) if p)
                file_name = cur_file or sp.get("file") or ""
                target_ids = {target_test_id}
                if " > " in target_test_id:
                    head, tail = target_test_id.split(" > ", 1)
                    if target_file and Path(head).name == Path(target_file).name:
                        target_ids.add(tail)
                if tid not in target_ids:
                    continue
                if target_file and file_name:
                    actual_file = file_name.replace("\\", "/").lstrip("./")
                    expected_file = target_file.replace("\\", "/").lstrip("./")
                    if not (
                        actual_file == expected_file
                        or actual_file.endswith("/" + expected_file)
                        or expected_file.endswith("/" + actual_file)
                    ):
                        continue
                for t in sp.get("tests", []):
                    proj = t.get("projectName", "")
                    if target_project and proj and proj != target_project:
                        continue
                    r = (t.get("results") or [{}])[0]
                    raw_err = ((r.get("error") or {}).get("message") or "").splitlines()[:1]
                    err = re.sub(r"\x1b\[[0-9;]*m", "", raw_err[0])[:240] if raw_err else ""
                    matched.append({
                        "run_id": run_id,
                        "test_rank": test_rank,
                        "repeat_idx": 0,
                        "test_id": tid,
                        "file": file_name or target_file,
                        "project": proj or target_project,
                        "start_time": r.get("startTime", ""),
                        "status": r.get("status", t.get("status", "skipped")),
                        "duration_ms": r.get("duration", 0),
                        "error_summary": err,
                        "_idx": len(matched),
                    })
            walk(s.get("suites", []), titles, cur_file)

    walk(data.get("suites", []))
    matched.sort(key=lambda row: (row["start_time"] or "~", row["_idx"]))
    for idx, row in enumerate(matched, start=1):
        row["repeat_idx"] = idx
        row.pop("_idx", None)
    return matched


def _classify_pairs(pairs: list[tuple[str, str]]) -> str:
    """Classifica un test secondo Wei et al. (ICSE '22) dato l'elenco delle coppie (s1, s2)."""
    if not pairs:
        return "OTHER"
    if all(is_pass(s1) and is_fail(s2) for s1, s2 in pairs):
        return "NIO_CANDIDATE"
    if all(is_pass(s1) and is_pass(s2) for s1, s2 in pairs):
        return "IDEMPOTENT_PASS"
    if all(is_fail(s1) and is_fail(s2) for s1, s2 in pairs):
        return "ALWAYS_FAIL"
    if all(is_fail(s1) and is_pass(s2) for s1, s2 in pairs):
        return "FAIL_THEN_PASS"
    if any(is_pass(s) for p in pairs for s in p) and any(is_fail(s) for p in pairs for s in p):
        return "MIXED_FLAKY"
    return "OTHER"


def analyze_nio_test_dir(nio_dir: Path) -> dict:
    """Analizza nio_test_runs.csv + nio_test_results.csv e genera nio_test_summary.txt."""
    nio_dir = Path(nio_dir)
    runs = _load_csv(nio_dir / "nio_test_runs.csv")
    rows = _load_csv(nio_dir / "nio_test_results.csv")
    if not runs or not rows:
        return {}

    by_run_test: dict[tuple[str, str], list[dict]] = defaultdict(list)
    file_of: dict[str, str] = {}
    for row in rows:
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        file_of[key] = row["file"]
        by_run_test[(row["run_id"], key)].append(row)

    by_test_runs: dict[str, list[tuple[str, str, str, str, str, str]]] = defaultdict(list)
    incomplete_keys: set[str] = set()
    for (rid, key), rlist in by_run_test.items():
        rlist.sort(key=lambda x: (int(x.get("repeat_idx") or 0), x.get("start_time") or ""))
        if len(rlist) >= 2:
            s1, s2 = rlist[0]["status"], rlist[1]["status"]
            e2 = rlist[1].get("error_summary", "")
            by_test_runs[key].append((rid, s1, s2, _short(s1), _short(s2), e2))
        else:
            incomplete_keys.add(key)

    all_keys = sorted(set(by_test_runs) | incomplete_keys)
    counts = {
        "IDEMPOTENT_PASS": 0,
        "NIO_CANDIDATE": 0,
        "FAIL_THEN_PASS": 0,
        "ALWAYS_FAIL": 0,
        "MIXED_FLAKY": 0,
        "OTHER": 0,
    }
    groups: dict[str, list[tuple[str, str, list[tuple[str, str]], str]]] = defaultdict(list)

    for key in all_keys:
        if key in incomplete_keys and key not in by_test_runs:
            counts["OTHER"] += 1
            groups["OTHER"].append((key, file_of.get(key, ""), [], "missing_repeat_execution"))
            continue
        r_entries = by_test_runs[key]
        raw_pairs = [(s1, s2) for _, s1, s2, *_ in r_entries]
        short_pairs = [(a, b) for _, _, _, a, b, _ in r_entries]
        if key in incomplete_keys:
            cls = "OTHER"
            err = "incomplete_repeat_in_some_run"
        else:
            cls = _classify_pairs(raw_pairs)
            err = next((e2 for _, s1, s2, _, _, e2 in r_entries if is_fail(s2) and e2), "")
            if not err:
                err = next((e2 for *_, e2 in r_entries if e2), "")
        counts[cls] += 1
        groups[cls].append((key, file_of.get(key, ""), short_pairs, err))

    total = sum(counts.values())
    nio_rate = (counts["NIO_CANDIDATE"] / total * 100.0) if total else 0.0
    total_dur_s = sum(int(float(r.get("duration_ms") or 0)) for r in runs) / 1000.0

    lines = [
        f"=== Analisi NIO Singolo Test (<t, t>, Wei et al. ICSE '22): {nio_dir.name} ===",
        f"Run registrate: {len(runs)} | Test unici: {total} | NIO Candidate Rate: {nio_rate:.2f}% | Durata totale: {total_dur_s:.1f}s",
        "",
        *(f"  - {k:16s}: {v}" for k, v in counts.items()),
    ]
    if groups["NIO_CANDIDATE"]:
        lines.append(f"\n[NIO_CANDIDATE] ({len(groups['NIO_CANDIDATE'])}):")
        for k, _, pairs, err in groups["NIO_CANDIDATE"]:
            lines.append(f"  * {k} | pairs={pairs} | err={err[:120]}")
    if groups["FAIL_THEN_PASS"]:
        lines.append(f"\n[FAIL_THEN_PASS - NON NIO (brittle/flaky al 1o giro)] ({len(groups['FAIL_THEN_PASS'])}):")
        for k, _, pairs, _ in groups["FAIL_THEN_PASS"]:
            lines.append(f"  * {k} | pairs={pairs}")
    if groups["ALWAYS_FAIL"]:
        lines.append(f"\n[ALWAYS_FAIL] ({len(groups['ALWAYS_FAIL'])}):")
        for k, _, pairs, err in groups["ALWAYS_FAIL"]:
            lines.append(f"  * {k} | pairs={pairs} | err={err[:120]}")
    if groups["MIXED_FLAKY"]:
        lines.append(f"\n[MIXED_FLAKY] ({len(groups['MIXED_FLAKY'])}):")
        for k, _, pairs, _ in groups["MIXED_FLAKY"]:
            lines.append(f"  * {k} | pairs={pairs}")
    if groups["OTHER"]:
        lines.append(f"\n[OTHER] ({len(groups['OTHER'])}):")
        for k, _, pairs, err in groups["OTHER"]:
            lines.append(f"  * {k} | pairs={pairs} | note={err[:120]}")

    summary_path = nio_dir / "nio_test_summary.txt"
    summary_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    _chmod(summary_path, 0o666)
    return {
        "commit_sha": nio_dir.name,
        "runs": len(runs),
        "duration_s": round(total_dur_s, 2),
        "total_tests": total,
        **counts,
        "nio_rate_pct": round(nio_rate, 2),
        "groups": dict(groups),
    }


def run_nio_entire_suite(
    cfg: dict,
    test_dir: str,
    results_root: str,
    commit_sha: str,
    file_filter: str | None = None,
    grep_filter: str | None = None,
    mode: str = "ENTIRE_SUITE",
    run_tag: str | None = None,
) -> dict:
    """Esegue ciascun test <t, t> (--repeat-each=2) in ordine sulla stessa istanza AppServer."""
    tests = discover_tests(cfg, test_dir)
    if file_filter:
        tests = [t for t in tests if file_filter in t["file"]]
    if grep_filter:
        tests = [t for t in tests if grep_filter in t["test_id"]]

    root = Path(results_root)
    out_dir = root / commit_sha
    out_dir.mkdir(parents=True, exist_ok=True)
    _chmod(root, 0o777)
    _chmod(out_dir, 0o777)

    tag = run_tag or mode.upper()
    run_id = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{tag}"
    reset_cmd = (cfg.get("reset_cmd") or "").strip()
    single_timeout_s = int(cfg.get("single_test_timeout_s") or min(int(cfg.get("file_timeout_s") or 900), 180))
    raw_test_timeout = cfg.get("test_timeout_ms")
    test_timeout_ms = int(raw_test_timeout) if raw_test_timeout else None
    server_timeout = int(cfg.get("server_timeout_s") or 45)
    extra_args = _extra_pw_args(cfg)
    base_cmd = _strip_pw_filters(cfg["test_cmd"])
    has_proj = _has_project_flag(cfg["test_cmd"], extra_args)
    app_cwd = cfg.get("app_cwd") or test_dir
    server = AppServer(cfg.get("app_start_cmd"), cfg.get("app_url"), app_cwd, timeout_s=server_timeout)

    all_rows: list[dict] = []
    run_counts = {
        "IDEMPOTENT_PASS": 0,
        "NIO_CANDIDATE": 0,
        "FAIL_THEN_PASS": 0,
        "ALWAYS_FAIL": 0,
        "OTHER": 0,
    }
    t0 = time.time()

    print(
        f"\n>>> Run NIO Singolo Test [{run_id}] | mode={mode.upper()} | test={len(tests)} | server_esterno={server.enabled}",
        flush=True,
    )
    if reset_cmd:
        print(f"[Reset] {reset_cmd}", flush=True)
        subprocess.run(reset_cmd, shell=True, cwd=app_cwd, check=False)

    with server:
        for test_rank, item in enumerate(tests, start=1):
            fname = item["file"]
            tid = item["test_id"]
            proj = item["project"]
            pattern = f"(?:^|/){re.escape(fname.replace(chr(92), '/').lstrip('./'))}$"
            pw_flags = [
                *extra_args,
                shlex.quote(pattern),
                "-g",
                shlex.quote(item["grep_regex"]),
                "--workers=1",
                "--retries=0",
                "--repeat-each=2",
                "--reporter=json",
            ]
            if proj and not has_proj:
                pw_flags.append(f"--project={shlex.quote(proj)}")
            if test_timeout_ms:
                pw_flags.append(f"--timeout={test_timeout_ms}")
            cmd = _pw_cmd(base_cmd, pw_flags)
            run_env = _pw_env({"PLAYWRIGHT_JSON_OUTPUT_NAME": ""}, server.enabled)

            with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
                tmp = Path(tf.name)
            run_env["PLAYWRIGHT_JSON_OUTPUT_NAME"] = str(tmp)

            rows_for_test: list[dict] = []
            try:
                res = subprocess.run(
                    cmd,
                    shell=True,
                    cwd=test_dir,
                    env=run_env,
                    capture_output=True,
                    text=True,
                    timeout=single_timeout_s,
                )
                data = _load_json(tmp, res.stdout)
                if data:
                    rows_for_test = _extract_repeat_rows(data, run_id, fname, tid, proj, test_rank)
                    if not rows_for_test:
                        output = (res.stderr or res.stdout or "").strip()
                        detail = " ".join(output.splitlines()[-3:])[-240:]
                        rows_for_test = [{
                            "run_id": run_id,
                            "test_rank": test_rank,
                            "repeat_idx": 1,
                            "test_id": tid,
                            "file": fname,
                            "project": proj,
                            "start_time": "",
                            "status": "error",
                            "duration_ms": 0,
                            "error_summary": f"no_matching_test_in_json (exit={res.returncode})"
                            + (f": {detail}" if detail else ""),
                        }]
                else:
                    rows_for_test = [{
                        "run_id": run_id,
                        "test_rank": test_rank,
                        "repeat_idx": 1,
                        "test_id": tid,
                        "file": fname,
                        "project": proj,
                        "start_time": "",
                        "status": "error",
                        "duration_ms": 0,
                        "error_summary": f"No JSON output (exit={res.returncode})",
                    }]
            except subprocess.TimeoutExpired:
                rows_for_test = [{
                    "run_id": run_id,
                    "test_rank": test_rank,
                    "repeat_idx": 1,
                    "test_id": tid,
                    "file": fname,
                    "project": proj,
                    "start_time": "",
                    "status": "timedOut",
                    "duration_ms": single_timeout_s * 1000,
                    "error_summary": f"Single test timeout exceeded ({single_timeout_s}s)",
                }]
            finally:
                tmp.unlink(missing_ok=True)

            all_rows.extend(rows_for_test)
            if len(rows_for_test) >= 2:
                s1, s2 = rows_for_test[0]["status"], rows_for_test[1]["status"]
                cls = _classify_pairs([(s1, s2)])
                run_counts[cls if cls in run_counts else "OTHER"] += 1
                pair_lbl = f"{_short(s1)} -> {_short(s2)}"
            else:
                run_counts["OTHER"] += 1
                pair_lbl = f"{_short(rows_for_test[0]['status'])} (solo 1 esito)"
            print(f"  [{test_rank:2d}/{len(tests)}] {pair_lbl:14s} | {tid}", flush=True)

    dur_ms = int((time.time() - t0) * 1000)
    rec = {
        "run_id": run_id,
        "repo": cfg.get("repo_name", "unknown"),
        "commit_sha": commit_sha,
        "mode": mode.upper(),
        "total_tests": len(tests),
        "total_executions": len(all_rows),
        "idempotent_pass": run_counts["IDEMPOTENT_PASS"],
        "nio_candidate": run_counts["NIO_CANDIDATE"],
        "fail_then_pass": run_counts["FAIL_THEN_PASS"],
        "always_fail": run_counts["ALWAYS_FAIL"],
        "other": run_counts["OTHER"],
        "duration_ms": dur_ms,
    }
    _append_csv(out_dir / "nio_test_runs.csv", NIO_RUNS_FIELDS, [rec])
    _append_csv(out_dir / "nio_test_results.csv", NIO_RESULTS_FIELDS, all_rows)
    analyze_nio_test_dir(out_dir)
    print(
        f"<<< Fine [{run_id}] | test={len(tests)} exec={len(all_rows)} "
        f"idemp={run_counts['IDEMPOTENT_PASS']} nio={run_counts['NIO_CANDIDATE']} "
        f"f->p={run_counts['FAIL_THEN_PASS']} fail={run_counts['ALWAYS_FAIL']} "
        f"other={run_counts['OTHER']} | {dur_ms/1000:.1f}s",
        flush=True,
    )
    return rec


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Runner NIO a singolo test (<t, t>) in modalita' entire-suite per Playwright."
    )
    parser.add_argument("--mode", default="entire-suite", choices=["entire-suite"], help="Modalita' esecuzione")
    parser.add_argument("--out-root", default="/opt/e2e/results/nio_test", help="Cartella radice output")
    parser.add_argument("--tag", default=None, help="Tag personalizzato per la run")
    parser.add_argument("--file", default=None, help="Filtra i file contenenti questa sottostringa")
    parser.add_argument("--grep", default=None, help="Filtra i test_id contenenti questa sottostringa")
    args = parser.parse_args()

    cfg = json.loads(Path(os.environ.get("E2E_CONFIG", "/opt/e2e/config.json")).read_text(encoding="utf-8"))
    test_dir = cfg.get("test_workdir") or "/app"
    sha = os.environ.get("T0_COMMIT", "unknown")

    run_nio_entire_suite(
        cfg=cfg,
        test_dir=test_dir,
        results_root=args.out_root,
        commit_sha=sha,
        file_filter=args.file,
        grep_filter=args.grep,
        mode=args.mode.upper().replace("-", "_"),
        run_tag=args.tag,
    )
    print(f"__SHA__={sha}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
