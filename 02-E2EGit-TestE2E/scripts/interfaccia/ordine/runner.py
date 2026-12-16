"""Runner universale Inter-file per test Node.js + Playwright / Cypress (NORMAL, REVERSE, RANDOM, ISOLATED)."""
import csv
from datetime import datetime
import fcntl
import fnmatch
import json
import os
from pathlib import Path
import random
import re
import shlex
import signal
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

from .analyzer import analyze_dir, is_fail, is_pass

STRATEGIES = ("NORMAL", "REVERSE", "RANDOM", "SELF_REPEAT")
RUNS_FIELDS = ["run_id", "repo", "commit_sha", "strategy", "seed", "total_tests", "passed", "failed", "skipped", "duration_ms"]
RESULTS_FIELDS = ["run_id", "test_id", "file", "project", "requested_rank", "start_time", "status", "duration_ms", "error_summary"]


def _chmod(path, mode):
    try:
        os.chmod(path, mode)
    except OSError:
        pass


_PW_VALUE_FLAGS = {
    "-c", "--config", "-g", "--grep", "--grep-invert", "-j", "--workers",
    "--max-failures", "--output", "--project", "--reporter", "--repeat-each",
    "--retries", "--shard", "--timeout", "--global-timeout", "--trace",
    "--ui-host", "--ui-port", "--tsconfig", "--browser",
}


def _strip_pw_filters(test_cmd):
    """Rimuove eventuali filtri posizionali (es. './components ./issues') dopo 'playwright test'.

    In Playwright i filtri posizionali sono combinati in OR: se test_cmd contiene cartelle
    (utili in --list per limitare la discovery), accodare il pattern di un singolo file
    eseguirebbe comunque tutta la cartella a ogni iterazione.
    """
    matches = list(re.finditer(r"\bplaywright\s+test\b", test_cmd))
    if not matches:
        return test_cmd.strip()
    m = matches[-1]
    prefix = test_cmd[:m.end()].strip()
    suffix = test_cmd[m.end():].strip()
    if not suffix:
        return prefix
    try:
        tokens = shlex.split(suffix)
    except ValueError:
        return test_cmd.strip()
    kept, i = [], 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == "--":
            break
        if tok.startswith("-"):
            kept.append(tok)
            if "=" not in tok and tok in _PW_VALUE_FLAGS and i + 1 < len(tokens):
                i += 1
                kept.append(tokens[i])
        i += 1
    return f"{prefix} {shlex.join(kept)}" if kept else prefix


def _pw_cmd(test_cmd, extra_args):
    base = test_cmd.strip()
    args = " ".join(extra_args)
    if re.search(r"(^|\s|&&|;)npm\s+(run|test)\b", base) and not re.search(r"\s--\s*$", base):
        return f"{base} -- {args}"
    return f"{base} {args}"


def _pw_env(extra=None, reuse_server=False):
    env = os.environ.copy()
    if reuse_server:
        env.pop("CI", None)
    if extra:
        env.update(extra)
    return env


def _load_json(tmp_path, stdout):
    if tmp_path.exists() and tmp_path.stat().st_size > 0:
        return json.loads(tmp_path.read_text(encoding="utf-8"))
    s, e = stdout.find("{"), stdout.rfind("}")
    if s != -1 and e > s:
        try:
            return json.loads(stdout[s:e + 1])
        except json.JSONDecodeError:
            pass
    return None


