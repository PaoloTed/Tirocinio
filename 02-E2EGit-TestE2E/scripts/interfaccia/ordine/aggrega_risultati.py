#!/usr/bin/env python3
"""Aggrega tutti gli order_summary.txt, order_runs.csv e order_test_results.csv
delle repository Playwright e Cypress in:
  - risultati_globali.csv          (1 riga per repository: metriche + efficacia strategie)
  - risultati_globali_runs.csv     (tutti gli order_runs.csv uniti)
  - risultati_globali_od_tests.csv (elenco completo dei test OD rilevati)
"""
import argparse
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import re
import sys

PASS_STATUSES = {"passed", "expected"}
FAIL_STATUSES = {"failed", "timedOut", "interrupted", "unexpected"}

SUMMARY_CATEGORIES = (
    "CLEAN",
    "ALWAYS_FAIL",
    "NOD_FLAKY",
    "OD_VICTIM",
    "OD_BRITTLE",
    "OD_CANDIDATE",
    "SKIPPED",
    "OTHER",
)


def _short(status: str) -> str:
    if status in PASS_STATUSES:
        return "PASS"
    if status in FAIL_STATUSES:
        return "FAIL"
    return "SKIP" if status == "skipped" else (status or "")


def _load_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_dependencies(results_dir: Path) -> tuple[dict, dict[str, dict]]:
    """Carica dependencies.json (output di verifica_od.py / ddmin) se presente."""
    dep_path = results_dir / "dependencies.json"
    stats = {
        "has_ddmin_verification": 0,
        "od_confirmed": 0,
        "od_confirmed_victim": 0,
        "od_confirmed_brittle": 0,
        "od_false_positive": 0,
    }
    by_test: dict[str, dict] = {}
    if not dep_path.is_file():
        return stats, by_test
    try:
        data = json.loads(dep_path.read_text(encoding="utf-8"))
    except Exception:
        return stats, by_test

    stats["has_ddmin_verification"] = 1
    for item in data.get("results", []):
        tkey = item.get("test_key", "")
        st = item.get("status", "")
        if tkey:
            by_test[tkey] = item
        if st == "CONFIRMED_VICTIM":
            stats["od_confirmed_victim"] += 1
        elif st == "CONFIRMED_BRITTLE":
            stats["od_confirmed_brittle"] += 1
        elif st in ("FALSE_POSITIVE_NOD", "UNCONFIRMED_FLAKY"):
            stats["od_false_positive"] += 1
    stats["od_confirmed"] = stats["od_confirmed_victim"] + stats["od_confirmed_brittle"]
    return stats, by_test


def parse_order_summary(summary_path: Path) -> dict:
    """Estrae commit, conteggi per categoria e file candidati da order_summary.txt."""
    text = summary_path.read_text(encoding="utf-8", errors="replace")

    m_sha = re.search(r"===\s*Analisi Ordine:\s*([^\s=]+)\s*===", text)
    commit_sha = m_sha.group(1) if m_sha else summary_path.parent.name

    m_hdr = re.search(r"Run:\s*(\d+)\s*\|\s*Test unici:\s*(\d+)\s*\|\s*OD Rate:\s*([0-9.]+)%", text)
    runs_hdr = int(m_hdr.group(1)) if m_hdr else 0
    total_tests = int(m_hdr.group(2)) if m_hdr else 0

    counts = {}
    for cat in SUMMARY_CATEGORIES:
        m = re.search(rf"\b{cat}\s*:\s*(\d+)", text)
        counts[cat] = int(m.group(1)) if m else 0

    if not total_tests:
        total_tests = sum(counts.values())

    # Estrae i test classificati come OD_VICTIM / OD_BRITTLE / OD_CANDIDATE
    od_tests = {}
    current_section = None
    od_files = set()
    in_files_section = False
    for line in text.splitlines():
        s = line.strip()
        m_sec = re.match(r"^\[(OD_VICTIM|OD_BRITTLE|OD_CANDIDATE|NOD_FLAKY)\]\s*\(\d+\):$", s)
        if m_sec:
            current_section = m_sec.group(1)
            in_files_section = False
            continue
        if s.startswith("File candidati OD:"):
            current_section = None
            in_files_section = True
            continue
        if in_files_section and s.startswith("- "):
            od_files.add(s[2:].strip())
            continue
        if current_section in ("OD_VICTIM", "OD_BRITTLE", "OD_CANDIDATE") and s.startswith("* "):
            # Formato: * [proj] file :: test_id | normal=[...] | iso=[...]
            test_part = s[2:].split(" | normal=", 1)[0].strip()
            od_tests[test_part] = current_section

    return {
        "commit_sha": commit_sha,
        "runs_hdr": runs_hdr,
        "total_tests": total_tests,
        "counts": counts,
        "od_tests": od_tests,
        "od_files": od_files,
    }


