#!/usr/bin/env python3
"""Analizza i risultati SELF_REPEAT / REPEAT2 (<F, F>) in results/nio/<commit_sha>/
e identifica i test NIO (Non-Idempotent Order-dependent / Self-Polluter, Wei et al. ICST 2021).

Tiene la categoria NIO rigorosamente separata dagli OD inter-file classici (P -> V).
Se lanciato senza argomenti, aggrega tutte le repo con results/nio/ in:
  - 02-E2EGit-TestE2E/results/risultati_nio.csv
  - 02-E2EGit-TestE2E/results/risultati_nio_tests.csv
"""
from collections import defaultdict
import csv
from pathlib import Path
import sys

from .analyzer import _short, is_fail, is_pass

E2E_ROOT = Path(__file__).resolve().parents[3]
REPOS_ROOT = E2E_ROOT / "repositories" / "nodejs"
RESULTS_DIR = E2E_ROOT / "results"


def _load_csv(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def analyze_nio_dir(nio_dir: Path) -> dict:
    """Analizza una cartella results/nio/<commit_sha>/ e genera nio_summary.txt."""
    nio_dir = Path(nio_dir)
    runs = _load_csv(nio_dir / "order_runs.csv")
    rows = _load_csv(nio_dir / "order_test_results.csv")
    if not runs or not rows:
        return {}

    # Prende l'ultima run SELF_REPEAT (o aggrega se ce ne sono piu' di una)
    sr_runs = [r for r in runs if r.get("strategy", "").upper() in ("SELF_REPEAT", "REPEAT2")]
    if not sr_runs:
        sr_runs = runs

    # Per ogni run, raggruppa le occorrenze di ogni test ordinate per requested_rank (1a vs 2a esecuzione)
    by_test_runs: dict[str, list[tuple[str, str, str, str, str]]] = defaultdict(list)
    by_run_test: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for row in rows:
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        by_run_test[(row["run_id"], key)].append(row)

    file_of: dict[str, str] = {}
    for (rid, key), rlist in by_run_test.items():
        rlist.sort(key=lambda x: int(x.get("requested_rank") or 0))
        file_of[key] = rlist[0]["file"]
        if len(rlist) >= 2:
            s1, s2 = rlist[0]["status"], rlist[1]["status"]
            e2 = rlist[1].get("error_summary", "")
            by_test_runs[key].append((rid, s1, s2, _short(s1), _short(s2), e2))

    counts = {
        "IDEMPOTENT_PASS": 0,
        "NIO_SELF_POLLUTER": 0,
        "NIO_SELF_ENABLER": 0,
        "ALWAYS_FAIL": 0,
        "OTHER": 0,
    }
    nio_polluters = []
    nio_enablers = []

    for key in sorted(by_test_runs):
        pairs = by_test_runs[key]
        # Classifica in base alla coppia (run1, run2):
        # NIO_SELF_POLLUTER: passa al 1o passaggio, fallisce al 2o passaggio consecutivo sullo stesso server
        if any(is_pass(s1) and is_fail(s2) for _, s1, s2, *_ in pairs):
            counts["NIO_SELF_POLLUTER"] += 1
            err = next((e2 for _, s1, s2, _, _, e2 in pairs if is_pass(s1) and is_fail(s2)), "")
            nio_polluters.append((key, file_of[key], [(a, b) for _, _, _, a, b, _ in pairs], err))
        elif any(is_fail(s1) and is_pass(s2) for _, s1, s2, *_ in pairs):
            counts["NIO_SELF_ENABLER"] += 1
            nio_enablers.append((key, file_of[key], [(a, b) for _, _, _, a, b, _ in pairs], ""))
        elif all(is_pass(s1) and is_pass(s2) for _, s1, s2, *_ in pairs):
            counts["IDEMPOTENT_PASS"] += 1
        elif all(is_fail(s1) and is_fail(s2) for _, s1, s2, *_ in pairs):
            counts["ALWAYS_FAIL"] += 1
        else:
            counts["OTHER"] += 1

    total = sum(counts.values())
    nio_rate = (counts["NIO_SELF_POLLUTER"] / total * 100.0) if total else 0.0
    total_dur_s = sum(int(float(r.get("duration_ms") or 0)) for r in sr_runs) / 1000.0

    lines = [
        f"=== Analisi NIO / SELF_REPEAT (<F, F>): {nio_dir.name} ===",
        f"Run SELF_REPEAT: {len(sr_runs)} | Test con coppia (1o, 2o): {total} | NIO Rate: {nio_rate:.2f}% | Durata: {total_dur_s:.1f}s",
        "",
        *(f"  - {k:18s}: {v}" for k, v in counts.items()),
    ]
    if nio_polluters:
        lines.append(f"\n[NIO_SELF_POLLUTER] ({len(nio_polluters)}):")
        for k, _, pairs, err in nio_polluters:
            lines.append(f"  * {k} | pairs={pairs} | err={err[:120]}")
    if nio_enablers:
        lines.append(f"\n[NIO_SELF_ENABLER] ({len(nio_enablers)}):")
        for k, _, pairs, _ in nio_enablers:
            lines.append(f"  * {k} | pairs={pairs}")

    summary_path = nio_dir / "nio_summary.txt"
    summary_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return {
        "commit_sha": nio_dir.name,
        "runs": len(sr_runs),
        "duration_s": round(total_dur_s, 2),
        "total_paired_tests": total,
        **counts,
        "nio_rate_pct": round(nio_rate, 2),
        "nio_polluters": nio_polluters,
        "nio_enablers": nio_enablers,
    }


def aggregate_all_nio() -> None:
    repo_rows = []
    test_rows = []
    for fw in ("playwright", "cypress"):
        fw_dir = REPOS_ROOT / fw
        if not fw_dir.is_dir():
            continue
        for nio_runs_csv in sorted(fw_dir.glob("*/results/nio/*/order_runs.csv")):
            if "nonfunz" in str(nio_runs_csv).lower():
                continue
            nio_dir = nio_runs_csv.parent
            repo_name = nio_dir.parents[2].name
            info = analyze_nio_dir(nio_dir)
            if not info:
                continue
            repo_rows.append({
                "framework": fw,
                "repo": repo_name,
                "commit_sha": info["commit_sha"],
                "runs": info["runs"],
                "duration_s": info["duration_s"],
                "total_paired_tests": info["total_paired_tests"],
                "idempotent_pass": info["IDEMPOTENT_PASS"],
                "nio_self_polluter": info["NIO_SELF_POLLUTER"],
                "nio_self_enabler": info["NIO_SELF_ENABLER"],
                "always_fail": info["ALWAYS_FAIL"],
                "other": info["OTHER"],
                "nio_rate_pct": info["nio_rate_pct"],
            })
            for k, fn, pairs, err in info["nio_polluters"]:
                test_rows.append({
                    "framework": fw,
                    "repo": repo_name,
                    "commit_sha": info["commit_sha"],
                    "nio_class": "NIO_SELF_POLLUTER",
                    "file": fn,
                    "test": k,
                    "pairs": str(pairs),
                    "error_summary": err,
                })
            for k, fn, pairs, err in info["nio_enablers"]:
                test_rows.append({
                    "framework": fw,
                    "repo": repo_name,
                    "commit_sha": info["commit_sha"],
                    "nio_class": "NIO_SELF_ENABLER",
                    "file": fn,
                    "test": k,
                    "pairs": str(pairs),
                    "error_summary": err,
                })

    if repo_rows:
        out_r = RESULTS_DIR / "risultati_nio.csv"
        with out_r.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(repo_rows[0].keys()))
            w.writeheader()
            w.writerows(repo_rows)
        print(f"Generato: {out_r} ({len(repo_rows)} repo)")
        tot_t = sum(r["total_paired_tests"] for r in repo_rows)
        tot_p = sum(r["nio_self_polluter"] for r in repo_rows)
        tot_e = sum(r["nio_self_enabler"] for r in repo_rows)
        repos_with_nio = sum(1 for r in repo_rows if r["nio_self_polluter"] > 0)
        print(f"=== RIEPILOGO NIO (<F, F>) === repo={len(repo_rows)} ({repos_with_nio} con NIO) | test={tot_t} | SELF_POLLUTER={tot_p} | SELF_ENABLER={tot_e}")

    if test_rows:
        out_t = RESULTS_DIR / "risultati_nio_tests.csv"
        with out_t.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(test_rows[0].keys()))
            w.writeheader()
            w.writerows(test_rows)
        print(f"Generato: {out_t} ({len(test_rows)} test NIO)")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        info = analyze_nio_dir(Path(sys.argv[1]))
        print((Path(sys.argv[1]) / "nio_summary.txt").read_text(encoding="utf-8"))
    else:
        aggregate_all_nio()