class AppServer:
    """Server opzionale: attivo solo se app_start_cmd e app_url sono in config.json."""

    def __init__(self, start_cmd, url, cwd, timeout_s=45):
        self.start_cmd = (start_cmd or "").strip()
        self.url = (url or "").strip()
        self.cwd = cwd
        self.timeout_s = timeout_s
        self.proc = None
        self._log = None

    @property
    def enabled(self):
        return bool(self.start_cmd and self.url)

    def _ready(self):
        urls = [self.url]
        if "://localhost" in self.url:
            urls += [self.url.replace("://localhost", h, 1) for h in ("://127.0.0.1", "://[::1]")]
        for u in urls:
            try:
                ctx = ssl._create_unverified_context() if u.startswith("https://") else None
                with urllib.request.urlopen(u, timeout=2, context=ctx) as r:
                    if r.status < 500:
                        return True
            except urllib.error.HTTPError as e:
                if e.code < 500:
                    return True
            except Exception:
                pass
        return False

    def __enter__(self):
        if not self.enabled:
            return self
        print(f"[Server] Avvio: {self.start_cmd} ({self.url})...", flush=True)
        self._log = tempfile.NamedTemporaryFile(mode="w+", suffix=".log", delete=False)
        self.proc = subprocess.Popen(
            self.start_cmd, shell=True, cwd=self.cwd,
            stdout=self._log, stderr=subprocess.STDOUT, start_new_session=True,
        )
        deadline = time.time() + self.timeout_s
        while time.time() < deadline:
            if self.proc.poll() is not None:
                tail = Path(self._log.name).read_text(errors="replace")[-400:]
                self.__exit__(None, None, None)
                raise RuntimeError(f"Server terminato (exit={self.proc.returncode}):\n{tail}")
            if self._ready():
                print(f"[Server] Pronto su {self.url}", flush=True)
                return self
            time.sleep(0.5)
        tail = Path(self._log.name).read_text(errors="replace")[-400:]
        self.__exit__(None, None, None)
        raise TimeoutError(f"Server non raggiungibile su {self.url} entro {self.timeout_s}s.\n{tail}")

    def __exit__(self, *args):
        if self.proc and self.proc.poll() is None:
            print("[Server] Arresto server...", flush=True)
            try:
                os.killpg(os.getpgid(self.proc.pid), signal.SIGTERM)
                self.proc.wait(timeout=5)
            except Exception:
                try:
                    os.killpg(os.getpgid(self.proc.pid), signal.SIGKILL)
                except Exception:
                    pass
        if self._log:
            self._log.close()
            Path(self._log.name).unlink(missing_ok=True)
            self._log = None


def _extra_pw_args(cfg):
    raw = (cfg.get("pw_args") or "").strip()
    return shlex.split(raw) if raw else []


def _is_cypress(cfg):
    return (cfg.get("framework") or "playwright").strip().lower() == "cypress"


def _expand_braces(pattern):
    m = re.search(r"\{([^{}]+)\}", pattern)
    if not m:
        return [pattern]
    out = []
    for alt in m.group(1).split(","):
        out.extend(_expand_braces(pattern[:m.start()] + alt + pattern[m.end():]))
    return out


def _discover_cypress_files(cfg, test_dir):
    root = Path(test_dir)
    raw_globs = cfg.get("spec_glob") or "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}"
    if isinstance(raw_globs, str):
        raw_globs = [raw_globs]
    excludes = cfg.get("spec_exclude") or []
    if isinstance(excludes, str):
        excludes = [excludes]
    exp_excludes = [p for ex in excludes for p in _expand_braces(ex)]

    found = set()
    for g in raw_globs:
        for pat in _expand_braces(g):
            for p in root.glob(pat):
                if p.is_file():
                    rel = p.relative_to(root).as_posix()
                    if any(fnmatch.fnmatch(rel, ex) for ex in exp_excludes):
                        continue
                    found.add(rel)
    return sorted(found)


