#!/usr/bin/env python3
"""Orchestratore notturno fault-tolerant per NIO (<t, t>) su Playwright.

Esegue in coda sequenziale (1 container alla volta) due liste completamente disgiunte:
  - `--profile azure`: 15 repository sulla VM Azure (con git commit/push + pulizia disco per repo)
  - `--profile pc`   : 15 repository sul PC locale

Per ciascuna repository:
  1. Build dell'immagine Docker se non presente (clonando `repo/` se mancante).
  2. Esecuzione `entire-suite` (`run_nio_test_docker.py`), se non gia' presente.
  3. Se emergono file con `NIO_CANDIDATE`, conferma `3x` in `isolated-method`
     (`run_nio_isolated_docker.py --mode isolated-method --reps 3`, max 10 file).
  4. Su `azure`: commit/push dei risultati su GitHub e rimozione `repo/`.
  5. Su entrambi: pulizia immagine Docker (`docker rmi -f`) e `docker builder prune -af`.
"""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import shutil
import subprocess
import sys
import time

SCRIPTS_DIR = Path(__file__).resolve().parent
E2E_ROOT = SCRIPTS_DIR.parents[1]
REPO_ROOT = E2E_ROOT.parent
PW_ROOT = E2E_ROOT / "repositories" / "nodejs" / "playwright"

sys.path.insert(0, str(SCRIPTS_DIR))
from ordine.nio_test_runner import analyze_nio_test_dir

AZURE_QUEUE = [
    ("baptistearno_typebot.io", "e2e-typebot", "a0ba8c5c2a51668350f8a91ee077f61692090356", "https://github.com/baptistearno/typebot.io.git"),
    ("eclipse-theia_theia", "e2e-theia", "52ac2a4855874fbf4661f591c3c72f8b28e24e99", "https://github.com/eclipse-theia/theia.git"),
    ("ianstormtaylor_slate", "e2e-slate", "e71e6ce2473a62b807104b1f2ea7bb2b1b5c6135", "https://github.com/ianstormtaylor/slate.git"),
    ("quilljs_quill", "e2e-quill", "d5ac3350dfb1f69f0c3591ba5c7e252a07b264fd", "https://github.com/quilljs/quill.git"),
    ("jupyterlite_jupyterlite", "e2e-jupyterlite", "55b565b5e88fb5d9715114686687517c465e8a8b", "https://github.com/jupyterlite/jupyterlite.git"),
    ("fabricjs_fabric.js", "e2e-fabricjs", "2953be4cb35dca41bedce9115673be1ced561d32", "https://github.com/fabricjs/fabric.js.git"),
    ("dxos_dxos", "e2e-dxos", "1ada56e1267f33f81433fbc19d807fcd33870e0d", "https://github.com/dxos/dxos.git"),
    ("xyflow_xyflow", "e2e-xyflow", "2c590b90787aabce42de2b4108174bdf31ad6155", "https://github.com/xyflow/xyflow.git"),
    ("klembot_twinejs", "e2e-twinejs", "55ca65dbb9991ed588c3f01049e4a0e7ce16d43a", "https://github.com/klembot/twinejs.git"),
    ("master-co_css", "e2e-master-css", "4157fb2f49e4bbbebb2e8aef4a61f2669f649af7", "https://github.com/master-co/css.git"),
    ("mkosir_react-parallax-tilt", "e2e-react-parallax-tilt", "0ec95fb9e1c53fb2af4963444f62545a7989ee02", "https://github.com/mkosir/react-parallax-tilt.git"),
    ("carbon-design-system_carbon", "e2e-carbon", "203c3b9f38f95cdb2e262699b28aa1f0adb6271c", "https://github.com/carbon-design-system/carbon.git"),
    ("valor-software_ngx-bootstrap", "e2e-ngx-bootstrap", "5b0fc2e5095d8365108d30fc17009d030a29ee64", "https://github.com/valor-software/ngx-bootstrap.git"),
    ("ng-bootstrap_ng-bootstrap", "e2e-ng-bootstrap", "b5d5febde5691286211dd2401c2cb5334db0851f", "https://github.com/ng-bootstrap/ng-bootstrap.git"),
    ("nhn_tui.calendar", "e2e-tui-calendar", "b53e765e8d896ab7c63d9b9b9515904119a72f46", "https://github.com/nhn/tui.calendar.git"),
]

