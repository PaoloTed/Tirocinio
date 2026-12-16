#!/usr/bin/env python3
"""Lancia il runner NIO a singolo test (<t, t>) in un container Docker.

Implementazione host per Wei et al. (ICSE '22) in modalita' entire-suite
(<t1, t1, t2, t2, ...>) su repository Playwright.

Salva i risultati in `<cartella_results>/nio_test/<commit_sha>/` (separato sia
da `results/order/` sia da `results/nio/`).

Uso:
    python3 scripts/interfaccia/run_nio_test_docker.py <immagine_docker> <cartella_results> [--mode entire-suite] [--file <substr>] [--grep <substr>]
"""
import argparse
from collections import defaultdict
import csv
import json
from pathlib import Path
import subprocess
import sys

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.analyzer import _short, is_fail, is_pass
from ordine.nio_test_runner import analyze_nio_test_dir


def _load_file_level_pairs(order_csv: Path) -> dict[str, tuple[str, str]]:
    """Estrae la prima coppia (esito1, esito2) dal vecchio run file-level <F, F>."""
    if not order_csv.is_file():
        return {}
    by_run_test: dict[tuple[str, str], list[dict]] = defaultdict(list)
    with order_csv.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
            by_run_test[(row["run_id"], key)].append(row)

    out: dict[str, tuple[str, str]] = {}
    for (_, key), rlist in by_run_test.items():
        rlist.sort(key=lambda x: int(x.get("requested_rank") or 0))
        if len(rlist) >= 2:
            out[key] = (_short(rlist[0]["status"]), _short(rlist[1]["status"]))
    return out


def _print_comparison(nio_test_info: dict, file_level_csv: Path) -> None:
    file_pairs = _load_file_level_pairs(file_level_csv)
    if not file_pairs or not nio_test_info:
        return

    groups = nio_test_info.get("groups") or {}
    test_level_cls: dict[str, tuple[str, list]] = {}
    for cls, items in groups.items():
        for key, _, pairs, _ in items:
            test_level_cls[key] = (cls, pairs)

    file_flagged = sorted(k for k, (a, b) in file_pairs.items() if a == "PASS" and b == "FAIL")
    test_flagged = sorted(k for k, (cls, _) in test_level_cls.items() if cls == "NIO_CANDIDATE")

    print("\n=== Confronto File-Level (<F, F>) vs Test-Level (<t, t> entire-suite) ===")
    print(f"Flagellati (PASS->FAIL) in <F, F>: {len(file_flagged)} | in <t, t>: {len(test_flagged)}")

    all_keys = sorted(set(file_flagged) | set(test_flagged))
    if not all_keys:
        print("Nessuna differenza: 0 candidati in entrambe le modalita'.")
        return

    for k in all_keys:
        f_pair = file_pairs.get(k, ("-", "-"))
        t_cls, t_pairs = test_level_cls.get(k, ("MISSING", []))
        print(f"  - {k}")
        print(f"      <F, F>: {f_pair[0]} -> {f_pair[1]}  |  <t, t>: {t_cls} {t_pairs}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Esegue il runner NIO a singolo test (<t, t>) in un container Docker."
    )
    parser.add_argument("image", help="Immagine Docker (es. e2e-flipt)")
    parser.add_argument("results_dir", type=Path, help="Cartella results della repo")
    parser.add_argument("--mode", default="entire-suite", choices=["entire-suite"], help="Modalita' (default: entire-suite)")
    parser.add_argument("--file", default=None, help="Filtra i file contenenti questa sottostringa")
    parser.add_argument("--grep", default=None, help="Filtra i test_id contenenti questa sottostringa")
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
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass

    runner_args = ["--mode", args.mode, "--out-root", "/opt/e2e/results/nio_test"]
    if args.file:
        runner_args += ["--file", args.file]
    if args.grep:
        runner_args += ["--grep", args.grep]

    cmd = [
        "docker", "run", "--rm", "--init", "--ipc=host",
        *extra_docker_args,
        "--name", f"{args.image}-nio-test-{args.mode}",
        "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
        "-v", f"{results_dir}:/opt/e2e/results",
        *cfg_mount,
        "-e", "PYTHONPATH=/opt/e2e/interfaccia",
        args.image,
        "python3", "-m", "ordine.nio_test_runner",
        *runner_args,
    ]
    print(f"[AVVIO NIO TEST] {args.image} ({sha[:10]}) | mode={args.mode}", flush=True)
    res = subprocess.run(cmd)
    print(f"[FINE NIO TEST]  {args.image} (exit={res.returncode})", flush=True)

    nio_test_dir = results_dir / "nio_test" / sha
    if (nio_test_dir / "nio_test_runs.csv").is_file():
        info = analyze_nio_test_dir(nio_test_dir)
        print("\n" + (nio_test_dir / "nio_test_summary.txt").read_text(encoding="utf-8"), flush=True)
        _print_comparison(info, results_dir / "nio" / sha / "order_test_results.csv")
    return res.returncode


if __name__ == "__main__":
    raise SystemExit(main())