def discover_files(cfg, test_dir):
    """Restituisce i file di test nell'ordine nativo del framework (Playwright o Cypress)."""
    if _is_cypress(cfg):
        return _discover_cypress_files(cfg, test_dir)
    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
        tmp = Path(tf.name)
    try:
        cmd = _pw_cmd(cfg["test_cmd"], [*_extra_pw_args(cfg), "--list", "--reporter=json"])
        res = subprocess.run(cmd, shell=True, cwd=test_dir, env=_pw_env({"PLAYWRIGHT_JSON_OUTPUT_NAME": str(tmp)}), capture_output=True, text=True)
        data = _load_json(tmp, res.stdout)
        if not data:
            raise RuntimeError(f"Discovery fallito (exit={res.returncode}): {(res.stderr or res.stdout)[-400:]}")
        files, seen = [], set()

        def collect(suites):
            for s in suites:
                f = s.get("file")
                if f and f not in seen:
                    seen.add(f)
                    files.append(f)
                collect(s.get("suites", []))

        collect(data.get("suites", []))
        return files
    finally:
        tmp.unlink(missing_ok=True)


def build_order(files, strategy, seed=None):
    out = list(files)
    s = strategy.upper()
    if s == "NORMAL":
        return out
    if s == "REVERSE":
        return list(reversed(out))
    if s == "RANDOM":
        random.Random(seed).shuffle(out)
        return out
    if s in ("SELF_REPEAT", "REPEAT2"):
        return [f for f in out for _ in range(2)]
    raise ValueError(f"Strategia non valida: {strategy}")


def _extract_rows(data, run_id, file_name, rank):
    rows = []

    def walk(suites, parents=()):
        for s in suites:
            titles = (*parents, s["title"]) if s.get("title") else parents
            for sp in s.get("specs", []):
                tid = " > ".join((*titles, sp.get("title", "")))
                for t in sp.get("tests", []):
                    r = (t.get("results") or [{}])[0]
                    raw_err = ((r.get("error") or {}).get("message") or "").splitlines()[:1]
                    err = re.sub(r"\x1b\[[0-9;]*m", "", raw_err[0])[:240] if raw_err else ""
                    rows.append({
                        "run_id": run_id, "test_id": tid, "file": file_name,
                        "project": t.get("projectName", ""), "requested_rank": rank,
                        "start_time": r.get("startTime", ""), "status": r.get("status", t.get("status", "skipped")),
                        "duration_ms": r.get("duration", 0), "error_summary": err,
                    })
            walk(s.get("suites", []), titles)

    walk(data.get("suites", []))
    return rows


def _extract_cypress_rows(data, run_id, file_name, rank, project="cypress"):
    rows = []
    for t in data.get("tests", []):
        raw_err = (t.get("error_summary") or "").splitlines()[:1]
        err = re.sub(r"\x1b\[[0-9;]*m", "", raw_err[0])[:240] if raw_err else ""
        rows.append({
            "run_id": run_id, "test_id": t.get("test_id", ""), "file": file_name,
            "project": project, "requested_rank": rank,
            "start_time": t.get("start_time", ""), "status": t.get("status", "skipped"),
            "duration_ms": t.get("duration_ms", 0), "error_summary": err,
        })
    return rows


def _append_csv(path, fields, rows):
    with path.open("a+", newline="", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0, os.SEEK_END)
        w = csv.DictWriter(f, fieldnames=fields)
        if f.tell() == 0:
            w.writeheader()
        w.writerows(rows)
        f.flush()
    _chmod(path, 0o666)


