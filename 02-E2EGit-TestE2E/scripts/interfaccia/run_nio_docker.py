#!/usr/bin/env python3
"""Lancia SELF_REPEAT / REPEAT2 (<F, F>) in un singolo container Docker (parallel=1)
per rilevare Self-Polluters / Non-Idempotency (NIO, Wei et al. ICST 2021).

Salva i risultati in `<cartella_results>/nio/<commit_sha>/` (separato da `results/order/`).

Uso:
    python3 scripts/interfaccia/run_nio_docker.py <immagine_docker> <cartella_results>
"""
import json
from pathlib import Path
import subprocess
import sys

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.nio_analyzer import aggregate_all_nio, analyze_nio_dir


def main() -> int:
    if len(sys.argv) < 3:
        print("Uso: python3 run_nio_docker.py <immagine_docker> <cartella_results>")
        return 1

    image = sys.argv[1]
    results_dir = Path(sys.argv[2]).resolve()
    results_dir.mkdir(parents=True, exist_ok=True)

    sha = subprocess.run(
        ["docker", "run", "--rm", image, "printenv", "T0_COMMIT"],
        capture_output=True, text=True,
    ).stdout.strip()
    if not sha:
        print(f"Errore: T0_COMMIT non trovato in '{image}'")
        return 1

    cfg_host = results_dir.parent / "docker" / "config.json"
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass

    cmd = [
        "docker", "run", "--rm", "--init", "--ipc=host",
        *extra_docker_args,
        "--name", f"{image}-nio-self-repeat",
        "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
        "-v", f"{results_dir}:/opt/e2e/results",
        *cfg_mount,
        "-e", "PYTHONPATH=/opt/e2e/interfaccia",
        image, "python3", "-m", "ordine.runner",
        "SELF_REPEAT_1", "SELF_REPEAT", "", "/opt/e2e/results/nio",
    ]
    print(f"[AVVIO NIO] {image} ({sha[:10]})", flush=True)
    res = subprocess.run(cmd)
    print(f"[FINE NIO]  {image} (exit={res.returncode})", flush=True)

    nio_dir = results_dir / "nio" / sha
    if (nio_dir / "order_runs.csv").is_file():
        analyze_nio_dir(nio_dir)
        print((nio_dir / "nio_summary.txt").read_text(encoding="utf-8"), flush=True)
        aggregate_all_nio()
    return res.returncode


if __name__ == "__main__":
    raise SystemExit(main())

