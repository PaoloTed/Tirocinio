#!/usr/bin/env python3
"""Runner NIO per le modalita' isolated-file (IC) e isolated-method (IM) di Wei et al. (ICSE '22)
e comparatore delle tre visioni (entire-suite vs isolated-file vs isolated-method).

Ogni invocazione di `run_single_scope` gira dentro un container Docker fresco e appende
le righe estratte in `<out_root>/<commit_sha>/nio_test_results.csv`.
"""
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

from .analyzer import _short
from .nio_test_runner import (
    NIO_RESULTS_FIELDS,
    _classify_pairs,
    _extract_repeat_rows,
    _has_project_flag,
    _load_csv,
    discover_tests,
)
from .runner import (
    AppServer,
    _append_csv,
    _chmod,
    _extra_pw_args,
    _load_json,
    _pw_cmd,
    _pw_env,
    _strip_pw_filters,
)


def _execute_single_test(
    cfg: dict,
    test_dir: str,
    base_cmd: str,
    extra_args: list[str],
    has_proj: bool,
    test_timeout_ms: int | None,
    single_timeout_s: int,
    server_enabled: bool,
    run_id: str,
    item: dict,
    test_rank: int,
) -> list[dict]:
    fname = item["file"]
    tid = item["test_id"]
    proj = item.get("project", "")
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

    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
        tmp = Path(tf.name)
    run_env = _pw_env({"PLAYWRIGHT_JSON_OUTPUT_NAME": str(tmp)}, server_enabled)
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
            rows = _extract_repeat_rows(data, run_id, fname, tid, proj, test_rank)
            if rows:
                return rows
            return [{
                "run_id": run_id,
                "test_rank": test_rank,
                "repeat_idx": 1,
                "test_id": tid,
                "file": fname,
                "project": proj,
                "start_time": "",
                "status": "error",
                "duration_ms": 0,
                "error_summary": f"no_matching_test_in_json (exit={res.returncode})",
            }]
        return [{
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
        return [{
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


def run_single_scope(
    cfg: dict,
    test_dir: str,
    results_root: str,
    commit_sha: str,
    mode: str,
    run_id: str,
    exact_file: str,
    exact_test_id: str = "",
    grep_regex: str = "",
    project: str = "",
    test_rank: int = 1,
    rank_offset: int = 1,
) -> list[dict]:
    """Esegue un solo file (isolated-file) o un solo test (isolated-method) in container pulito."""
    root = Path(results_root)
    out_dir = root / commit_sha
    out_dir.mkdir(parents=True, exist_ok=True)
    _chmod(root, 0o777)
    _chmod(out_dir, 0o777)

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

    if mode == "isolated-file":
        items = [t for t in discover_tests(cfg, test_dir) if t["file"] == exact_file]
        if not items:
            raise RuntimeError(f"Nessun test trovato per il file esatto '{exact_file}'")
    elif mode == "isolated-method":
        if not exact_file or not exact_test_id or not grep_regex:
            raise ValueError("isolated-method richiede --exact-file, --exact-test-id e --grep-regex")
        items = [{
            "file": exact_file,
            "test_id": exact_test_id,
            "grep_regex": grep_regex,
            "project": project,
        }]
    else:
        raise ValueError(f"Mode non valido: {mode}")

    if reset_cmd:
        print(f"[Reset] {reset_cmd}", flush=True)
        subprocess.run(reset_cmd, shell=True, cwd=app_cwd, check=False)

    all_rows: list[dict] = []
    start_rank = rank_offset if mode == "isolated-file" else test_rank
    with server:
        for idx, item in enumerate(items, start=start_rank):
            rows = _execute_single_test(
                cfg=cfg,
                test_dir=test_dir,
                base_cmd=base_cmd,
                extra_args=extra_args,
                has_proj=has_proj,
                test_timeout_ms=test_timeout_ms,
                single_timeout_s=single_timeout_s,
                server_enabled=server.enabled,
                run_id=run_id,
                item=item,
                test_rank=idx,
            )
            all_rows.extend(rows)
            if len(rows) >= 2:
                pair_lbl = f"{_short(rows[0]['status'])} -> {_short(rows[1]['status'])}"
            else:
                pair_lbl = f"{_short(rows[0]['status'])} (1 esito)"
            print(f"  [rank={idx:2d}] {pair_lbl:14s} | {item['test_id']}", flush=True)

    csv_path = out_dir / "nio_test_results.csv"
    _append_csv(csv_path, NIO_RESULTS_FIELDS, all_rows)
    _chmod(csv_path, 0o666)
    return all_rows


def _select_latest_mode_data(mode_dir: Path, multi_rep_batch: bool = False) -> tuple[list[dict], list[dict]]:
    """Carica le righe del batch piu' recente per ciascun test (supporta run incrementali con --files)."""
    runs = _load_csv(mode_dir / "nio_test_runs.csv")
    rows = _load_csv(mode_dir / "nio_test_results.csv")
    if not runs or not rows:
        return [], []

    def _batch_key(run_id: str) -> str:
        if multi_rep_batch:
            m = re.match(r"^(.+_ISOLATED_METHOD)_r\d+$", run_id)
            if m:
                return m.group(1)
        return run_id

    run_to_batch: dict[str, str] = {}
    batch_order: list[str] = []
    batch_runs: dict[str, list[dict]] = defaultdict(list)
    for r in runs:
        rid = r["run_id"]
        bkey = _batch_key(rid)
        run_to_batch[rid] = bkey
        if bkey not in batch_runs:
            batch_order.append(bkey)
        batch_runs[bkey].append(r)

    batch_rank = {bkey: idx for idx, bkey in enumerate(batch_order)}
    latest_batch_for_test: dict[str, str] = {}
    for row in rows:
        bkey = run_to_batch.get(row["run_id"])
        if bkey is None:
            continue
        tkey = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        prev = latest_batch_for_test.get(tkey)
        if prev is None or batch_rank[bkey] >= batch_rank[prev]:
            latest_batch_for_test[tkey] = bkey

    sel_rows: list[dict] = []
    used_batches: set[str] = set()
    for row in rows:
        bkey = run_to_batch.get(row["run_id"])
        if bkey is None:
            continue
        tkey = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        if latest_batch_for_test.get(tkey) == bkey:
            sel_rows.append(row)
            used_batches.add(bkey)

    sel_runs = [r for bkey in batch_order if bkey in used_batches for r in batch_runs[bkey]]
    return sel_runs, sel_rows


def _summarize_mode_rows(
    runs: list[dict],
    rows: list[dict],
    file_filter: list[str] | None,
) -> tuple[dict[str, dict], dict]:
    """Classifica per test e calcola statistiche della modalita' sul sottoinsieme filtrato."""
    if file_filter:
        rows = [r for r in rows if any(ff in r["file"] for ff in file_filter)]

    by_run_test: dict[tuple[str, str], list[dict]] = defaultdict(list)
    meta: dict[str, dict] = {}
    exec_ms = 0
    for r in rows:
        key = f"[{r['project']}] {r['file']} :: {r['test_id']}"
        by_run_test[(r["run_id"], key)].append(r)
        exec_ms += int(float(r.get("duration_ms") or 0))
        if key not in meta:
            meta[key] = {
                "file": r["file"],
                "test_id": r["test_id"],
                "project": r["project"],
                "rank": int(r.get("test_rank") or 0),
            }

    by_test_runs: dict[str, list[tuple[str, str, str, str, str]]] = defaultdict(list)
    incomplete: set[str] = set()
    for (_, key), rlist in by_run_test.items():
        rlist.sort(key=lambda x: (int(x.get("repeat_idx") or 0), x.get("start_time") or ""))
        if len(rlist) >= 2:
            s1, s2 = rlist[0]["status"], rlist[1]["status"]
            err = rlist[1].get("error_summary", "") or rlist[0].get("error_summary", "")
            by_test_runs[key].append((s1, s2, _short(s1), _short(s2), err))
        else:
            incomplete.add(key)

    per_test: dict[str, dict] = {}
    counts = {
        "IDEMPOTENT_PASS": 0,
        "NIO_CANDIDATE": 0,
        "FAIL_THEN_PASS": 0,
        "ALWAYS_FAIL": 0,
        "MIXED_FLAKY": 0,
        "OTHER": 0,
    }
    for key in sorted(set(by_test_runs) | incomplete):
        if key in incomplete:
            cls = "OTHER"
            pairs_str = "INCOMPLETE"
            err = ""
        else:
            entries = by_test_runs[key]
            raw_pairs = [(s1, s2) for s1, s2, *_ in entries]
            cls = _classify_pairs(raw_pairs)
            pairs_str = ",".join(f"{a}->{b}" for _, _, a, b, _ in entries)
            err = next((e for *_, e in entries if e), "")
        counts[cls] += 1
        per_test[key] = {
            **meta[key],
            "class": cls,
            "pairs": pairs_str,
            "error": err,
        }

    wall_ms = sum(int(float(r.get("duration_ms") or 0)) for r in runs)
    total_mode_tests = sum(int(float(r.get("total_tests") or 0)) for r in runs)
    files_count = len({v["file"] for v in meta.values()})
    stats = {
        "runs": len(runs),
        "total_tests_in_set": len(per_test),
        "total_tests_in_run": total_mode_tests,
        "files_in_set": files_count,
        "wall_time_s": round(wall_ms / 1000.0, 1),
        "subset_exec_s": round(exec_ms / 1000.0, 1),
        **counts,
    }
    return per_test, stats


def _diagnose_test(es_cls: str, if_cls: str, im_cls: str) -> str:
    """Assegna una diagnosi E2E combinata dalle tre visioni (ES, IF, IM)."""
    if im_cls == "NIO_CANDIDATE":
        return "PURE_NIO"
    if im_cls == "ALWAYS_FAIL" and ("NIO_CANDIDATE" in (if_cls, es_cls)):
        return "NIO_ON_BRITTLE"
    if im_cls == "ALWAYS_FAIL" and ("IDEMPOTENT_PASS" in (if_cls, es_cls)):
        return "PURE_BRITTLE"
    if es_cls == "ALWAYS_FAIL" and any(c not in ("ALWAYS_FAIL", "MISSING") for c in (if_cls, im_cls)):
        return "MASKED_IN_ES"
    if es_cls == "IDEMPOTENT_PASS" and if_cls == "IDEMPOTENT_PASS" and im_cls == "IDEMPOTENT_PASS":
        return "IDEMPOTENT_ALL"
    if es_cls == "ALWAYS_FAIL" and if_cls == "ALWAYS_FAIL" and im_cls == "ALWAYS_FAIL":
        return "ALWAYS_FAIL_ALL"
    return "OTHER_DIFF"


def _short_cls(cls: str) -> str:
    return {
        "IDEMPOTENT_PASS": "IDEMP",
        "NIO_CANDIDATE": "NIO",
        "ALWAYS_FAIL": "FAIL2",
        "FAIL_THEN_PASS": "F->P",
        "MIXED_FLAKY": "MIXED",
        "OTHER": "OTHER",
        "MISSING": "-",
    }.get(cls, cls)


def compare_nio_modes(
    results_dir: Path,
    commit_sha: str,
    file_filter: list[str] | None = None,
) -> str:
    """Confronta ES (nio_test), IF (nio_isolated_file) e IM (nio_isolated_method) e salva CSV+TXT."""
    results_dir = Path(results_dir)
    mode_dirs = {
        "ES": (results_dir / "nio_test" / commit_sha, False),
        "IF": (results_dir / "nio_isolated_file" / commit_sha, False),
        "IM": (results_dir / "nio_isolated_method" / commit_sha, True),
    }

    parsed: dict[str, tuple[dict[str, dict], dict]] = {}
    for code, (mdir, multi_batch) in mode_dirs.items():
        runs, rows = _select_latest_mode_data(mdir, multi_rep_batch=multi_batch)
        if runs and rows:
            parsed[code] = _summarize_mode_rows(runs, rows, file_filter)

    if not parsed:
        return "Nessun dato disponibile in nio_test / nio_isolated_file / nio_isolated_method."

    all_keys: list[str] = []
    seen_keys: set[str] = set()
    # Ordina seguendo l'ordine di rank del primo modo disponibile (preferenza IF -> IM -> ES)
    ordered_sources = [c for c in ("IF", "IM", "ES") if c in parsed]
    sortable: list[tuple[int, str, str]] = []
    for code in ordered_sources:
        for k, info in parsed[code][0].items():
            if k not in seen_keys:
                seen_keys.add(k)
                sortable.append((info["rank"], info["file"], k))
    sortable.sort()
    all_keys = [k for _, _, k in sortable]

    if not all_keys:
        return f"Nessun test trovato nel filtro specificato ({file_filter})."

    comp_dir = results_dir / "nio_compare" / commit_sha
    comp_dir.mkdir(parents=True, exist_ok=True)
    _chmod(results_dir / "nio_compare", 0o777)
    _chmod(comp_dir, 0o777)

    csv_rows: list[dict] = []
    diag_counts: dict[str, int] = defaultdict(int)
    common_count = 0
    for k in all_keys:
        es = parsed["ES"][0].get(k) if "ES" in parsed else None
        if_ = parsed["IF"][0].get(k) if "IF" in parsed else None
        im = parsed["IM"][0].get(k) if "IM" in parsed else None
        if all(x is not None for x in (es, if_, im)):
            common_count += 1
        es_cls = es["class"] if es else "MISSING"
        if_cls = if_["class"] if if_ else "MISSING"
        im_cls = im["class"] if im else "MISSING"
        diag = _diagnose_test(es_cls, if_cls, im_cls)
        diag_counts[diag] += 1
        ref = if_ or im or es
        csv_rows.append({
            "test_key": k,
            "file": ref["file"],
            "test_id": ref["test_id"],
            "es_class": es_cls,
            "es_pairs": es["pairs"] if es else "",
            "if_class": if_cls,
            "if_pairs": if_["pairs"] if if_ else "",
            "im_class": im_cls,
            "im_pairs": im["pairs"] if im else "",
            "diagnosis": diag,
            "error_summary": (im or if_ or es)["error"],
        })

    csv_path = comp_dir / "nio_modes_comparison.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(csv_rows[0].keys()))
        w.writeheader()
        w.writerows(csv_rows)
    _chmod(csv_path, 0o666)

    scope_lbl = ", ".join(file_filter) if file_filter else "tutti i test"
    lines = [
        f"=== Confronto 3 Modalita' NIO (<t, t>, Wei et al. ICSE '22): {commit_sha} ===",
        f"Scope: {scope_lbl} | Test confrontati: {len(all_keys)} (presenti in tutte e 3 le visioni: {common_count})",
        "",
        "Riepilogo per modalita' (sul set confrontato):",
        "  Modalita'        | Test | File | Wall(s) | ExecSet(s) | IDEMP | NIO | FAIL2 | F->P | OTHER",
        "  -----------------+------+------+---------+------------+-------+-----+-------+------+------",
    ]
    mode_names = {"ES": "entire-suite", "IF": "isolated-file", "IM": "isolated-method"}
    for code in ("ES", "IF", "IM"):
        if code not in parsed:
            lines.append(f"  {mode_names[code]:16s} |   -  |   -  |    -    |     -      |   -   |  -  |   -   |  -   |   -")
            continue
        st = parsed[code][1]
        wall_note = f"{st['wall_time_s']:7.1f}"
        if st["total_tests_in_run"] > st["total_tests_in_set"]:
            wall_note = f"{st['wall_time_s']:6.1f}*"
        lines.append(
            f"  {mode_names[code]:16s} | {st['total_tests_in_set']:4d} | {st['files_in_set']:4d} | "
            f"{wall_note:7s} | {st['subset_exec_s']:10.1f} | "
            f"{st['IDEMPOTENT_PASS']:5d} | {st['NIO_CANDIDATE']:3d} | {st['ALWAYS_FAIL']:5d} | "
            f"{st['FAIL_THEN_PASS']:4d} | {st['OTHER']:5d}"
        )
    if any(
        parsed[c][1]["total_tests_in_run"] > parsed[c][1]["total_tests_in_set"]
        for c in parsed
    ):
        lines.append("  (* Wall(s) riferito all'intera run della modalita'; ExecSet(s) e' la somma dei soli test nel set confrontato)")

    lines += ["", "Diagnosi combinate (ES / IF / IM):"]
    for diag in ("PURE_NIO", "NIO_ON_BRITTLE", "PURE_BRITTLE", "MASKED_IN_ES", "IDEMPOTENT_ALL", "ALWAYS_FAIL_ALL", "OTHER_DIFF"):
        if diag_counts.get(diag):
            lines.append(f"  - {diag:16s}: {diag_counts[diag]}")

    lines += [
        "",
        "Dettaglio test per test:",
        "  ES     | IF     | IM     | Diagnosi        | Test",
        "  -------+--------+--------+-----------------+------------------------------------------------",
    ]
    for row in csv_rows:
        lines.append(
            f"  {_short_cls(row['es_class']):6s} | {_short_cls(row['if_class']):6s} | "
            f"{_short_cls(row['im_class']):6s} | {row['diagnosis']:15s} | {row['test_id']}"
        )

    report = "\n".join(lines) + "\n"
    txt_path = comp_dir / "nio_modes_comparison.txt"
    txt_path.write_text(report, encoding="utf-8")
    _chmod(txt_path, 0o666)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Worker in-container per NIO isolated-file / isolated-method e --discover."
    )
    parser.add_argument("--discover", action="store_true", help="Esegue discovery dei test ed esce con JSON")
    parser.add_argument("--mode", choices=["isolated-file", "isolated-method"], help="Modalita' di isolamento")
    parser.add_argument("--out-root", default="/opt/e2e/results/nio_isolated_method", help="Cartella radice output")
    parser.add_argument("--run-id", default="", help="run_id assegnato dall'orchestratore host")
    parser.add_argument("--exact-file", default="", help="Nome esatto del file di test")
    parser.add_argument("--exact-test-id", default="", help="test_id esatto (per isolated-method)")
    parser.add_argument("--grep-regex", default="", help="Regex esatta per -g (per isolated-method)")
    parser.add_argument("--project", default="", help="projectName Playwright")
    parser.add_argument("--test-rank", type=int, default=1, help="Rank del test (isolated-method)")
    parser.add_argument("--rank-offset", type=int, default=1, help="Offset iniziale rank (isolated-file)")
    args = parser.parse_args()

    cfg = json.loads(Path(os.environ.get("E2E_CONFIG", "/opt/e2e/config.json")).read_text(encoding="utf-8"))
    test_dir = cfg.get("test_workdir") or "/app"
    sha = os.environ.get("T0_COMMIT", "unknown")

    if args.discover:
        tests = discover_tests(cfg, test_dir)
        payload = [
            {
                "rank": idx,
                "file": t["file"],
                "project": t["project"],
                "test_id": t["test_id"],
                "grep_regex": t["grep_regex"],
            }
            for idx, t in enumerate(tests, start=1)
        ]
        print("__TESTS_JSON__=" + json.dumps(payload, ensure_ascii=False), flush=True)
        return 0

    if not args.mode:
        parser.error("Specificare --discover oppure --mode")

    run_id = args.run_id or f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{args.mode.upper().replace('-', '_')}"
    run_single_scope(
        cfg=cfg,
        test_dir=test_dir,
        results_root=args.out_root,
        commit_sha=sha,
        mode=args.mode,
        run_id=run_id,
        exact_file=args.exact_file,
        exact_test_id=args.exact_test_id,
        grep_regex=args.grep_regex,
        project=args.project,
        test_rank=args.test_rank,
        rank_offset=args.rank_offset,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
