#!/usr/bin/env python3
"""Analizza order_runs.csv + order_test_results.csv e genera order_summary.txt e order_matrix.csv."""
from collections import defaultdict
import csv
import os
from pathlib import Path
import sys

PASS_STATUSES = {"passed", "expected"}
FAIL_STATUSES = {"failed", "timedOut", "interrupted", "unexpected"}


def is_pass(status):
    return status in PASS_STATUSES


def is_fail(status):
    return status in FAIL_STATUSES


def _short(status):
    if is_pass(status):
        return "PASS"
    if is_fail(status):
        return "FAIL"
    return "SKIP" if status == "skipped" else (status or "")


def _load_csv(path):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _chmod(path, mode=0o666):
    try:
        os.chmod(path, mode)
    except OSError:
        pass


def _is_timeout_error(status, error_summary):
    if status == "timedOut":
        return True
    err = (error_summary or "").lower()
    return ("timeout" in err) or ("timed out" in err) or ("ran out of time" in err)


def analyze_dir(results_dir):
    results_dir = Path(results_dir)
    runs = _load_csv(results_dir / "order_runs.csv")
    rows = _load_csv(results_dir / "order_test_results.csv")
    if not runs or not rows:
        print(f"Nessun dato trovato in {results_dir}")
        return []

    run_order = [r["run_id"] for r in runs]
    run_strat = {r["run_id"]: r["strategy"] for r in runs}

    by_test = defaultdict(
        lambda: {
            "file": "",
            "normal": [],
            "reordered": [],
            "isolated": [],
            "by_run": {},
            "rank1_fail": False,
            "rank1_pass": False,
            "non_iso_fails": [],
        }
    )
    for row in rows:
        strat = run_strat.get(row["run_id"])
        if not strat:
            continue
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        t = by_test[key]
        t["file"] = row["file"]
        t["by_run"][row["run_id"]] = _short(row["status"])
        bucket = "normal" if strat == "NORMAL" else ("isolated" if strat == "ISOLATED" else "reordered")
        t[bucket].append(row["status"])
        if strat != "ISOLATED":
            is_rank1 = str(row.get("requested_rank", "")).strip() == "1"
            if is_fail(row["status"]):
                t["non_iso_fails"].append((row["status"], row.get("error_summary", "")))
                if is_rank1:
                    t["rank1_fail"] = True
            elif is_pass(row["status"]) and is_rank1:
                t["rank1_pass"] = True

    categories = ("CLEAN", "ALWAYS_FAIL", "NOD_FLAKY", "OD_VICTIM", "OD_BRITTLE", "OD_CANDIDATE", "SKIPPED", "OTHER")
    groups = {c: [] for c in categories}
    labels = {}
    candidate_files = set()
    rank1_filtered = 0
    timeout_only_od = 0
    universal_od = 0

    for key, t in sorted(by_test.items()):
        norm, reord, iso = t["normal"], t["reordered"], t["isolated"]
        all_s = norm + reord + iso
        non_iso = norm + reord
        norm_p, norm_f = any(is_pass(s) for s in norm), any(is_fail(s) for s in norm)
        non_iso_p, non_iso_f = any(is_pass(s) for s in non_iso), any(is_fail(s) for s in non_iso)
        iso_p, iso_f = any(is_pass(s) for s in iso), any(is_fail(s) for s in iso)

        if norm_p and norm_f:
            cat = "NOD_FLAKY"
        elif all_s and all(s == "skipped" for s in all_s):
            cat = "SKIPPED"
        elif all_s and all(is_fail(s) for s in all_s):
            cat = "ALWAYS_FAIL"
        elif all_s and all(is_pass(s) for s in all_s):
            cat = "CLEAN"
        elif non_iso_p and non_iso_f:
            # Un test fallito al rank=1 (nessun polluter precedente) che passa in ISOLATED (rank=1)
            # non puo' essere OD_VICTIM inter-file; simmetricamente un test passato al rank=1
            # che fallisce in ISOLATED non puo' essere OD_BRITTLE inter-file.
            if (t["rank1_fail"] and iso and all(is_pass(s) for s in iso)) or (
                t["rank1_pass"] and iso and all(is_fail(s) for s in iso)
            ):
                cat = "NOD_FLAKY"
                rank1_filtered += 1
            else:
                candidate_files.add(t["file"])
                if not iso:
                    cat = "OD_CANDIDATE"
                elif all(is_pass(s) for s in iso):
                    cat = "OD_VICTIM"
                elif all(is_fail(s) for s in iso):
                    cat = "OD_BRITTLE"
                else:
                    cat = "NOD_FLAKY"
                if cat in ("OD_VICTIM", "OD_BRITTLE", "OD_CANDIDATE") and t["non_iso_fails"]:
                    if all(_is_timeout_error(st, err) for st, err in t["non_iso_fails"]):
                        timeout_only_od += 1
        elif non_iso and all(is_pass(s) for s in non_iso) and iso:
            # Universal Brittle: passa in tutte le run con altri file, ma fallisce sempre in ISOLATED.
            if all(is_fail(s) for s in iso):
                if t["rank1_pass"]:
                    cat = "NOD_FLAKY"
                    rank1_filtered += 1
                else:
                    cat = "OD_BRITTLE"
                    universal_od += 1
                    candidate_files.add(t["file"])
            elif iso_p and iso_f:
                cat = "NOD_FLAKY"
            else:
                cat = "OTHER"
        elif non_iso and all(is_fail(s) for s in non_iso) and iso:
            # Universal Victim: fallisce in tutte le run con altri file, ma passa sempre in ISOLATED.
            if all(is_pass(s) for s in iso):
                if t["rank1_fail"]:
                    cat = "NOD_FLAKY"
                    rank1_filtered += 1
                else:
                    cat = "OD_VICTIM"
                    universal_od += 1
                    candidate_files.add(t["file"])
            elif iso_p and iso_f:
                cat = "NOD_FLAKY"
            else:
                cat = "OTHER"
        else:
            cat = "OTHER"

        labels[key] = cat
        groups[cat].append((key, [_short(s) for s in norm], [_short(s) for s in iso]))

    # 1. Matrice Test x Run (order_matrix.csv)
    matrix_path = results_dir / "order_matrix.csv"
    with matrix_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["test", "file", "class", *run_order])
        for key, t in sorted(by_test.items()):
            w.writerow([key, t["file"], labels[key], *(t["by_run"].get(rid, "") for rid in run_order)])
    _chmod(matrix_path)

    # 2. Riepilogo leggibile (order_summary.txt)
    total = len(by_test)
    od_count = len(groups["OD_VICTIM"]) + len(groups["OD_BRITTLE"]) + len(groups["OD_CANDIDATE"])
    od_rate = (od_count / total * 100) if total else 0.0

    lines = [
        f"=== Analisi Ordine: {results_dir.name} ===",
        f"Run: {len(runs)} | Test unici: {total} | OD Rate: {od_rate:.2f}%",
        "",
        *(f"  - {c:13s}: {len(groups[c])}" for c in categories),
    ]
    if rank1_filtered or timeout_only_od or universal_od:
        lines.append(
            f"  * Diagnostica  : filtrati_rank1={rank1_filtered} | od_solo_timeout={timeout_only_od} | universal_od={universal_od}"
        )
    for c in ("OD_VICTIM", "OD_BRITTLE", "OD_CANDIDATE", "NOD_FLAKY"):
        if groups[c]:
            lines.append(f"\n[{c}] ({len(groups[c])}):")
            lines.extend(f"  * {k} | normal={n} | iso={i}" for k, n, i in groups[c])
    if candidate_files:
        lines.append("\nFile candidati OD:")
        lines.extend(f"  - {f}" for f in sorted(candidate_files))

    summary_txt = "\n".join(lines) + "\n"
    summary_path = results_dir / "order_summary.txt"
    summary_path.write_text(summary_txt, encoding="utf-8")
    _chmod(summary_path)
    print(summary_txt, flush=True)
    return sorted(candidate_files)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 analyzer.py <cartella_risultati_order/<commit_sha>>")
        sys.exit(1)
    analyze_dir(sys.argv[1])