def run_ordered_suite(cfg, test_dir, results_root, commit_sha, file_list, strategy, seed="", run_tag=None):
    """Esegue file_list esattamente nell'ordine dato e appende i risultati nei CSV."""
    root = Path(results_root)
    out_dir = root / commit_sha
    out_dir.mkdir(parents=True, exist_ok=True)
    _chmod(root, 0o777)
    _chmod(out_dir, 0o777)

    tag = run_tag or (f"{strategy.upper()}_s{seed}" if seed != "" else strategy.upper())
    run_id = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{tag}"
    reset_cmd = (cfg.get("reset_cmd") or "").strip()
    file_timeout = int(cfg.get("file_timeout_s") or 900)
    raw_test_timeout = cfg.get("test_timeout_ms")
    test_timeout_ms = int(raw_test_timeout) if raw_test_timeout else None
    server_timeout = int(cfg.get("server_timeout_s") or 45)
    extra_args = _extra_pw_args(cfg)
    app_cwd = cfg.get("app_cwd") or test_dir
    server = AppServer(cfg.get("app_start_cmd"), cfg.get("app_url"), app_cwd, timeout_s=server_timeout)
    cypress_mode = _is_cypress(cfg)
    cypress_reporter = str(Path(__file__).resolve().parent / "cypress_json_reporter.js")
    all_rows, t0 = [], time.time()

    print(f"\n>>> Run [{run_id}] | {strategy.upper()} | file={len(file_list)} | server_esterno={server.enabled}", flush=True)
    if reset_cmd:
        print(f"[Reset] {reset_cmd}", flush=True)
        subprocess.run(reset_cmd, shell=True, cwd=app_cwd, check=False)

    with server:
        for rank, fname in enumerate(file_list, start=1):
            print(f"  [{rank:2d}/{len(file_list)}] {fname}", flush=True)
            with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
                tmp = Path(tf.name)
            try:
                if cypress_mode:
                    cy_cfg = "retries=0,video=false"
                    if test_timeout_ms:
                        cy_cfg += f",defaultCommandTimeout={test_timeout_ms}"
                    cmd = _pw_cmd(
                        cfg["test_cmd"],
                        [*extra_args, "--spec", shlex.quote(fname), "--config", cy_cfg, "--reporter", shlex.quote(cypress_reporter)],
                    )
                    run_env = _pw_env({"CYPRESS_JSON_OUTPUT_NAME": str(tmp)}, server.enabled)
                else:
                    pattern = f"(?:^|/){re.escape(fname.replace(chr(92), '/').lstrip('./'))}$"
                    pw_flags = [*extra_args, shlex.quote(pattern), "--workers=1", "--retries=0", "--reporter=json"]
                    if os.environ.get("E2E_PW_GREP"):
                        pw_flags += ["-g", shlex.quote(os.environ["E2E_PW_GREP"])]
                    if test_timeout_ms:
                        pw_flags.append(f"--timeout={test_timeout_ms}")
                    cmd = _pw_cmd(_strip_pw_filters(cfg["test_cmd"]), pw_flags)
                    run_env = _pw_env({"PLAYWRIGHT_JSON_OUTPUT_NAME": str(tmp)}, server.enabled)
                res = subprocess.run(
                    cmd, shell=True, cwd=test_dir,
                    env=run_env,
                    capture_output=True, text=True, timeout=file_timeout,
                )
                data = _load_json(tmp, res.stdout)
                if data:
                    if cypress_mode:
                        all_rows.extend(_extract_cypress_rows(data, run_id, fname, rank, cfg.get("browser") or "cypress"))
                    else:
                        all_rows.extend(_extract_rows(data, run_id, fname, rank))
                else:
                    print(f"      [WARN] nessun JSON per {fname} (exit={res.returncode})", flush=True)
            except subprocess.TimeoutExpired:
                print(f"      [WARN] timeout ({file_timeout}s) per {fname}", flush=True)
                all_rows.append({
                    "run_id": run_id, "test_id": f"{fname} > [FILE_TIMEOUT]", "file": fname,
                    "project": "", "requested_rank": rank, "start_time": "",
                    "status": "timedOut", "duration_ms": file_timeout * 1000,
                    "error_summary": f"File timeout exceeded ({file_timeout}s)",
                })
            finally:
                tmp.unlink(missing_ok=True)

    dur_ms = int((time.time() - t0) * 1000)
    passed = sum(1 for r in all_rows if is_pass(r["status"]))
    failed = sum(1 for r in all_rows if is_fail(r["status"]))
    skipped = sum(1 for r in all_rows if r["status"] == "skipped")

    rec = {
        "run_id": run_id, "repo": cfg.get("repo_name", "unknown"), "commit_sha": commit_sha,
        "strategy": strategy.upper(), "seed": seed, "total_tests": len(all_rows),
        "passed": passed, "failed": failed, "skipped": skipped, "duration_ms": dur_ms,
    }
    _append_csv(out_dir / "order_runs.csv", RUNS_FIELDS, [rec])
    _append_csv(out_dir / "order_test_results.csv", RESULTS_FIELDS, all_rows)
    print(f"<<< Fine [{run_id}] | tot={len(all_rows)} ok={passed} fail={failed} skip={skipped} | {dur_ms/1000:.1f}s", flush=True)
    return rec


