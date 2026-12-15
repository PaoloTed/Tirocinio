#!/usr/bin/env python3
"""Verifica i candidati OD (Fase 1) e identifica Polluter / State-Setter minimi via ddmin (Fase 2).

Esegue SEMPRE 1 container Docker alla volta (parallel=1) per eliminare i falsi positivi
da contesa CPU/RAM:
  Step A1: 3x ISOLATED sul file del test candidato (conferma Victim vs Brittle vs NOD_FLAKY).
  Step A2: 3x sul prefisso piu' corto dell'ordine che aveva innescato il cambio esito.
  Step B : ddmin (Zeller & Hildebrandt 2002) sul prefisso -> insieme 1-minimale di partner.
  Step C : 3x sulla sequenza minima [Partner..., Target] per conferma finale.

Salva il risultato strutturato in `<results_dir>/order/<commit_sha>/dependencies.json`.

Uso:
    python3 scripts/interfaccia/verifica_od.py <immagine_docker> <cartella_results> [--reps 3] [--dry-run] [--only-file <file>]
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
from ordine.ddmin import FAIL, PASS, UNRESOLVED, ddmin


def _load_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _get_commit_sha(image: str, results_dir: Path) -> str:
    res = subprocess.run(
        ["docker", "run", "--rm", image, "printenv", "T0_COMMIT"],
        capture_output=True, text=True,
    )
    sha = res.stdout.strip()
    if sha:
        return sha
    order_dir = results_dir / "order"
    if order_dir.is_dir():
        subdirs = [p for p in order_dir.iterdir() if p.is_dir() and (p / "order_matrix.csv").is_file()]
        if subdirs:
            return max(subdirs, key=lambda p: p.stat().st_mtime).name
    raise RuntimeError("Impossibile determinare T0_COMMIT dall'immagine o da results/order/.")


def _extract_candidates(order_dir: Path, only_file: str = "") -> list[dict]:
    """Estrae i candidati OD e il prefisso piu' corto che ha innescato il comportamento anomalo."""
    runs = _load_csv(order_dir / "order_runs.csv")
    rows = _load_csv(order_dir / "order_test_results.csv")
    matrix = _load_csv(order_dir / "order_matrix.csv")

    rstrat = {r["run_id"]: r["strategy"].upper() for r in runs}
    run_file_rank: dict[str, dict[str, int]] = defaultdict(dict)
    for row in rows:
        try:
            run_file_rank[row["run_id"]][row["file"]] = int(row["requested_rank"])
        except (TypeError, ValueError):
            pass

    od_map = {
        m["test"]: (m["class"], m["file"])
        for m in matrix
        if m["class"] in ("OD_VICTIM", "OD_BRITTLE", "OD_CANDIDATE")
    }
    by_test: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
        if key in od_map:
            by_test[key].append(row)

    def _collect_prefixes(test_rows: list[dict], want_fail: bool) -> list[dict]:
        raw: list[tuple[int, str, list[str]]] = []
        for row in test_rows:
            rid = row["run_id"]
            if rstrat.get(rid) == "ISOLATED":
                continue
            matched = is_fail(row["status"]) if want_fail else is_pass(row["status"])
            if not matched:
                continue
            rk = int(row["requested_rank"])
            ordered_before = [
                f for f, fr in sorted(run_file_rank[rid].items(), key=lambda x: x[1])
                if fr < rk
            ]
            raw.append((len(ordered_before), rid, ordered_before))
        raw.sort(key=lambda x: (x[0], x[1]))
        dedup: list[dict] = []
        seen: set[tuple[str, ...]] = set()
        for _, rid, pref in raw:
            key_p = tuple(pref)
            if key_p in seen:
                continue
            seen.add(key_p)
            dedup.append({"source_run": rid, "prefix": pref})
        return dedup

    candidates = []
    for test_key in sorted(od_map):
        cls, target_file = od_map[test_key]
        if only_file and only_file not in target_file:
            continue

        fail_prefixes = _collect_prefixes(by_test[test_key], want_fail=True)
        pass_prefixes = _collect_prefixes(by_test[test_key], want_fail=False)
        primary_list = fail_prefixes if cls != "OD_BRITTLE" else pass_prefixes
        if not primary_list:
            continue

        candidates.append({
            "test_key": test_key,
            "file": target_file,
            "original_class": cls,
            "source_run": primary_list[0]["source_run"],
            "prefix": primary_list[0]["prefix"],
            "fail_prefixes": fail_prefixes,
            "pass_prefixes": pass_prefixes,
        })

    return candidates


