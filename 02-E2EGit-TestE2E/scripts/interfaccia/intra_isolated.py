#!/usr/bin/env python3
"""Livello 2A — Esecuzione singola in ISOLATED (`playwright test <file> -g "<titolo>$"`).

Zero modifiche alle repository: esegue singolarmente ogni test(...) che passa in ordine normale
dentro file multi-test (es. flussi CRUD, test.describe.serial, beforeAll, let condivisi)
in un container Docker pulito (--full-isolated, parallel=1) per catturare gli Intra-file OD_BRITTLE.

Se un test fallisce al 1o tentativo isolato, lo ripete altre 2 volte (totale 3x) per distinguere
un vero INTRA_OD_BRITTLE (3/3 FAIL da solo, ma PASS nel file) da un NOD_FLAKY.

Salva: `<results_dir>/intra/<commit_sha>/intra_isolated.json` e `intra_summary.txt`.

Uso:
    python3 scripts/interfaccia/intra_isolated.py <immagine_docker> <cartella_results> [--files f1 f2 ...] [--max-tests 30]
"""
import argparse
from collections import defaultdict
import csv
from datetime import datetime
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.analyzer import is_fail, is_pass


def _load_csv(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _get_sha(image: str, results_dir: Path) -> str:
    res = subprocess.run(["docker", "run", "--rm", image, "printenv", "T0_COMMIT"], capture_output=True, text=True)
    sha = res.stdout.strip()
    if sha:
        return sha
    od = results_dir / "order"
    subdirs = [p for p in od.iterdir() if p.is_dir()] if od.is_dir() else []
    if subdirs:
        return max(subdirs, key=lambda p: p.stat().st_mtime).name
    raise RuntimeError("Impossibile determinare T0_COMMIT")


def _extract_passing_multi_test_targets(order_dir: Path, target_files: list[str] | None, max_tests: int) -> list[dict]:
    """Estrae i test CLEAN (che passano nell'esecuzione normale del file) da file multi-test."""
    matrix = _load_csv(order_dir / "order_matrix.csv")
    rows = _load_csv(order_dir / "order_test_results.csv")

    # Mappa test_key -> (file, test_id, leaf_title)
    key_info = {}
    for row in rows:
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        if key not in key_info:
            tid = row["test_id"]
            # In runner.py test_id è "file > suite > ... > leaf_title"
            parts = [p.strip() for p in tid.split(" > ") if p.strip()]
            # Il pattern -g in Playwright fa match su "suite title ... test title" (senza il nome file iniziale)
            grep_parts = parts[1:] if (len(parts) >= 2 and (parts[0].endswith(".ts") or parts[0].endswith(".js") or "/" in parts[0])) else parts
            key_info[key] = {
                "test_key": key,
                "file": row["file"],
                "test_id": tid,
                "grep_str": " ".join(grep_parts),
                "leaf_title": parts[-1] if parts else tid,
            }

    by_file: dict[str, list[dict]] = defaultdict(list)
    for m in matrix:
        if m["class"] != "CLEAN":
            continue
        info = key_info.get(m["test"])
        if not info:
            continue
        if target_files and not any(tf in info["file"] for tf in target_files):
            continue
        by_file[info["file"]].append(info)

    # Tiene solo file multi-test (>=2 test CLEAN) e ordina per numero di test decrescente
    selected = []
    for fn, items in sorted(by_file.items(), key=lambda x: (-len(x[1]), x[0])):
        if len(items) < 2:
            continue
        for idx, it in enumerate(items, 1):
            selected.append({**it, "index_in_file": idx, "file_clean_count": len(items)})
            if max_tests and len(selected) >= max_tests:
                return selected
    return selected


def _run_single_test_isolated(image: str, results_dir: Path, sha: str, file_name: str, grep_regex: str, tag: str, target_key: str) -> tuple[str, str]:
    cfg_host = results_dir.parent / "docker" / "config.json"
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass

    safe_tag = re.sub(r"[^A-Za-z0-9_.-]+", "_", tag)[:75]
    with tempfile.TemporaryDirectory(prefix="intra2a_") as tmpdir:
        tmp_path = Path(tmpdir)
        cmd = [
            "docker", "run", "--rm", "--init", "--ipc=host",
            *extra_docker_args,
            "--name", f"{image}-2a-{safe_tag}",
            "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
            "-v", f"{tmp_path}:/opt/e2e/intra_tmp",
            *cfg_mount,
            "-e", "PYTHONPATH=/opt/e2e/interfaccia",
            "-e", f"E2E_PW_GREP={grep_regex}",
            image,
            "python3", "-m", "ordine.runner",
            safe_tag, "ISOLATED", file_name, "/opt/e2e/intra_tmp/order",
        ]
        subprocess.run(cmd, capture_output=True, text=True)
        out_csv = tmp_path / "order" / sha / "order_test_results.csv"
        if not out_csv.is_file():
            return "UNRESOLVED", "no_csv_output"
        for row in _load_csv(out_csv):
            key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
            if key == target_key:
                st = row["status"]
                if is_pass(st):
                    return "PASS", ""
                if is_fail(st):
                    return "FAIL", row.get("error_summary", "")
                return st.upper(), row.get("error_summary", "")
        return "UNRESOLVED", "test_not_matched_by_grep"


def main() -> int:
    parser = argparse.ArgumentParser(description="Livello 2A: esecuzione isolata per singolo test(...) via Playwright -g.")
    parser.add_argument("image", help="Immagine Docker (es. e2e-flipt)")
    parser.add_argument("results_dir", type=Path, help="Cartella results della repo")
    parser.add_argument("--files", nargs="*", default=None, help="Filtra specifici file (sottostringa)")
    parser.add_argument("--max-tests", type=int, default=25, help="Numero massimo di singoli test da isolare (default: 25, 0=tutti)")
    parser.add_argument("--confirm-reps", type=int, default=3, help="Ripetizioni totali sui test che falliscono da soli (default: 3)")
    parser.add_argument("--resume", action="store_true", help="Salta i test gia' presenti in intra_isolated.json e li preserva")
    args = parser.parse_args()

    results_dir = args.results_dir.resolve()
    sha = _get_sha(args.image, results_dir)
    order_dir = results_dir / "order" / sha
    intra_dir = results_dir / "intra" / sha
    intra_dir.mkdir(parents=True, exist_ok=True)

    targets = _extract_passing_multi_test_targets(order_dir, args.files, args.max_tests)
    existing_by_key = {}
    existing_json = intra_dir / "intra_isolated.json"
    if args.resume and existing_json.is_file():
        try:
            old = json.loads(existing_json.read_text(encoding="utf-8"))
            for item in old.get("results", []):
                existing_by_key[item["test_key"]] = item
        except Exception:
            pass

    print(f"=== Livello 2A (Intra-file ISOLATED) | image={args.image} | sha={sha[:10]} | test={len(targets)} (cache={len(existing_by_key)}) ===", flush=True)

    results = []
    brittle_count = 0
    flaky_count = 0
    clean_count = 0
    unresolved_count = 0

    for idx, t in enumerate(targets, 1):
        if t["test_key"] in existing_by_key:
            prev = existing_by_key[t["test_key"]]
            v = prev["verdict"]
            if v == "INTRA_OD_BRITTLE":
                brittle_count += 1
            elif v == "INTRA_CLEAN":
                clean_count += 1
            elif v == "INTRA_NOD_FLAKY":
                flaky_count += 1
            else:
                unresolved_count += 1
            results.append(prev)
            print(f"  [{idx:2d}/{len(targets)}] {v:17s} (cached) | {t['file']} :: {t['leaf_title'][:60]}", flush=True)
            continue

        # Regex esatta sul titolo foglia (ancorata a fine stringa)
        grep_re = re.escape(t["leaf_title"]) + "$"
        out1, err1 = _run_single_test_isolated(args.image, results_dir, sha, t["file"], grep_re, f"t{idx}_r1", t["test_key"])
        outcomes = [out1]
        err = err1

        if out1 == "FAIL":
            for rep in range(2, args.confirm_reps + 1):
                o_r, e_r = _run_single_test_isolated(args.image, results_dir, sha, t["file"], grep_re, f"t{idx}_r{rep}", t["test_key"])
                outcomes.append(o_r)
                if not err and e_r:
                    err = e_r

        if all(x == "FAIL" for x in outcomes) and len(outcomes) == args.confirm_reps:
            verdict = "INTRA_OD_BRITTLE"
            brittle_count += 1
        elif out1 == "PASS":
            verdict = "INTRA_CLEAN"
            clean_count += 1
        elif "PASS" in outcomes and "FAIL" in outcomes:
            verdict = "INTRA_NOD_FLAKY"
            flaky_count += 1
        else:
            verdict = "UNRESOLVED"
            unresolved_count += 1

        print(f"  [{idx:2d}/{len(targets)}] {verdict:17s} {outcomes} | {t['file']} (#{t['index_in_file']}/{t['file_clean_count']}) :: {t['leaf_title'][:60]}", flush=True)
        results.append({
            **t,
            "grep_regex": grep_re,
            "outcomes": outcomes,
            "verdict": verdict,
            "error_summary": err,
        })

        # Salvataggio incrementale
        payload = {
            "image": args.image,
            "commit_sha": sha,
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "total_tested": len(results),
            "intra_od_brittle": brittle_count,
            "intra_clean": clean_count,
            "intra_nod_flaky": flaky_count,
            "unresolved": unresolved_count,
            "results": results,
        }
        (intra_dir / "intra_isolated.json").write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    summary_lines = [
        f"=== Livello 2A (Intra-file ISOLATED): {sha} ===",
        f"Test isolati: {len(results)} | INTRA_OD_BRITTLE: {brittle_count} | INTRA_CLEAN: {clean_count} | INTRA_NOD_FLAKY: {flaky_count} | UNRESOLVED: {unresolved_count}",
    ]
    for r in results:
        if r["verdict"] == "INTRA_OD_BRITTLE":
            summary_lines.append(f"  * [INTRA_OD_BRITTLE] {r['file']} (#{r['index_in_file']}) :: {r['leaf_title']} | err={r['error_summary'][:120]}")
    (intra_dir / "intra_summary.txt").write_text("\n".join(summary_lines) + "\n", encoding="utf-8")
    print("\n" + "\n".join(summary_lines), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

