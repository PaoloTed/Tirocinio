#!/usr/bin/env python3
"""
Lancia la batteria completa (3x NORMAL + REVERSE + 3x RANDOM + ISOLATED)
aprendo una finestra di terminale (Konsole) per ogni container in parallelo.

Uso:
    python3 run_battery_docker.py <immagine_docker> <cartella_results> [num_container]
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys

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
    if os.environ.get("E2E_NO_KONSOLE") == "1":
        cmd = docker_cmd
    else:
        cmd = ["konsole", "--nofork", "-p", f"tabtitle={nome}", "-e", *docker_cmd]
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


# 1. Leggi gli argomenti e controlla che l'immagine Docker esista
if len(sys.argv) < 3:
    print("Uso: python3 run_battery_docker.py <immagine_docker> <cartella_results> [num_container]")
    sys.exit(1)

image = sys.argv[1]
results_dir = Path(sys.argv[2]).resolve()
num_container = int(sys.argv[3]) if len(sys.argv) > 3 else 3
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

# 4. Seconda fase: ISOLATED sui soli file candidati
if candidati:
    run_isolate = []
    for file_test in candidati:
        nome_pulito = file_test.replace("/", "_")
        run_isolate.append((f"ISOLATED_{nome_pulito}", "ISOLATED", file_test))

    esegui_in_parallelo(image, results_dir, run_isolate, num_container)
    analyze_dir(cartella_risultati)