def analyze_strategy_effectiveness(
    results_dir: Path,
    runs: list[dict],
    od_tests: dict[str, str],
) -> tuple[dict, list[dict]]:
    """Calcola quali strategie (REVERSE vs RANDOM) hanno fatto emergere ciascun test OD."""
    stats = {
        "od_detected_by_reverse": 0,
        "od_detected_by_random": 0,
        "od_detected_only_by_reverse": 0,
        "od_detected_only_by_random": 0,
        "od_detected_by_both": 0,
        "od_detected_only_by_isolated": 0,
        "od_files_from_tests": set(),
    }
    od_rows = []
    if not od_tests:
        return stats, od_rows

    run_strat = {r["run_id"]: r["strategy"].upper() for r in runs}
    test_results = _load_csv(results_dir / "order_test_results.csv")

    by_test = defaultdict(lambda: {"file": "", "NORMAL": [], "REVERSE": [], "RANDOM": [], "ISOLATED": [], "OTHER": []})
    for row in test_results:
        strat = run_strat.get(row["run_id"], "")
        if not strat:
            continue
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        if key not in od_tests:
            continue
        entry = by_test[key]
        entry["file"] = row["file"]
        bucket = strat if strat in ("NORMAL", "REVERSE", "RANDOM", "ISOLATED") else "OTHER"
        entry[bucket].append(_short(row["status"]))

    for test_key, od_class in sorted(od_tests.items()):
        entry = by_test.get(test_key)
        if not entry:
            continue
        stats["od_files_from_tests"].add(entry["file"])

        norm_set = {x for x in entry["NORMAL"] if x in ("PASS", "FAIL")}
        rev_set = {x for x in entry["REVERSE"] if x in ("PASS", "FAIL")}
        rnd_set = {x for x in entry["RANDOM"] if x in ("PASS", "FAIL")}
        iso_set = {x for x in entry["ISOLATED"] if x in ("PASS", "FAIL")}

        # Un test OD e' rilevato da una strategia S se S produce un esito (PASS/FAIL)
        # diverso da quello osservato in NORMAL (o cambia internamente tra le run di S).
        caught_rev = bool(rev_set and norm_set and (rev_set != norm_set))
        caught_rnd = bool(rnd_set and norm_set and (rnd_set != norm_set)) or (len(rnd_set) > 1)
        caught_iso_only = (not caught_rev) and (not caught_rnd) and bool(iso_set and norm_set and (iso_set != norm_set))

        if caught_rev:
            stats["od_detected_by_reverse"] += 1
        if caught_rnd:
            stats["od_detected_by_random"] += 1
        if caught_rev and caught_rnd:
            stats["od_detected_by_both"] += 1
        elif caught_rev and not caught_rnd:
            stats["od_detected_only_by_reverse"] += 1
        elif caught_rnd and not caught_rev:
            stats["od_detected_only_by_random"] += 1
        elif caught_iso_only:
            stats["od_detected_only_by_isolated"] += 1

        od_rows.append({
            "class": od_class,
            "file": entry["file"],
            "test": test_key,
            "normal_outcomes": ";".join(entry["NORMAL"]),
            "reverse_outcomes": ";".join(entry["REVERSE"]),
            "random_outcomes": ";".join(entry["RANDOM"]),
            "isolated_outcomes": ";".join(entry["ISOLATED"]),
            "caught_by_reverse": int(caught_rev),
            "caught_by_random": int(caught_rnd),
            "caught_by_isolated_only": int(caught_iso_only),
        })

    return stats, od_rows