def run_battery(cfg, test_dir, results_root, commit_sha, normal_reps=3, random_seeds=(101, 102, 103)):
    """Batteria completa: 3x NORMAL + REVERSE + 3x RANDOM + ISOLATED automatico sui candidati."""
    files = discover_files(cfg, test_dir)
    print(f"Discovery: {len(files)} file trovati.", flush=True)
    if not files:
        return

    for i in range(1, normal_reps + 1):
        run_ordered_suite(cfg, test_dir, results_root, commit_sha, files, "NORMAL", run_tag=f"NORMAL_{i}")
    run_ordered_suite(cfg, test_dir, results_root, commit_sha, build_order(files, "REVERSE"), "REVERSE", run_tag="REVERSE")
    for idx, seed in enumerate(random_seeds, start=1):
        run_ordered_suite(cfg, test_dir, results_root, commit_sha, build_order(files, "RANDOM", seed), "RANDOM", seed=seed, run_tag=f"RANDOM_{idx}_s{seed}")

    out_dir = Path(results_root) / commit_sha
    candidates = analyze_dir(out_dir)
    if candidates:
        print(f"\n>>> Fase ISOLATED su {len(candidates)} file candidati OD...", flush=True)
        for f in candidates:
            tag = "ISOLATED_" + re.sub(r"[^A-Za-z0-9_.-]+", "_", f)
            run_ordered_suite(cfg, test_dir, results_root, commit_sha, [f], "ISOLATED", run_tag=tag)
        analyze_dir(out_dir)
    else:
        print("\nNessun candidato OD rilevato: ISOLATED non necessario.", flush=True)


if __name__ == "__main__":
    # Uso diretto nel container: python3 -m ordine.runner <tag> <strategy> [seed_or_file] [out_root]
    import sys
    cfg = json.loads(Path(os.environ.get("E2E_CONFIG", "/opt/e2e/config.json")).read_text(encoding="utf-8"))
    test_dir = cfg.get("test_workdir") or "/app"
    sha = os.environ.get("T0_COMMIT", "unknown")
    tag, strat = sys.argv[1], sys.argv[2].upper()
    arg3 = sys.argv[3] if len(sys.argv) > 3 else ""
    out_root = sys.argv[4] if len(sys.argv) > 4 else "/opt/e2e/results/order"

    if strat == "ISOLATED":
        files, seed = [arg3], ""
    elif strat == "CUSTOM":
        p_arg = Path(arg3)
        if arg3 and p_arg.is_file():
            raw = p_arg.read_text(encoding="utf-8").strip()
            files = json.loads(raw) if raw.startswith("[") else [l.strip() for l in raw.splitlines() if l.strip()]
        else:
            files = [x.strip() for x in arg3.split(",") if x.strip()]
        seed = ""
    elif strat in ("SELF_REPEAT", "REPEAT2"):
        files = build_order(discover_files(cfg, test_dir), "SELF_REPEAT")
        seed = ""
        if len(sys.argv) <= 4:
            out_root = "/opt/e2e/results/nio"
    else:
        seed = int(arg3) if strat == "RANDOM" and arg3 else ""
        files = build_order(discover_files(cfg, test_dir), strat, seed=seed if seed != "" else None)

    run_ordered_suite(cfg, test_dir, out_root, sha, files, strat, seed=seed, run_tag=tag)
    print(f"__SHA__={sha}", flush=True)
