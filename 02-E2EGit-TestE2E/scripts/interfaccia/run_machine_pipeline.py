#!/usr/bin/env python3
"""Pipeline autonoma e idempotente (zero-polling) per OD + NIO su PC, Portatile e Azure VM.

Uso:
    python3 scripts/interfaccia/run_machine_pipeline.py <queue.json>
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parent.parent  # .../02-E2EGit-TestE2E
sys.path.insert(0, str(SCRIPTS_DIR))

from ordine.analyzer import analyze_dir
from ordine.nio_test_runner import analyze_nio_test_dir

STATUS_FILE = Path.home() / "pipeline_status.txt"
REQUIRED_OD_TAGS = [
    ("NORMAL_1", "NORMAL", ""),
    ("NORMAL_2", "NORMAL", ""),
    ("NORMAL_3", "NORMAL", ""),
    ("REVERSE", "REVERSE", ""),
    ("RANDOM_1_s101", "RANDOM", "101"),
    ("RANDOM_2_s102", "RANDOM", "102"),
    ("RANDOM_3_s103", "RANDOM", "103"),
]


def log_status(line: str) -> None:
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    msg = f"[{ts}] {line}"
    print(msg, flush=True)
    with STATUS_FILE.open("a", encoding="utf-8") as f:
        f.write(msg + "\n")


def run_cmd(cmd: list[str], cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess:
    print(f"$ {' '.join(cmd)}", flush=True)
    return subprocess.run(cmd, cwd=str(cwd), check=check)


def ensure_space(min_free_gb: int) -> None:
    free_gb = shutil.disk_usage("/").free / (1024**3)
    if free_gb < min_free_gb:
        log_status(f"DISK LOW ({free_gb:.1f} GB < {min_free_gb} GB): docker builder prune -f")
        run_cmd(["docker", "builder", "prune", "-f"], check=False)
        free_gb = shutil.disk_usage("/").free / (1024**3)
        if free_gb < max(10, min_free_gb - 6):
            log_status(f"DISK STILL LOW ({free_gb:.1f} GB): docker builder prune -af")
            run_cmd(["docker", "builder", "prune", "-af"], check=False)


def completed_od_tags(order_dir: Path) -> set[str]:
    runs_csv = order_dir / "order_runs.csv"
    if not runs_csv.is_file():
        return set()
    done: set[str] = set()
    with runs_csv.open(newline="", encoding="utf-8", errors="ignore") as f:
        for row in csv.DictReader(f):
            try:
                if int(float(row.get("total_tests") or 0)) <= 0:
                    continue
            except Exception:
                continue
            rid = row.get("run_id") or ""
            for tag, _, _ in REQUIRED_OD_TAGS:
                if rid.endswith(f"_{tag}"):
                    done.add(tag)
    return done


def run_partial_od_battery(image: str, results_dir: Path, sha: str, num_container: int) -> None:
    """Completa solo i tag OD mancanti (es. porsche con NORMAL_1/2 gia' salvati) + ISOLATED."""
    order_dir = results_dir / "order" / sha
    done_tags = completed_od_tags(order_dir)
    missing = [t for t in REQUIRED_OD_TAGS if t[0] not in done_tags]
    if not missing and done_tags:
        print(f"[SKIP OD] Tutti i 7 tag gia' presenti in {order_dir}", flush=True)
        return

    if not done_tags:
        run_cmd([
            "python3", "-u", "scripts/interfaccia/run_battery_docker.py",
            image, str(results_dir), str(num_container),
        ])
        return

    log_status(f"RESUME OD {image}: gia' fatti {sorted(done_tags)}, mancano {[m[0] for m in missing]}")
    cfg_host = results_dir.parent / "docker" / "config.json"
    cfg_mount = ["-v", f"{cfg_host}:/opt/e2e/config.json:ro"] if cfg_host.is_file() else []
    extra_docker_args = []
    if cfg_host.is_file():
        try:
            extra_docker_args = json.loads(cfg_host.read_text(encoding="utf-8")).get("docker_args") or []
        except Exception:
            pass

    def _run_one(tag: str, strat: str, extra: str) -> None:
        nome = f"{image}-{tag}"
        cmd = [
            "docker", "run", "--rm", "--init", "--ipc=host",
            *extra_docker_args,
            "--name", nome,
            "-v", f"{SCRIPTS_DIR}:/opt/e2e/interfaccia:ro",
            "-v", f"{results_dir}:/opt/e2e/results",
            *cfg_mount,
            "-e", "PYTHONPATH=/opt/e2e/interfaccia",
            image, "python3", "-m", "ordine.runner", tag, strat, str(extra),
        ]
        print(f"[AVVIO] {nome}", flush=True)
        res = subprocess.run(cmd)
        print(f"[FINE]  {nome} (exit={res.returncode})", flush=True)

    with ThreadPoolExecutor(max_workers=num_container) as ex:
        futs = [ex.submit(_run_one, tag, strat, extra) for tag, strat, extra in missing]
        for f in futs:
            f.result()

    candidati = analyze_dir(order_dir)
    if candidati:
        iso_runs = []
        for fn in candidati:
            clean = re.sub(r"[^A-Za-z0-9_.-]+", "_", fn).strip("_")
            for rep in range(1, 4):
                iso_runs.append((f"ISOLATED_{rep}_{clean}", "ISOLATED", fn))
        with ThreadPoolExecutor(max_workers=num_container) as ex:
            futs = [ex.submit(_run_one, tag, strat, extra) for tag, strat, extra in iso_runs]
            for f in futs:
                f.result()
        analyze_dir(order_dir)


def has_nonempty_csv(csv_path: Path, col: str = "total_tests") -> bool:
    if not csv_path.is_file():
        return False
    with csv_path.open(newline="", encoding="utf-8", errors="ignore") as f:
        for row in csv.DictReader(f):
            try:
                if int(float(row.get(col) or 0)) > 0:
                    return True
            except Exception:
                pass
    return False


def ensure_repo_and_image(item: dict) -> tuple[Path, Path]:
    fw = item.get("framework", "playwright")
    name = item["name"]
    image = item["image"]
    sha = item["sha"]
    url = item["url"]
    ctx_mode = item.get("build_context", "root")

    repo_dir = ROOT / "repositories" / "nodejs" / fw / name
    source_dir = repo_dir / "repo"
    results_dir = repo_dir / "results"
    dockerfile = repo_dir / "docker" / "Dockerfile"
    results_dir.mkdir(parents=True, exist_ok=True)

    if not (source_dir / ".git").is_dir():
        if source_dir.exists() and not any(source_dir.iterdir()):
            shutil.rmtree(source_dir)
        log_status(f"CLONE {name} from {url}")
        run_cmd(["git", "clone", url, str(source_dir)])

    chk = subprocess.run(
        ["docker", "image", "inspect", image],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if chk.returncode != 0:
        ctx = ROOT if ctx_mode == "root" else repo_dir
        log_status(f"BUILD {image} (sha={sha[:10]}, ctx={ctx.name})")
        run_cmd([
            "docker", "build",
            "--build-arg", f"T0_COMMIT={sha}",
            "-f", str(dockerfile),
            "-t", image,
            str(ctx),
        ])
    else:
        log_status(f"IMAGE {image} already present")

    return repo_dir, results_dir


def main() -> int:
    if len(sys.argv) < 2:
        print("Uso: python3 run_machine_pipeline.py <queue.json>")
        return 1

    os.environ["E2E_NO_KONSOLE"] = "1"
    cfg = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    machine = cfg.get("machine", "machine")
    default_nc = int(cfg.get("num_container", 2))
    min_free_gb = int(cfg.get("min_free_gb", 20))
    repos = cfg.get("repos", [])

    STATUS_FILE.write_text("", encoding="utf-8")
    log_status(f"PIPELINE START [{machine}] repos={len(repos)} num_container={default_nc}")

    failures = 0
    for idx, item in enumerate(repos, 1):
        name = item["name"]
        image = item["image"]
        sha = item["sha"]
        steps = set(item.get("steps", ["od", "ddmin", "nio_ff", "nio_es", "nio_iso"]))
        nc = int(item.get("num_container", default_nc))
        t0 = time.time()
        log_status(f"[{idx}/{len(repos)}] START {name} steps={sorted(steps)} nc={nc}")
        built_or_used = False
        try:
            ensure_space(min_free_gb)
            repo_dir, results_dir = ensure_repo_and_image(item)
            built_or_used = True

            # 1. OD Fase 1
            if "od" in steps:
                run_partial_od_battery(image, results_dir, sha, nc)

            # 2. OD Fase 2 (ddmin)
            if "ddmin" in steps:
                deps_file = results_dir / "order" / sha / "dependencies.json"
                if not deps_file.is_file():
                    run_cmd([
                        "python3", "-u", "scripts/interfaccia/verifica_od.py",
                        image, str(results_dir), "--reps", "3",
                    ], check=False)

            # 3. NIO <F, F>
            if "nio_ff" in steps:
                if not has_nonempty_csv(results_dir / "nio" / sha / "order_runs.csv"):
                    run_cmd([
                        "python3", "-u", "scripts/interfaccia/run_nio_docker.py",
                        image, str(results_dir),
                    ], check=False)

            # 4. NIO <t, t> ES
            if "nio_es" in steps:
                if not has_nonempty_csv(results_dir / "nio_test" / sha / "nio_test_runs.csv"):
                    run_cmd([
                        "python3", "-u", "scripts/interfaccia/run_nio_test_docker.py",
                        image, str(results_dir),
                    ], check=False)

            # 5. NIO <t, t> IF + IM 3x condizionale (solo se 1 <= NIO_CANDIDATE <= 25)
            if "nio_iso" in steps:
                es_dir = results_dir / "nio_test" / sha
                if (es_dir / "nio_test_results.csv").is_file():
                    info = analyze_nio_test_dir(es_dir)
                    cand_items = info.get("groups", {}).get("NIO_CANDIDATE", [])
                    cand_files = []
                    for _, fn, _, _ in cand_items:
                        if fn and fn not in cand_files:
                            cand_files.append(fn)
                    if 1 <= len(cand_items) <= 25 and cand_files:
                        has_if = has_nonempty_csv(results_dir / "nio_isolated_file" / sha / "nio_test_runs.csv")
                        has_im = has_nonempty_csv(results_dir / "nio_isolated_method" / sha / "nio_test_runs.csv")
                        if not (has_if and has_im):
                            mode = "both" if (not has_if and not has_im) else ("isolated-file" if not has_if else "isolated-method")
                            log_status(f"  AUTO NIO ISO ({mode}) su {len(cand_files)} file ({len(cand_items)} candidati)")
                            run_cmd([
                                "python3", "-u", "scripts/interfaccia/run_nio_isolated_docker.py",
                                image, str(results_dir),
                                "--mode", mode, "--files", *cand_files, "--reps", "3",
                            ], check=False)

            log_status(f"[{idx}/{len(repos)}] DONE {name} ({time.time() - t0:.1f}s)")
        except Exception as exc:
            failures += 1
            log_status(f"[{idx}/{len(repos)}] ERROR {name} ({time.time() - t0:.1f}s): {type(exc).__name__}: {exc}")
        finally:
            if built_or_used and item.get("remove_image", True):
                run_cmd(["docker", "image", "rm", image], check=False)

    log_status(f"PIPELINE FINISHED [{machine}] failures={failures}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
