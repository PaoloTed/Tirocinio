#!/usr/bin/env python3
"""
Lancia la batteria completa (3x NORMAL + REVERSE + 3x RANDOM + ISOLATED)
aprendo una finestra di terminale (Konsole) per ogni container in parallelo.

Uso:
    python3 run_battery_docker.py <immagine_docker> <cartella_results> [num_container] [--full-isolated]
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ISOLATED_REPS = 3

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.analyzer import analyze_dir


def container_esiste(nome):
    res = subprocess.run(
        ["docker", "ps", "-a", "--format", "{{.Names}}"],
        capture_output=True, text=True,
    )
    return nome in res.stdout.splitlines()


def lancia_container(image, results_dir, tag, strategia, extra=""):
    nome = f"{image}-{tag}"
    if container_esiste(nome):
        print(f"[SALTO] Container '{nome}' gia' esistente.", flush=True)
        return

    print(f"[AVVIO] {nome}", flush=True)
    cfg_host = results_dir.parent / "docker" / "config.json"
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass
    docker_cmd = [
        "docker", "run", "--rm", "--init", "--ipc=host",
        *extra_docker_args,
        "--name", nome,
        "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
        "-v", f"{results_dir}:/opt/e2e/results",
        *cfg_mount,
        "-e", "PYTHONPATH=/opt/e2e/interfaccia",
        image, "python3", "-m", "ordine.runner", tag, strategia, str(extra),
    ]
    use_konsole = (
        os.environ.get("E2E_NO_KONSOLE") != "1"
        and shutil.which("konsole") is not None
        and bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    )
    if use_konsole:
        cmd = ["konsole", "--nofork", "-p", f"tabtitle={nome}", "-e", *docker_cmd]
    else:
        cmd = docker_cmd
    res = subprocess.run(cmd)
    print(f"[FINE]  {nome} (exit={res.returncode})", flush=True)


def esegui_in_parallelo(image, results_dir, lista_run, num_container):
    with ThreadPoolExecutor(max_workers=num_container) as executor:
        futures = []
        for tag, strategia, extra in lista_run:
            f = executor.submit(lancia_container, image, results_dir, tag, strategia, extra)
            futures.append(f)

        for f in futures:
            f.result()


def _all_observed_files(cartella_risultati: Path) -> list[str]:
    csv_path = cartella_risultati / "order_test_results.csv"
    if not csv_path.is_file():
        return []
    files = set()
    with csv_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            fn = (row.get("file") or "").strip()
            if fn:
                files.add(fn)
    return sorted(files)


# 1. Leggi gli argomenti e controlla che l'immagine Docker esista
parser = argparse.ArgumentParser(
    description="Lancia la batteria d'ordine (3x NORMAL + REVERSE + 3x RANDOM + ISOLATED) in container Docker."
)
parser.add_argument("image", help="Nome immagine Docker (es. e2e-n8n)")
parser.add_argument("results_dir", type=Path, help="Cartella results della repo")
parser.add_argument("num_container", nargs="?", type=int, default=3, help="Container paralleli (default: 3)")
parser.add_argument(
    "--full-isolated",
    action="store_true",
    help="Esegue ISOLATED (1x) su TUTTI i file della suite (scopre anche gli Universal Brittle), oltre a 3x sui candidati.",
)
args = parser.parse_args()

image = args.image
results_dir = args.results_dir.resolve()
num_container = args.num_container
full_isolated = args.full_isolated
results_dir.mkdir(parents=True, exist_ok=True)

check_img = subprocess.run(["docker", "image", "inspect", image], capture_output=True)
if check_img.returncode != 0:
    print(f"Errore: immagine Docker '{image}' non trovata.")
    sys.exit(1)

sha = subprocess.run(["docker", "run", "--rm", image, "printenv", "T0_COMMIT"], capture_output=True, text=True).stdout.strip()
if not sha:
    print("Errore: variabile T0_COMMIT non trovata nell'immagine.")
    sys.exit(1)

# 2. Prima fase: 3x NORMAL + REVERSE + 3x RANDOM
run_principali = [
    ("NORMAL_1", "NORMAL", ""),
    ("NORMAL_2", "NORMAL", ""),
    ("NORMAL_3", "NORMAL", ""),
    ("REVERSE", "REVERSE", ""),
    ("RANDOM_1_s101", "RANDOM", 101),
    ("RANDOM_2_s102", "RANDOM", 102),
    ("RANDOM_3_s103", "RANDOM", 103),
]

esegui_in_parallelo(image, results_dir, run_principali, num_container)

# 3. Analizza e trova eventuali file candidati OD
cartella_risultati = results_dir / "order" / sha
candidati = analyze_dir(cartella_risultati)

# 4. Seconda fase: ISOLATED
#    - modalita' standard: 3x sui soli file candidati OD
#    - --full-isolated   : 1x su TUTTI i file della suite (per intercettare Universal Brittle) + 3x sui candidati
run_isolate = []
cand_set = set(candidati)
if full_isolated:
    tutti_i_file = _all_observed_files(cartella_risultati)
    print(f"\n>>> Modalita' --full-isolated attiva: {len(tutti_i_file)} file totali ({len(cand_set)} candidati).", flush=True)
    for file_test in tutti_i_file:
        nome_pulito = re.sub(r"[^A-Za-z0-9_.-]+", "_", file_test).strip("_")
        reps = ISOLATED_REPS if file_test in cand_set else 1
        for rep in range(1, reps + 1):
            run_isolate.append((f"ISOLATED_{rep}_{nome_pulito}", "ISOLATED", file_test))
elif candidati:
    for file_test in candidati:
        nome_pulito = re.sub(r"[^A-Za-z0-9_.-]+", "_", file_test).strip("_")
        for rep in range(1, ISOLATED_REPS + 1):
            run_isolate.append((f"ISOLATED_{rep}_{nome_pulito}", "ISOLATED", file_test))

if run_isolate:
    esegui_in_parallelo(image, results_dir, run_isolate, num_container)
    nuovi_candidati = analyze_dir(cartella_risultati)
    if full_isolated:
        # Conferma a ISOLATED_REPS (3x) eventuali nuovi candidati emersi dal solo giro 1x (es. Universal Brittle)
        extra_files = sorted(set(nuovi_candidati) - cand_set)
        if extra_files:
            print(f"\n>>> Conferma ISOLATED (x{ISOLATED_REPS}) su {len(extra_files)} nuovi file candidati...", flush=True)
            extra_runs = []
            for file_test in extra_files:
                nome_pulito = re.sub(r"[^A-Za-z0-9_.-]+", "_", file_test).strip("_")
                for rep in range(2, ISOLATED_REPS + 1):
                    extra_runs.append((f"ISOLATED_{rep}_{nome_pulito}", "ISOLATED", file_test))
            esegui_in_parallelo(image, results_dir, extra_runs, num_container)
            analyze_dir(cartella_risultati)