PC_QUEUE = [
    ("duckduckgo_duckduckgo-privacy-extension", "e2e-duckduckgo", "289872fecf233b40a46d3a75921b186546218a37", "https://github.com/duckduckgo/duckduckgo-privacy-extension.git"),
    ("modernweb-dev_web", "e2e-modernweb", "cd6b0a27ad30db0fef88da02e79a7579059ecdde", "https://github.com/modernweb-dev/web.git"),
    ("react-navigation_react-navigation", "e2e-react-navigation", "afcfd3587fe77e7eca05ffaf27600b9837d8da99", "https://github.com/react-navigation/react-navigation.git"),
    ("relative-ci_bundle-stats", "e2e-bundle-stats", "9c3a59eea168514335531a9b39f80ae0da3531ae", "https://github.com/relative-ci/bundle-stats.git"),
    ("vercel_turbo", "e2e-turbo", "ad6b88b0a711f9851013a1780865215e363136ab", "https://github.com/vercel/turbo.git"),
    ("opensumi_core", "e2e-opensumi", "6e1d394b9fc6e035399cd5c34d901df268adfaed", "https://github.com/opensumi/core.git"),
    ("nocodb_nocodb", "e2e-nocodb", "65797c01c6b32ddef7bec4f4aaf29ca2fd9b9b97", "https://github.com/nocodb/nocodb.git"),
    ("jupyterlab_jupyterlab", "e2e-jupyterlab", "f42ef9daf27d95dba542b54b3bcc93843d3acbc8", "https://github.com/jupyterlab/jupyterlab.git"),
    ("arnog_mathlive", "e2e-mathlive", "ae2f0429962798b61cad23143295bac20585fec6", "https://github.com/arnog/mathlive.git"),
    ("tldraw_tldraw", "e2e-tldraw", "408a26911447c37a3c3be033ffdff336d9c3573e", "https://github.com/tldraw/tldraw.git"),
    ("mui_material-ui", "e2e-material-ui", "e1d94d5ce097815bcd738352e69bb43ce03bd266", "https://github.com/mui/material-ui.git"),
    ("primer_react", "e2e-primer-react", "e421f32002ad07582d0221862f7afb6e8afbbc51", "https://github.com/primer/react.git"),
    ("tryghost_koenig", "e2e-koenig", "25bc8a514eb8b080a4ed23959ac4229f18cb3cff", "https://github.com/tryghost/koenig"),
    ("xtermjs_xterm.js", "e2e-xterm", "53bc9f8442994d75ad522a117a0c2ffd78e50781", "https://github.com/xtermjs/xterm.js.git"),
    ("floating-ui_floating-ui", "e2e-floating-ui", "25bba7d2d7a4366ab94964680b09ab3c83fc513b", "https://github.com/floating-ui/floating-ui.git"),
]


def _parse_stop_utc(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _run(cmd: list[str], cwd: Path, timeout: int | None = None, check: bool = True) -> subprocess.CompletedProcess:
    print(f"$ {' '.join(cmd)}", flush=True)
    return subprocess.run(cmd, cwd=cwd, timeout=timeout, check=check)


def _image_exists(tag: str) -> bool:
    return subprocess.run(
        ["docker", "image", "inspect", tag],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ).returncode == 0


def _append_status(status_log: Path, line: str) -> None:
    status_log.parent.mkdir(parents=True, exist_ok=True)
    with status_log.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def _push_azure_results(name: str, results_dir: Path) -> None:
    paths = [results_dir / sub for sub in ("nio_test", "nio_isolated_method", "nio_compare") if (results_dir / sub).exists()]
    if not paths:
        return
    _run(["git", "pull", "--rebase", "origin", "main"], cwd=REPO_ROOT, timeout=180, check=False)
    rel_paths = [str(p.relative_to(REPO_ROOT)) for p in paths]
    _run(["git", "add", *rel_paths], cwd=REPO_ROOT, timeout=60, check=False)
    has_changes = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=REPO_ROOT).returncode != 0
    if has_changes:
        _run(["git", "commit", "-m", f"Risultati NIO overnight (ES/IM) su {name}"], cwd=REPO_ROOT, timeout=60, check=False)
        _run(["git", "push"], cwd=REPO_ROOT, timeout=180, check=False)


