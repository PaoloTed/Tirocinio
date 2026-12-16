#!/usr/bin/env python3
"""Scansione statica automatica delle dipendenze dichiarate/sospette nei test E2E.

Analizza le repository Playwright e Cypress in `02-E2EGit-TestE2E/repositories/nodejs/`
(al commit T0 se `repo/` è presente) e quantifica:
  - test.describe.serial / mode: 'serial' (Playwright)
  - testIsolation: false (Cypress)
  - beforeAll / before( / afterAll / after(
  - let condivisi a livello di modulo o describe
  - file con prefisso numerico d'ordine (es. 0-signup, 1-workflows, 32-worker-view)
  - file multi-test (>=2 test) candidati per Livello 2A (Intra-file ISOLATED)

Salva:
  - 02-E2EGit-TestE2E/results/analisi_statica_dipendenze.csv
  - 02-E2EGit-TestE2E/results/analisi_statica_file_candidati_2a.csv
"""
import csv
from pathlib import Path
import re
import subprocess
import sys

E2E_ROOT = Path(__file__).resolve().parents[3]
REPOS_ROOT = E2E_ROOT / "repositories" / "nodejs"
RESULTS_DIR = E2E_ROOT / "results"

TEST_FILE_RE = re.compile(r"(?:^|/)(?:.*\.(?:spec|test|cy|e2e)\.(?:[jt]sx?|mjs|cjs))$", re.I)
NUMERIC_PREFIX_RE = re.compile(r"^\d+[-_.]")

RE_PW_SERIAL = re.compile(r"\btest\.describe\.serial\b|mode\s*:\s*['\"]serial['\"]")
RE_CY_NO_ISO = re.compile(r"\btestIsolation\s*:\s*false\b")
RE_BEFORE_ALL = re.compile(r"\b(?:test\.beforeAll|beforeAll|before)\s*\(")
RE_AFTER_ALL = re.compile(r"\b(?:test\.afterAll|afterAll|after)\s*\(")
RE_SHARED_LET = re.compile(r"^\s{0,4}let\s+[A-Za-z_$][\w$]*", re.M)
RE_TEST_CALL = re.compile(r"\b(?:test|it)\s*(?:\.(?:only|skip|fixme|slow))?\s*\(")


def _git_list_files(repo_dir: Path, sha: str) -> list[str]:
    if not (repo_dir / ".git").exists():
        return []
    ref = sha if sha else "HEAD"
    res = subprocess.run(
        ["git", "-C", str(repo_dir), "ls-tree", "-r", "--name-only", ref],
        capture_output=True, text=True,
    )
    if res.returncode != 0 and ref != "HEAD":
        res = subprocess.run(
            ["git", "-C", str(repo_dir), "ls-tree", "-r", "--name-only", "HEAD"],
            capture_output=True, text=True,
        )
    return res.stdout.splitlines() if res.returncode == 0 else []


def _git_show(repo_dir: Path, sha: str, rel_path: str) -> str:
    ref = sha if sha else "HEAD"
    res = subprocess.run(
        ["git", "-C", str(repo_dir), "show", f"{ref}:{rel_path}"],
        capture_output=True, text=True, errors="replace",
    )
    if res.returncode != 0 and ref != "HEAD":
        res = subprocess.run(
            ["git", "-C", str(repo_dir), "show", f"HEAD:{rel_path}"],
            capture_output=True, text=True, errors="replace",
        )
    return res.stdout if res.returncode == 0 else ""


def _get_executed_files(repo_root: Path, sha: str) -> list[str]:
    csv_path = repo_root / "results" / "order" / sha / "order_test_results.csv"
    if not csv_path.is_file():
        return []
    seen = []
    seen_set = set()
    with csv_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            fn = (row.get("file") or "").strip()
            if fn and fn not in seen_set:
                seen_set.add(fn)
                seen.append(fn)
    return seen


def _resolve_repo_path(all_git_files: list[str], executed_file: str) -> str:
    norm = executed_file.replace("\\", "/").lstrip("./")
    while norm.startswith("../"):
        norm = norm[3:]
    if norm in all_git_files:
        return norm
    suffix = "/" + norm
    for gf in all_git_files:
        if gf.endswith(suffix) or gf == norm:
            return gf
    return ""