def discover_summaries(repos_root: Path, include_nonfunz: bool = False) -> list[tuple[str, str, Path]]:
    """Trova tutti gli order_summary.txt sotto repositories/nodejs/{playwright,cypress}/."""
    found = []
    for fw in ("playwright", "cypress"):
        fw_dir = repos_root / fw
        if not fw_dir.is_dir():
            continue
        for repo_dir in sorted(fw_dir.iterdir()):
            if not repo_dir.is_dir():
                continue
            if not include_nonfunz and "nonfunz" in repo_dir.name.lower():
                continue
            summaries = sorted(repo_dir.glob("results/**/order_summary.txt"))
            if not summaries:
                continue
            # Se esistono piu' commit, prende l'ultimo in ordine di modifica
            latest = max(summaries, key=lambda p: p.stat().st_mtime)
            found.append((fw, repo_dir.name, latest))
    return found


def main() -> int:
    e2e_root = Path(__file__).resolve().parents[3]  # 02-E2EGit-TestE2E
    default_repos = e2e_root / "repositories" / "nodejs"
    default_out = e2e_root / "results"

    parser = argparse.ArgumentParser(
        description="Aggrega tutti gli order_summary.txt e order_runs.csv in risultati_globali.csv"
    )
    parser.add_argument("--repos-dir", type=Path, default=default_repos, help="Cartella repositories/nodejs")
    parser.add_argument("--out-dir", type=Path, default=default_out, help="Cartella di output per i CSV globali")
    parser.add_argument("--include-nonfunz", action="store_true", help="Include anche eventuali cartelle *NonFunz")
    parser.add_argument("--reanalyze", action="store_true", help="Riesegue analyzer.analyze_dir su ogni repo prima di aggregare")
    args = parser.parse_args()

    entries = discover_summaries(args.repos_dir, include_nonfunz=args.include_nonfunz)
    if not entries:
        print(f"Nessun order_summary.txt trovato in {args.repos_dir}", file=sys.stderr)
        return 1

    if args.reanalyze:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from analyzer import analyze_dir
        for _, _, summary_path in entries:
            analyze_dir(summary_path.parent)

    args.out_dir.mkdir(parents=True, exist_ok=True)

    global_rows = []
    all_runs_rows = []
    all_od_rows = []

    for fw, repo_name, summary_path in entries:
        res_dir = summary_path.parent
        summary = parse_order_summary(summary_path)
        runs = _load_csv(res_dir / "order_runs.csv")
        test_results_rows = _load_csv(res_dir / "order_test_results.csv")
        test_files_count = len({(r.get("file") or "").strip() for r in test_results_rows if (r.get("file") or "").strip()})

        strat_counts = Counter(r["strategy"].upper() for r in runs)
        total_dur_ms = 0
        full_run_durs = []
        for r in runs:
            try:
                dur = int(float(r.get("duration_ms") or 0))
            except ValueError:
                dur = 0
            total_dur_ms += dur
            if r.get("strategy", "").upper() != "ISOLATED" and dur > 0:
                full_run_durs.append(dur)

            all_runs_rows.append({
                "framework": fw,
                "repo": repo_name,
                "commit_sha": r.get("commit_sha") or summary["commit_sha"],
                "run_id": r.get("run_id", ""),
                "strategy": r.get("strategy", ""),
                "seed": r.get("seed", ""),
                "total_tests": r.get("total_tests", ""),
                "passed": r.get("passed", ""),
                "failed": r.get("failed", ""),
                "skipped": r.get("skipped", ""),
                "duration_ms": dur,
            })

        strat_stats, od_rows = analyze_strategy_effectiveness(res_dir, runs, summary["od_tests"])
        dep_stats, dep_by_test = load_dependencies(res_dir)
        for od_r in od_rows:
            dep_item = dep_by_test.get(od_r["test"])
            ver_status = dep_item.get("status", "PENDING") if dep_item else "PENDING"
            partners = ";".join(dep_item.get("minimal_partners") or []) if dep_item else ""
            all_od_rows.append({
                "framework": fw,
                "repo": repo_name,
                "commit_sha": summary["commit_sha"],
                **od_r,
                "verification_status": ver_status,
                "minimal_partners": partners,
            })

        c = summary["counts"]
        total_tests = summary["total_tests"]
        od_total = c["OD_VICTIM"] + c["OD_BRITTLE"] + c["OD_CANDIDATE"]
        od_rate = (od_total / total_tests * 100.0) if total_tests else 0.0
        analyzable_tests = c["CLEAN"] + c["NOD_FLAKY"] + od_total
        od_rate_analyzable = (od_total / analyzable_tests * 100.0) if analyzable_tests else 0.0
        od_files_count = len(summary["od_files"] or strat_stats["od_files_from_tests"])

        runs_normal = strat_counts.get("NORMAL", 0)
        runs_reverse = strat_counts.get("REVERSE", 0)
        runs_random = strat_counts.get("RANDOM", 0)
        runs_isolated = strat_counts.get("ISOLATED", 0)
        runs_other = sum(
            v for k, v in strat_counts.items()
            if k not in ("NORMAL", "REVERSE", "RANDOM", "ISOLATED")
        )
        total_runs = len(runs) if runs else summary["runs_hdr"]
        avg_full_dur_s = (sum(full_run_durs) / len(full_run_durs) / 1000.0) if full_run_durs else 0.0

        global_rows.append({
            "framework": fw,
            "repo": repo_name,
            "commit_sha": summary["commit_sha"],
            "test_files_count": test_files_count,
            "is_multi_file": int(test_files_count > 1),
            "total_runs": total_runs,
            "runs_normal": runs_normal,
            "runs_reverse": runs_reverse,
            "runs_random": runs_random,
            "runs_isolated": runs_isolated,
            "runs_other_strategy": runs_other,
            "total_duration_s": round(total_dur_ms / 1000.0, 2),
            "avg_full_run_duration_s": round(avg_full_dur_s, 2),
            "total_tests": total_tests,
            "analyzable_tests": analyzable_tests,
            "clean": c["CLEAN"],
            "always_fail": c["ALWAYS_FAIL"],
            "nod_flaky": c["NOD_FLAKY"],
            "od_victim": c["OD_VICTIM"],
            "od_brittle": c["OD_BRITTLE"],
            "od_candidate": c["OD_CANDIDATE"],
            "skipped": c["SKIPPED"],
            "other": c["OTHER"],
            "od_total": od_total,
            "od_rate_pct": round(od_rate, 2),
            "od_rate_analyzable_pct": round(od_rate_analyzable, 2),
            "has_od": int(od_total > 0),
            "od_files_count": od_files_count,
            "has_ddmin_verification": dep_stats["has_ddmin_verification"],
            "od_confirmed": dep_stats["od_confirmed"],
            "od_confirmed_victim": dep_stats["od_confirmed_victim"],
            "od_confirmed_brittle": dep_stats["od_confirmed_brittle"],
            "od_false_positive": dep_stats["od_false_positive"],
            "od_detected_by_reverse": strat_stats["od_detected_by_reverse"],
            "od_detected_by_random": strat_stats["od_detected_by_random"],
            "od_detected_only_by_reverse": strat_stats["od_detected_only_by_reverse"],
            "od_detected_only_by_random": strat_stats["od_detected_only_by_random"],
            "od_detected_by_both": strat_stats["od_detected_by_both"],
            "od_detected_only_by_isolated": strat_stats["od_detected_only_by_isolated"],
            "summary_path": str(summary_path.relative_to(e2e_root)),
        })

    # Ordina per framework, poi OD decrescente, poi nome repo
    global_rows.sort(key=lambda r: (r["framework"], -r["od_total"], r["repo"]))

    # 1. risultati_globali.csv
    global_csv = args.out_dir / "risultati_globali.csv"
    global_fields = list(global_rows[0].keys())
    with global_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=global_fields)
        w.writeheader()
        w.writerows(global_rows)

    # 2. risultati_globali_runs.csv
    runs_csv = args.out_dir / "risultati_globali_runs.csv"
    if all_runs_rows:
        runs_fields = list(all_runs_rows[0].keys())
        with runs_csv.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=runs_fields)
            w.writeheader()
            w.writerows(all_runs_rows)

    # 3. risultati_globali_od_tests.csv
    od_csv = args.out_dir / "risultati_globali_od_tests.csv"
    od_fields = [
        "framework", "repo", "commit_sha", "class", "file", "test",
        "normal_outcomes", "reverse_outcomes", "random_outcomes", "isolated_outcomes",
        "caught_by_reverse", "caught_by_random", "caught_by_isolated_only",
        "verification_status", "minimal_partners",
    ]
    with od_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=od_fields)
        w.writeheader()
        w.writerows(all_od_rows)

    # Riepilogo a schermo (RQ1 & RQ2)
    print(f"Generati:")
    print(f"  - {global_csv} ({len(global_rows)} repository)")
    print(f"  - {runs_csv} ({len(all_runs_rows)} run totali)")
    print(f"  - {od_csv} ({len(all_od_rows)} test OD)")
    print()
    print("=== RIEPILOGO PER FRAMEWORK (RQ1) ===")
    for fw in ("playwright", "cypress", "TOTALE"):
        sub = global_rows if fw == "TOTALE" else [r for r in global_rows if r["framework"] == fw]
        n_repos = len(sub)
        n_multi = sum(r["is_multi_file"] for r in sub)
        n_od_repos = sum(r["has_od"] for r in sub)
        t_tot = sum(r["total_tests"] for r in sub)
        t_ana = sum(r["analyzable_tests"] for r in sub)
        t_clean = sum(r["clean"] for r in sub)
        t_af = sum(r["always_fail"] for r in sub)
        t_skip = sum(r["skipped"] for r in sub)
        t_oth = sum(r["other"] for r in sub)
        t_nod = sum(r["nod_flaky"] for r in sub)
        t_vic = sum(r["od_victim"] for r in sub)
        t_bri = sum(r["od_brittle"] for r in sub)
        t_od = sum(r["od_total"] for r in sub)
        od_pct = (t_od / t_tot * 100.0) if t_tot else 0.0
        od_ana_pct = (t_od / t_ana * 100.0) if t_ana else 0.0
        repo_pct = (n_od_repos / n_multi * 100.0) if n_multi else 0.0
        print(
            f"  {fw:10s}: {n_repos:2d} repo ({n_multi:2d} multi-file, {n_od_repos:2d} con OD = {repo_pct:5.1f}%) | "
            f"test={t_tot:4d} (analizzabili={t_ana:4d}) | CLEAN={t_clean:4d} | AF={t_af:3d} | SKIP={t_skip:3d} | OTH={t_oth:2d} | NOD={t_nod:2d} | "
            f"OD={t_od:2d} ({t_vic}V+{t_bri}B = {od_pct:.2f}% tot, {od_ana_pct:.2f}% ana)"
        )

    print()
    print("=== EFFICACIA STRATEGIE SU TEST OD (RQ2) ===")
    tot_od = sum(r["od_total"] for r in global_rows)
    by_rev = sum(r["od_detected_by_reverse"] for r in global_rows)
    by_rnd = sum(r["od_detected_by_random"] for r in global_rows)
    only_rev = sum(r["od_detected_only_by_reverse"] for r in global_rows)
    only_rnd = sum(r["od_detected_only_by_random"] for r in global_rows)
    both = sum(r["od_detected_by_both"] for r in global_rows)
    only_iso = sum(r["od_detected_only_by_isolated"] for r in global_rows)
    if tot_od:
        print(f"  Totale test OD             : {tot_od}")
        print(f"  Rilevati da REVERSE        : {by_rev:2d} ({by_rev / tot_od * 100:.1f}%)")
        print(f"  Rilevati da RANDOM         : {by_rnd:2d} ({by_rnd / tot_od * 100:.1f}%)")
        print(f"  Entrambi (REV + RND)       : {both:2d} ({both / tot_od * 100:.1f}%)")
        print(f"  Solo REVERSE               : {only_rev:2d} ({only_rev / tot_od * 100:.1f}%)")
        print(f"  Solo RANDOM (persi da REV) : {only_rnd:2d} ({only_rnd / tot_od * 100:.1f}%)")
        if only_iso:
            print(f"  Solo ISOLATED (Universal)  : {only_iso:2d} ({only_iso / tot_od * 100:.1f}%)")

    verified_repos = [r for r in global_rows if r["has_ddmin_verification"]]
    if verified_repos:
        tot_conf = sum(r["od_confirmed"] for r in verified_repos)
        tot_conf_v = sum(r["od_confirmed_victim"] for r in verified_repos)
        tot_conf_b = sum(r["od_confirmed_brittle"] for r in verified_repos)
        tot_fp = sum(r["od_false_positive"] for r in verified_repos)
        print()
        print("=== VALIDAZIONE FASE 2 (verifica_od.py / ddmin) ===")
        print(f"  Repo verificate            : {len(verified_repos)}")
        print(f"  OD confermati              : {tot_conf} ({tot_conf_v}V + {tot_conf_b}B)")
        print(f"  Falsi positivi scartati    : {tot_fp}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