def _cleanup_docker(tag: str) -> None:
    subprocess.run(["docker", "rmi", "-f", tag], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["docker", "builder", "prune", "-af"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _fmt_counts(info: dict) -> str:
    if not info:
        return "none"
    return (
        f"tot={info.get('total_tests', 0)} idemp={info.get('IDEMPOTENT_PASS', 0)} "
        f"nio={info.get('NIO_CANDIDATE', 0)} fail2={info.get('ALWAYS_FAIL', 0)}"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Orchestratore notturno Playwright NIO.")
    parser.add_argument("--profile", required=True, choices=["azure", "pc"])
    parser.add_argument("--stop-utc", default="2026-12-17T08:00:00", help="Deadline UTC ISO-8601")
    parser.add_argument("--status-log", type=Path, required=True, help="File log riepilogo per repo")
    args = parser.parse_args()

    deadline = _parse_stop_utc(args.stop_utc)
    queue = AZURE_QUEUE if args.profile == "azure" else PC_QUEUE
    print(f"=== AVVIO OVERNIGHT [{args.profile.upper()}] | repo={len(queue)} | stop_utc={deadline.isoformat()} ===", flush=True)

    for idx, (name, tag, sha, url) in enumerate(queue, start=1):
        now_utc = datetime.now(timezone.utc)
        if now_utc >= deadline:
            msg = f"[{now_utc.strftime('%Y-%m-%d %H:%M:%SZ')}] STOP_DEADLINE reached before {name}"
            print(f"\n=== {msg} ===", flush=True)
            _append_status(args.status_log, msg)
            break

        repo_dir = PW_ROOT / name
        results_dir = repo_dir / "results"
        es_dir = results_dir / "nio_test" / sha
        im_dir = results_dir / "nio_isolated_method" / sha
        t0 = time.time()
        err_note = ""
        es_info: dict = {}
        im_info: dict = {}
        im_note = "skipped"

        print(f"\n================ [{idx}/{len(queue)}] {name} ({sha[:10]}) ================", flush=True)
        try:
            if not _image_exists(tag):
                src_dir = repo_dir / "repo"
                if not (src_dir / ".git").is_dir():
                    _run(["git", "clone", url, str(src_dir)], cwd=E2E_ROOT, timeout=900)
                dockerfile_path = repo_dir / "docker" / "Dockerfile"
                dockerfile_text = dockerfile_path.read_text(encoding="utf-8", errors="ignore")
                build_cwd = (
                    E2E_ROOT
                    if ("COPY repositories/" in dockerfile_text or "ADD repositories/" in dockerfile_text)
                    else repo_dir
                )
                _run(
                    [
                        "docker", "build",
                        "--build-arg", f"T0_COMMIT={sha}",
                        "-f", str(dockerfile_path),
                        "-t", tag,
                        ".",
                    ],
                    cwd=build_cwd,
                    timeout=2700,
                )
            else:
                print(f"Immagine {tag} gia' presente in locale.", flush=True)

            if not (es_dir / "nio_test_runs.csv").is_file():
                _run(
                    ["python3", "-u", "scripts/interfaccia/run_nio_test_docker.py", tag, str(results_dir)],
                    cwd=E2E_ROOT,
                    timeout=7200,
                )
            else:
                print(f"ES gia' presente in {es_dir}, salto ES.", flush=True)

            es_info = analyze_nio_test_dir(es_dir)
            cand_files: list[str] = []
            for _, fn, _, _ in es_info.get("groups", {}).get("NIO_CANDIDATE", []):
                if fn and fn not in cand_files:
                    cand_files.append(fn)
            cand_files = cand_files[:10]

            if cand_files:
                if not (im_dir / "nio_test_runs.csv").is_file():
                    _run(
                        [
                            "python3", "-u", "scripts/interfaccia/run_nio_isolated_docker.py",
                            tag, str(results_dir),
                            "--mode", "isolated-method",
                            "--files", *cand_files,
                            "--reps", "3",
                        ],
                        cwd=E2E_ROOT,
                        timeout=5400,
                    )
                else:
                    print(f"IM 3x gia' presente in {im_dir}, salto IM.", flush=True)
                im_info = analyze_nio_test_dir(im_dir)
                im_note = f"files={len(cand_files)} {_fmt_counts(im_info)}"
        except Exception as exc:
            err_note = f"ERR={type(exc).__name__}: {str(exc)[:180]}"
            print(f"[ERROR] {name}: {err_note}", flush=True)
        finally:
            if args.profile == "azure":
                _push_azure_results(name, results_dir)
                shutil.rmtree(repo_dir / "repo", ignore_errors=True)
            _cleanup_docker(tag)
            elapsed_s = round(time.time() - t0, 1)
            ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ")
            status_line = (
                f"[{ts}] {name} | {elapsed_s}s | ES: {_fmt_counts(es_info)} | "
                f"IM3x: {im_note}" + (f" | {err_note}" if err_note else "")
            )
            _append_status(args.status_log, status_line)
            print(f"--- [STATUS] {status_line}", flush=True)

    print(f"\n=== FINE OVERNIGHT [{args.profile.upper()}] ===", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
