#!/usr/bin/env python3
"""Orchestratore host Docker per NIO isolated-file (IC), isolated-method (IM) e confronto 3 visioni.

Esegue:
  - `isolated-file`   -> 1 container pulito per file, salvato in `<results>/nio_isolated_file/<sha>/`
  - `isolated-method` -> 1 container pulito per test, salvato in `<results>/nio_isolated_method/<sha>/`
  - confronto finale  -> ES (`nio_test`) vs IF (`nio_isolated_file`) vs IM (`nio_isolated_method`)
                         in `<results>/nio_compare/<sha>/nio_modes_comparison.{csv,txt}`

Uso:
    python3 scripts/interfaccia/run_nio_isolated_docker.py <immagine_docker> <cartella_results> \
        --mode isolated-file|isolated-method|both [--files f1 f2 ...] [--reps 1] [--compare-only]
"""
import argparse
from collections import defaultdict
from datetime import datetime
import json
from pathlib import Path
import subprocess
import sys
import time

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.nio_isolated_runner import compare_nio_modes
from ordine.nio_test_runner import (
    NIO_RUNS_FIELDS,
    _classify_pairs,
    _load_csv,
    analyze_nio_test_dir,
)
from ordine.runner import _append_csv, _chmod


def _docker_base_cmd(
    image: str,
    name: str,
    results_dir: Path,
    cfg_host: Path,
    extra_docker_args: list[str],
    mount_results: bool = True,
) -> list[str]:
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    res_mount = ["-v", f"{results_dir}:/opt/e2e/results"] if mount_results else []
    return [
        "docker", "run", "--rm", "--init", "--ipc=host",
        *extra_docker_args,
        "--name", name,
        "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
        *res_mount,
        *cfg_mount,
        "-e", "PYTHONPATH=/opt/e2e/interfaccia",
        image,
    ]