def main() -> int:
    global_csv = RESULTS_DIR / "risultati_globali.csv"
    if not global_csv.is_file():
        print("risultati_globali.csv non trovato", file=sys.stderr)
        return 1

    global_rows = list(csv.DictReader(global_csv.open(encoding="utf-8")))
    summary_rows = []
    candidate_2a_rows = []

    for gr in global_rows:
        fw = gr["framework"]
        repo = gr["repo"]
        sha = gr["commit_sha"]
        repo_root = REPOS_ROOT / fw / repo
        repo_dir = repo_root / "repo"

        exec_files = _get_executed_files(repo_root, sha)
        num_prefix_files = sum(1 for ef in exec_files if NUMERIC_PREFIX_RE.match(Path(ef).name))

        has_repo = (repo_dir / ".git").exists()
        all_git = _git_list_files(repo_dir, sha) if has_repo else []

        # Controlla anche config Cypress/Playwright per testIsolation: false
        cfg_no_iso = 0
        if has_repo:
            for gf in all_git:
                bn = Path(gf).name.lower()
                if bn.startswith("cypress.config.") or bn == "cypress.json":
                    txt = _git_show(repo_dir, sha, gf)
                    if RE_CY_NO_ISO.search(txt):
                        cfg_no_iso += 1

        files_scanned = 0
        files_serial = 0
        files_no_iso = 0
        files_before_all = 0
        files_after_all = 0
        files_shared_let = 0
        files_multi_test = 0

        if has_repo and exec_files:
            for ef in exec_files:
                gp = _resolve_repo_path(all_git, ef)
                if not gp:
                    continue
                txt = _git_show(repo_dir, sha, gp)
                if not txt:
                    continue
                files_scanned += 1
                s_ser = bool(RE_PW_SERIAL.search(txt))
                s_niso = bool(RE_CY_NO_ISO.search(txt))
                s_ba = bool(RE_BEFORE_ALL.search(txt))
                s_aa = bool(RE_AFTER_ALL.search(txt))
                s_let = len(RE_SHARED_LET.findall(txt))
                n_tests = len(RE_TEST_CALL.findall(txt))

                if s_ser:
                    files_serial += 1
                if s_niso:
                    files_no_iso += 1
                if s_ba:
                    files_before_all += 1
                if s_aa:
                    files_after_all += 1
                if s_let > 0:
                    files_shared_let += 1
                if n_tests >= 2:
                    files_multi_test += 1

                if n_tests >= 2 and (s_ser or s_ba or s_let >= 2):
                    candidate_2a_rows.append({
                        "framework": fw,
                        "repo": repo,
                        "file": ef,
                        "git_path": gp,
                        "tests_est": n_tests,
                        "has_serial": int(s_ser),
                        "has_before_all": int(s_ba),
                        "has_after_all": int(s_aa),
                        "shared_let_count": s_let,
                    })

        summary_rows.append({
            "framework": fw,
            "repo": repo,
            "commit_sha": sha,
            "repo_on_disk": int(has_repo),
            "executed_files": len(exec_files),
            "files_scanned": files_scanned,
            "numeric_prefix_files": num_prefix_files,
            "cfg_test_isolation_false": cfg_no_iso,
            "files_serial": files_serial,
            "files_test_isolation_false": files_no_iso,
            "files_before_all": files_before_all,
            "files_after_all": files_after_all,
            "files_shared_let": files_shared_let,
            "files_multi_test": files_multi_test,
            "has_od_phase1": gr["has_od"],
            "od_total_phase1": gr["od_total"],
            "od_confirmed_phase2": gr.get("od_confirmed", "0"),
        })

    out_summary = RESULTS_DIR / "analisi_statica_dipendenze.csv"
    with out_summary.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(summary_rows[0].keys()))
        w.writeheader()
        w.writerows(summary_rows)

    out_2a = RESULTS_DIR / "analisi_statica_file_candidati_2a.csv"
    candidate_2a_rows.sort(
        key=lambda x: (-x["has_serial"], -x["has_before_all"], -x["shared_let_count"], -x["tests_est"])
    )
    if candidate_2a_rows:
        with out_2a.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(candidate_2a_rows[0].keys()))
            w.writeheader()
            w.writerows(candidate_2a_rows)

    scanned_repos = [r for r in summary_rows if r["files_scanned"] > 0]
    print(f"Generato: {out_summary} ({len(summary_rows)} repo totali, {len(scanned_repos)} scansionate da Git)")
    print(f"Generato: {out_2a} ({len(candidate_2a_rows)} file multi-test con segnali intra-file)")
    print()
    print("=== RIEPILOGO ANALISI STATICA ===")
    print(f"  Repo con file a prefisso numerico (0-, 1-, ...) : {sum(1 for r in summary_rows if r['numeric_prefix_files'] > 0)} / {len(summary_rows)}")
    print(f"  Repo con test.describe.serial / mode:'serial'   : {sum(1 for r in scanned_repos if r['files_serial'] > 0)} / {len(scanned_repos)}")
    print(f"  Repo con testIsolation: false                   : {sum(1 for r in scanned_repos if r['cfg_test_isolation_false'] > 0 or r['files_test_isolation_false'] > 0)} / {len(scanned_repos)}")
    print(f"  Repo con beforeAll / before()                   : {sum(1 for r in scanned_repos if r['files_before_all'] > 0)} / {len(scanned_repos)}")
    print(f"  Repo con let condivisi a livello describe/modulo: {sum(1 for r in scanned_repos if r['files_shared_let'] > 0)} / {len(scanned_repos)}")
    print()
    print("Top 15 repo Playwright con segnali intra-file (serial / beforeAll / shared let):")
    pw_top = sorted(
        [r for r in scanned_repos if r["framework"] == "playwright"],
        key=lambda x: (-x["files_serial"], -x["files_before_all"], -x["files_shared_let"]),
    )[:15]
    for r in pw_top:
        print(
            f"  {r['repo']:34s} | files={r['files_scanned']:2d} | serial={r['files_serial']:2d} | "
            f"beforeAll={r['files_before_all']:2d} | shared_let={r['files_shared_let']:2d} | multi={r['files_multi_test']:2d}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