def _run_custom_sequence_all(
    image: str,
    results_dir: Path,
    sha: str,
    file_seq: list[str],
    tag: str,
) -> dict[str, str]:
    """Esegue `file_seq` in un container Docker isolato (parallel=1) e restituisce {test_key: PASS/FAIL/UNRESOLVED}."""
    cfg_host = results_dir.parent / "docker" / "config.json"
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass

    safe_tag = re.sub(r"[^A-Za-z0-9_.-]+", "_", tag)[:80]
    container_name = f"{image}-ddmin-{safe_tag}"

    with tempfile.TemporaryDirectory(prefix="ddmin_run_") as tmpdir:
        tmp_path = Path(tmpdir)
        seq_file = tmp_path / "sequence.json"
        seq_file.write_text(json.dumps(file_seq), encoding="utf-8")

        cmd = [
            "docker", "run", "--rm", "--init", "--ipc=host",
            *extra_docker_args,
            "--name", container_name,
            "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
            "-v", f"{tmp_path}:/opt/e2e/ddmin_tmp",
            *cfg_mount,
            "-e", "PYTHONPATH=/opt/e2e/interfaccia",
            image,
            "python3", "-m", "ordine.runner",
            safe_tag, "CUSTOM", "/opt/e2e/ddmin_tmp/sequence.json", "/opt/e2e/ddmin_tmp/order",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        out_csv = tmp_path / "order" / sha / "order_test_results.csv"
        if not out_csv.is_file():
            print(f"    [WARN] nessun output CSV (exit={res.returncode})", flush=True)
            return {}

        outcomes: dict[str, str] = {}
        for row in _load_csv(out_csv):
            key = f"[{row['project']}] {row['file']} :: {row['test_id']}"
            if is_pass(row["status"]):
                outcomes[key] = PASS
            elif is_fail(row["status"]):
                outcomes[key] = FAIL
            else:
                outcomes[key] = UNRESOLVED
        return outcomes


def verify_and_minimize(
    image: str,
    results_dir: Path,
    reps: int = 3,
    only_file: str = "",
    dry_run: bool = False,
) -> Path:
    sha = _get_commit_sha(image, results_dir)
    order_dir = results_dir / "order" / sha
    candidates = _extract_candidates(order_dir, only_file=only_file)

    print(f"=== Verifica OD & ddmin | image={image} | sha={sha[:10]} | candidati={len(candidates)} ===", flush=True)
    if not candidates:
        print("Nessun candidato OD trovato.")
        return order_dir / "dependencies.json"

    if dry_run:
        for idx, c in enumerate(candidates, 1):
            plist = c["fail_prefixes"] if c["original_class"] != "OD_BRITTLE" else c["pass_prefixes"]
            print(f"\n[{idx}/{len(candidates)}] ({c['original_class']}) {c['test_key']}")
            print(f"    file target    : {c['file']}")
            print(f"    prefissi unici : {len(plist)} (piu' corto: {len(c['prefix'])}f da {c['source_run']})")
            print(f"    prefisso #1    : {c['prefix'][:5]}{' ...' if len(c['prefix']) > 5 else ''}")
        return order_dir / "dependencies.json"

    report = {
        "image": image,
        "commit_sha": sha,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "reps": reps,
        "results": [],
    }

    out_json = order_dir / "dependencies.json"
    # Cache condivisa tra candidati dello stesso file: (tuple(seq), slot_key) -> {test_key: outcome}
    seq_cache: dict[tuple[tuple[str, ...], str], dict[str, str]] = {}
    global_run_idx = [0]

    def _save_report():
        out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for idx, c in enumerate(candidates, 1):
        tkey = c["test_key"]
        tfile = c["file"]
        orig_cls = c["original_class"]
        base_entry = {
            "test_key": tkey,
            "file": tfile,
            "original_class": orig_cls,
            "source_run": c["source_run"],
            "prefix": c["prefix"],
        }
        print(f"\n[{idx}/{len(candidates)}] ({orig_cls}) {tkey}", flush=True)

        eval_counter = [0]

        def run_seq(seq: list[str], label: str, slot_key: str) -> str:
            ckey = (tuple(seq), slot_key)
            if ckey not in seq_cache:
                global_run_idx[0] += 1
                eval_counter[0] += 1
                seq_cache[ckey] = _run_custom_sequence_all(
                    image, results_dir, sha, seq,
                    tag=f"r{global_run_idx[0]}_{label}",
                )
            return seq_cache[ckey].get(tkey, UNRESOLVED)

        def run_reps_early_exit(seq: list[str], label_prefix: str, expected: str | None = None) -> list[str]:
            """Esegue fino a `reps` ripetizioni fermandosi appena un esito contraddice la stabilita'."""
            outs: list[str] = []
            for r in range(1, reps + 1):
                out = run_seq(seq, f"{label_prefix}{r}", f"rep{r}")
                outs.append(out)
                if expected is not None:
                    if out != expected:
                        break
                else:
                    if out not in (PASS, FAIL) or (len(outs) > 1 and out != outs[0]):
                        break
            return outs

        # Step A1: fino a 3x ISOLATED (early-exit se instabile gia' al 1o/2o giro)
        iso_outcomes = run_reps_early_exit([tfile], "iso", expected=None)
        print(f"  Step A1 ISOLATED ({len(iso_outcomes)}/{reps}x): {iso_outcomes}", flush=True)

        if len(iso_outcomes) == reps and all(x == PASS for x in iso_outcomes):
            effective_cls = "OD_VICTIM"
        elif len(iso_outcomes) == reps and all(x == FAIL for x in iso_outcomes):
            effective_cls = "OD_BRITTLE"
        else:
            print("  -> Esito instabile in ISOLATED: classificato FALSE_POSITIVE_NOD.", flush=True)
            report["results"].append({
                **base_entry,
                "status": "FALSE_POSITIVE_NOD",
                "reason": "unstable_in_isolated",
                "isolated_outcomes": iso_outcomes,
                "ddmin_evals": eval_counter[0],
            })
            _save_report()
            continue

        # Seleziona i prefissi coerenti con effective_cls (gestisce anche riclassificazioni B->V o V->B)
        candidate_prefixes = c["fail_prefixes"] if effective_cls == "OD_VICTIM" else c["pass_prefixes"]
        non_empty_prefixes = [p for p in candidate_prefixes if p["prefix"]]

        if not candidate_prefixes:
            print(
                f"  -> Nessuna run non-ISOLATED compatibile con {effective_cls}: classificato FALSE_POSITIVE_NOD.",
                flush=True,
            )
            report["results"].append({
                **base_entry,
                "status": "FALSE_POSITIVE_NOD",
                "reason": "no_matching_prefix_for_effective_class",
                "effective_class": effective_cls,
                "isolated_outcomes": iso_outcomes,
                "ddmin_evals": eval_counter[0],
            })
            _save_report()
            continue

        if not non_empty_prefixes:
            print("  -> Solo prefissi vuoti (rank=1): classificato FALSE_POSITIVE_NOD.", flush=True)
            report["results"].append({
                **base_entry,
                "status": "FALSE_POSITIVE_NOD",
                "reason": "empty_prefix_rank1",
                "effective_class": effective_cls,
                "isolated_outcomes": iso_outcomes,
                "ddmin_evals": eval_counter[0],
            })
            _save_report()
            continue

        # Target outcome da riprodurre col prefisso:
        # - per OD_VICTIM: vogliamo FAIL
        # - per OD_BRITTLE: vogliamo PASS
        target_outcome = FAIL if effective_cls == "OD_VICTIM" else PASS

        # Step A2: prova tutti i prefissi unici dal piu' corto al piu' lungo (con early-exit)
        winning_source_run = non_empty_prefixes[0]["source_run"]
        winning_prefix = non_empty_prefixes[0]["prefix"]
        winning_pref_outcomes: list[str] = []
        tested_prefixes: list[dict] = []
        reproduced = False

        for p_idx, p_info in enumerate(non_empty_prefixes, 1):
            p_run = p_info["source_run"]
            p_files = p_info["prefix"]
            print(
                f"  Step A2 PREFIX [{p_idx}/{len(non_empty_prefixes)}] ({len(p_files)} file da {p_run})...",
                flush=True,
            )
            pref_outcomes = run_reps_early_exit([*p_files, tfile], f"pref{p_idx}_", expected=target_outcome)
            print(
                f"    esito ({len(pref_outcomes)}/{reps}x): {pref_outcomes} (atteso: {target_outcome})",
                flush=True,
            )
            tested_prefixes.append({
                "source_run": p_run,
                "prefix_len": len(p_files),
                "outcomes": pref_outcomes,
            })
            if len(pref_outcomes) == reps and all(x == target_outcome for x in pref_outcomes):
                winning_source_run = p_run
                winning_prefix = p_files
                winning_pref_outcomes = pref_outcomes
                reproduced = True
                break

        if not reproduced:
            print(
                f"  -> Comportamento non riproducibile su nessuno dei {len(non_empty_prefixes)} prefissi: "
                "classificato FALSE_POSITIVE_NOD.",
                flush=True,
            )
            report["results"].append({
                **base_entry,
                "source_run": non_empty_prefixes[0]["source_run"],
                "prefix": non_empty_prefixes[0]["prefix"],
                "status": "FALSE_POSITIVE_NOD",
                "reason": "prefix_not_reproducible",
                "effective_class": effective_cls,
                "isolated_outcomes": iso_outcomes,
                "prefix_outcomes": tested_prefixes[0]["outcomes"] if tested_prefixes else [],
                "tested_prefixes": tested_prefixes,
                "ddmin_evals": eval_counter[0],
            })
            _save_report()
            continue

        # Step B: ddmin sul prefisso che ha riprodotto il comportamento
        print(f"  Step B avvio ddmin su {len(winning_prefix)} file ({winning_source_run})...", flush=True)

        def ddmin_oracle(subset: list[str]) -> str:
            out = run_seq([*subset, tfile], f"dd{len(subset)}", "ddmin")
            print(f"    ddmin |subset|={len(subset):2d} -> {out}", flush=True)
            if out == target_outcome:
                return FAIL  # nella convenzione ddmin, FAIL = "proprieta' target riprodotta"
            if out == UNRESOLVED:
                return UNRESOLVED
            return PASS

        minimal = ddmin(ddmin_oracle, winning_prefix, verify_initial=False)
        print(f"  Step B completato -> partner minimi ({len(minimal)}): {minimal}", flush=True)

        # Step C: conferma fino a 3x sulla sequenza minima [minimal..., tfile] (con early-exit)
        min_outcomes = run_reps_early_exit([*minimal, tfile], "min", expected=target_outcome)
        print(f"  Step C CONFERMA ({len(min_outcomes)}/{reps}x): {min_outcomes}", flush=True)

        if len(min_outcomes) == reps and all(x == target_outcome for x in min_outcomes):
            final_status = "CONFIRMED_VICTIM" if effective_cls == "OD_VICTIM" else "CONFIRMED_BRITTLE"
        else:
            final_status = "UNCONFIRMED_FLAKY"

        report["results"].append({
            **base_entry,
            "source_run": winning_source_run,
            "prefix": winning_prefix,
            "status": final_status,
            "effective_class": effective_cls,
            "minimal_partners": minimal,
            "isolated_outcomes": iso_outcomes,
            "prefix_outcomes": winning_pref_outcomes,
            "tested_prefixes": tested_prefixes,
            "minimal_outcomes": min_outcomes,
            "ddmin_evals": eval_counter[0],
        })
        _save_report()

    _save_report()
    print(f"\nSalvato report completo in: {out_json}", flush=True)
    return out_json


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verifica candidati OD a parallel=1 ed esegue ddmin (Zeller 2002) per trovare Polluter/State-Setter minimi."
    )
    parser.add_argument("image", help="Nome immagine Docker (es. e2e-n8n)")
    parser.add_argument("results_dir", type=Path, help="Cartella results della repo (es. repositories/nodejs/cypress/n8n-io_n8n/results)")
    parser.add_argument("--reps", type=int, default=3, help="Ripetizioni di conferma per ISOLATED/PREFIX/MINIMAL (default: 3)")
    parser.add_argument("--only-file", default="", help="Filtra solo i candidati il cui file contiene questa sottostringa")
    parser.add_argument("--dry-run", action="store_true", help="Mostra candidati e prefissi senza lanciare Docker")
    args = parser.parse_args()

    verify_and_minimize(
        args.image,
        args.results_dir.resolve(),
        reps=args.reps,
        only_file=args.only_file,
        dry_run=args.dry_run,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