def _discover_in_docker(
    image: str,
    results_dir: Path,
    cfg_host: Path,
    extra_docker_args: list[str],
) -> list[dict]:
    cmd = [
        *_docker_base_cmd(image, f"{image}-nio-discover", results_dir, cfg_host, extra_docker_args, mount_results=False),
        "python3", "-m", "ordine.nio_isolated_runner", "--discover",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Discovery fallito (exit={res.returncode}):\n{(res.stderr or res.stdout)[-600:]}")
    for line in res.stdout.splitlines():
        if line.startswith("__TESTS_JSON__="):
            return json.loads(line[len("__TESTS_JSON__="):])
    raise RuntimeError(f"Output __TESTS_JSON__ non trovato nel discovery:\n{res.stdout[-400:]}")


def _record_run_summary(
    mode_dir: Path,
    repo_name: str,
    sha: str,
    mode_label: str,
    run_id: str,
    expected_tests: int,
    duration_ms: int,
) -> None:
    rows = [r for r in _load_csv(mode_dir / "nio_test_results.csv") if r["run_id"] == run_id]
    by_key: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        key = f"[{r['project']}] {r['file']} :: {r['test_id']}"
        by_key[key].append(r)

    counts = {
        "IDEMPOTENT_PASS": 0,
        "NIO_CANDIDATE": 0,
        "FAIL_THEN_PASS": 0,
        "ALWAYS_FAIL": 0,
        "OTHER": 0,
    }
    for rlist in by_key.values():
        rlist.sort(key=lambda x: (int(x.get("repeat_idx") or 0), x.get("start_time") or ""))
        if len(rlist) >= 2:
            cls = _classify_pairs([(rlist[0]["status"], rlist[1]["status"])])
            counts[cls if cls in counts else "OTHER"] += 1
        else:
            counts["OTHER"] += 1

    rec = {
        "run_id": run_id,
        "repo": repo_name,
        "commit_sha": sha,
        "mode": mode_label,
        "total_tests": expected_tests,
        "total_executions": len(rows),
        "idempotent_pass": counts["IDEMPOTENT_PASS"],
        "nio_candidate": counts["NIO_CANDIDATE"],
        "fail_then_pass": counts["FAIL_THEN_PASS"],
        "always_fail": counts["ALWAYS_FAIL"],
        "other": counts["OTHER"],
        "duration_ms": duration_ms,
    }
    runs_csv = mode_dir / "nio_test_runs.csv"
    _append_csv(runs_csv, NIO_RUNS_FIELDS, [rec])
    _chmod(runs_csv, 0o666)
    analyze_nio_test_dir(mode_dir)


def _filter_tests(tests: list[dict], file_filters: list[str] | None) -> list[dict]:
    if not file_filters:
        return tests
    return [
        t for t in tests
        if any(t["file"] == ff or ff in t["file"] for ff in file_filters)
    ]


def _run_isolated_file(
    image: str,
    repo_name: str,
    sha: str,
    results_dir: Path,
    cfg_host: Path,
    extra_docker_args: list[str],
    tests: list[dict],
) -> None:
    grouped: dict[str, list[dict]] = defaultdict(list)
    file_order: list[str] = []
    for t in tests:
        if t["file"] not in grouped:
            file_order.append(t["file"])
        grouped[t["file"]].append(t)

    run_id = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_ISOLATED_FILE"
    mode_dir = results_dir / "nio_isolated_file" / sha
    mode_dir.mkdir(parents=True, exist_ok=True)
    _chmod(results_dir / "nio_isolated_file", 0o777)
    _chmod(mode_dir, 0o777)

    print(f"\n>>> [ISOLATED-FILE] {image} ({sha[:10]}) | file={len(file_order)} | test={len(tests)} | run_id={run_id}", flush=True)
    t0 = time.time()
    rank_offset = 1
    for f_idx, fname in enumerate(file_order, start=1):
        f_tests = grouped[fname]
        print(f"\n[IF {f_idx}/{len(file_order)}] Container pulito per file: {fname} ({len(f_tests)} test)", flush=True)
        cmd = [
            *_docker_base_cmd(image, f"{image}-nio-if-{f_idx}", results_dir, cfg_host, extra_docker_args),
            "python3", "-m", "ordine.nio_isolated_runner",
            "--mode", "isolated-file",
            "--out-root", "/opt/e2e/results/nio_isolated_file",
            "--run-id", run_id,
            "--exact-file", fname,
            "--rank-offset", str(rank_offset),
        ]
        res = subprocess.run(cmd)
        if res.returncode != 0:
            print(f"  [WARN] container isolated-file terminato con exit={res.returncode} su {fname}", flush=True)
        rank_offset += len(f_tests)

    dur_ms = int((time.time() - t0) * 1000)
    _record_run_summary(mode_dir, repo_name, sha, "ISOLATED_FILE", run_id, len(tests), dur_ms)
    print(f"\n<<< [FINE ISOLATED-FILE] durata={dur_ms/1000:.1f}s", flush=True)
    print((mode_dir / "nio_test_summary.txt").read_text(encoding="utf-8"), flush=True)


def _run_isolated_method(
    image: str,
    repo_name: str,
    sha: str,
    results_dir: Path,
    cfg_host: Path,
    extra_docker_args: list[str],
    tests: list[dict],
    reps: int,
) -> None:
    mode_dir = results_dir / "nio_isolated_method" / sha
    mode_dir.mkdir(parents=True, exist_ok=True)
    _chmod(results_dir / "nio_isolated_method", 0o777)
    _chmod(mode_dir, 0o777)

    base_ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    for rep in range(1, reps + 1):
        run_id = f"{base_ts}_ISOLATED_METHOD" if reps == 1 else f"{base_ts}_ISOLATED_METHOD_r{rep}"
        print(
            f"\n>>> [ISOLATED-METHOD] {image} ({sha[:10]}) | rep={rep}/{reps} | test={len(tests)} | run_id={run_id}",
            flush=True,
        )
        t0 = time.time()
        for t_idx, item in enumerate(tests, start=1):
            print(f"[IM {t_idx}/{len(tests)}] Container pulito: {item['test_id']}", flush=True)
            cmd = [
                *_docker_base_cmd(image, f"{image}-nio-im-r{rep}-{t_idx}", results_dir, cfg_host, extra_docker_args),
                "python3", "-m", "ordine.nio_isolated_runner",
                "--mode", "isolated-method",
                "--out-root", "/opt/e2e/results/nio_isolated_method",
                "--run-id", run_id,
                "--exact-file", item["file"],
                "--exact-test-id", item["test_id"],
                "--grep-regex", item["grep_regex"],
                "--project", item.get("project", ""),
                "--test-rank", str(t_idx),
            ]
            res = subprocess.run(cmd)
            if res.returncode != 0:
                print(f"  [WARN] container isolated-method exit={res.returncode} su {item['test_id']}", flush=True)

        dur_ms = int((time.time() - t0) * 1000)
        _record_run_summary(mode_dir, repo_name, sha, "ISOLATED_METHOD", run_id, len(tests), dur_ms)
        print(f"\n<<< [FINE ISOLATED-METHOD rep={rep}/{reps}] durata={dur_ms/1000:.1f}s", flush=True)

    print((mode_dir / "nio_test_summary.txt").read_text(encoding="utf-8"), flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Orchestratore host per isolated-file, isolated-method e confronto a 3 visioni NIO."
    )
    parser.add_argument("image", help="Immagine Docker (es. e2e-flipt)")
    parser.add_argument("results_dir", type=Path, help="Cartella results della repo")
    parser.add_argument(
        "--mode",
        default="both",
        choices=["isolated-file", "isolated-method", "both"],
        help="Modalita' da eseguire (default: both)",
    )
    parser.add_argument("--files", nargs="*", default=None, help="Filtra specifici file di test")
    parser.add_argument("--reps", type=int, default=1, help="Ripetizioni di isolated-method (default: 1)")
    parser.add_argument("--compare-only", action="store_true", help="Salta l'esecuzione e rigenera solo il confronto")
    args = parser.parse_args()

    results_dir = args.results_dir.resolve()
    results_dir.mkdir(parents=True, exist_ok=True)

    sha = subprocess.run(
        ["docker", "run", "--rm", args.image, "printenv", "T0_COMMIT"],
        capture_output=True,
        text=True,
    ).stdout.strip()
    if not sha:
        print(f"Errore: T0_COMMIT non trovato in '{args.image}'")
        return 1

    cfg_host = results_dir.parent / "docker" / "config.json"
    extra_docker_args: list[str] = []
    repo_name = results_dir.parent.name
    if cfg_host.is_file():
        try:
            cfg_data = json.loads(cfg_host.read_text(encoding="utf-8"))
            extra_docker_args = cfg_data.get("docker_args") or []
            repo_name = cfg_data.get("repo_name") or repo_name
        except Exception:
            pass

    if not args.compare_only:
        all_tests = _discover_in_docker(args.image, results_dir, cfg_host, extra_docker_args)
        tests = _filter_tests(all_tests, args.files)
        if not tests:
            print(f"Nessun test corrisponde al filtro --files={args.files}")
            return 1
        print(f"Discovery: {len(all_tests)} test totali, {len(tests)} selezionati.", flush=True)

        if args.mode in ("isolated-file", "both"):
            _run_isolated_file(args.image, repo_name, sha, results_dir, cfg_host, extra_docker_args, tests)
        if args.mode in ("isolated-method", "both"):
            _run_isolated_method(args.image, repo_name, sha, results_dir, cfg_host, extra_docker_args, tests, args.reps)

    report = compare_nio_modes(results_dir, sha, file_filter=args.files)
    print("\n" + report, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
