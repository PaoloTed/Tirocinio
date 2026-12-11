#!/usr/bin/env python3
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ordine.analyzer import analyze_dir
from ordine.runner import STRATEGIES, build_order, discover_files, run_battery, run_ordered_suite

with open(os.environ.get("E2E_CONFIG", "/opt/e2e/config.json"), encoding="utf-8") as f:
    cfg = json.load(f)

APP_DIR = os.environ.get("E2E_APP_DIR", "/app")
TEST_DIR = cfg.get("test_workdir") or APP_DIR
RESULTS_BASE = os.environ.get("E2E_RESULTS_DIR", "/opt/e2e/results")
RESULTS_DIR = os.path.join(RESULTS_BASE, "commits")
ORDER_DIR = os.path.join(RESULTS_BASE, "order")


def _head_sha():
    res = subprocess.run("git rev-parse HEAD", shell=True, cwd=APP_DIR, capture_output=True, text=True)
    return res.stdout.strip() if res.returncode == 0 else "unknown"


T0_COMMIT = os.environ.get("T0_COMMIT") or _head_sha()
state = {"sha": T0_COMMIT, "date": "", "time": ""}


def run(cmd, cwd=APP_DIR, check=True):
    return subprocess.run(cmd, shell=True, cwd=cwd, check=check)


def checkout(sha, date="", time_str=""):
    run(f"git clean -fd && git checkout -f {sha}")
    if cfg.get("install_cmd"):
        run(cfg["install_cmd"])
    if cfg.get("build_cmd"):
        run(cfg["build_cmd"])
    state.update(sha=sha, date=date, time=time_str)


def run_tests(extra=""):
    Path(RESULTS_DIR).mkdir(parents=True, exist_ok=True)
    out_file = f"{RESULTS_DIR}/{state['date']}_{state['time']}_{state['sha']}.json"
    res = run(f"PLAYWRIGHT_JSON_OUTPUT_NAME={out_file} {cfg['test_cmd']} {extra} --reporter=list,json", cwd=TEST_DIR, check=False)
    print(f"\nExit code: {res.returncode} | Report: {out_file}")


def run_range(file_path, start_n, end_n, extra=""):
    with open(file_path, encoding="utf-8") as f:
        for line in f:
            parts = line.split()
            if parts and start_n <= int(parts[1]) <= end_n:
                _, num, date, time_str, sha = parts[:5]
                print(f"\n>>> Commit {num}: {sha} ({date} {time_str})")
                checkout(sha, date, time_str)
                run_tests(extra)


while True:
    print(f"\n=== {cfg.get('repo_name', 'E2E')} | commit={state['sha'][:9]} ({state['date']} {state['time']}) ===")
    print("1. Reset a t0_commit")
    print("2. Checkout commit")
    print("3. Mostra commit attuale")
    print("4. Esegui test Playwright")
    print("5. Esegui test su intervallo commit da file")
    print("6. [Ordine] Discovery file di test")
    print("7. [Ordine] Singola strategia (NORMAL / REVERSE / RANDOM / ISOLATED)")
    print("8. [Ordine] Batteria completa (3x NORMAL + REVERSE + 3x RANDOM + ISOLATED)")
    print("9. [Ordine] Analizza risultati ordine")
    print("0. Esci")

    choice = input("\nScelta: ").strip()
    try:
        if choice == "0":
            break
        elif choice == "1":
            checkout(T0_COMMIT)
        elif choice == "2":
            checkout(input("SHA commit: ").strip())
        elif choice == "3":
            print(f"Commit: {state['sha']}\nData:   {state['date']}\nOra:    {state['time']}")
        elif choice == "4":
            run_tests(input("Test specifico (Invio = tutti): ").strip())
        elif choice == "5":
            run_range(
                input("Path file commit: ").strip(),
                int(input("Commit iniziale (x): ").strip()),
                int(input("Commit finale (y): ").strip()),
                input("Test specifico (Invio = tutti): ").strip(),
            )
        elif choice == "6":
            files = discover_files(cfg, TEST_DIR)
            print(f"\nTotale file trovati: {len(files)}")
            for i, f in enumerate(files, 1):
                print(f"  {i:2d}. {f}")
        elif choice == "7":
            strat = input("Strategia [NORMAL / REVERSE / RANDOM / ISOLATED]: ").strip().upper()
            if strat == "ISOLATED":
                target = input("File di test da isolare: ").strip()
                if target:
                    tag = "ISOLATED_" + re.sub(r"[^A-Za-z0-9_.-]+", "_", target)
                    run_ordered_suite(cfg, TEST_DIR, ORDER_DIR, state["sha"], [target], "ISOLATED", run_tag=tag)
            elif strat in STRATEGIES:
                seed = int(input("Seed [101]: ").strip() or "101") if strat == "RANDOM" else ""
                files = build_order(discover_files(cfg, TEST_DIR), strat, seed=seed if strat == "RANDOM" else None)
                run_ordered_suite(cfg, TEST_DIR, ORDER_DIR, state["sha"], files, strat, seed=seed)
            else:
                print("Strategia non valida.")
        elif choice == "8":
            run_battery(cfg, TEST_DIR, ORDER_DIR, state["sha"])
        elif choice == "9":
            analyze_dir(Path(ORDER_DIR) / state["sha"])
    except Exception as exc:
        print(f"\n[ERRORE] {exc}")
