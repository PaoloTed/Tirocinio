#!/usr/bin/env python3
"""
Controllo pre-flight prima di lanciare run_battery_docker.py.
Scansiona config.json, file di test e .env di una repository (host o immagine Docker)
per individuare servizi esterni/porte secondarie/API non avviabili che causerebbero timeout.

Uso:
    python3 scripts/interfaccia/preflight_check.py <cartella_repo_o_config>
Esempio:
    python3 scripts/interfaccia/preflight_check.py repositories/nodejs/playwright/baptistearno_typebot.io
    python3 scripts/interfaccia/preflight_check.py repositories/nodejs/cypress/gladysassistant_gladys
"""
from collections import defaultdict
import json
from pathlib import Path
import re
import sys

EXTERNAL_PATTERNS = {
    "Stripe / Billing": re.compile(r"\b(stripe|STRIPE_SECRET|STRIPE_PUBLISHABLE)\b", re.I),
    "S3 / MinIO / Storage": re.compile(r"\b(minio|S3_BUCKET|S3_ENDPOINT|AWS_ACCESS_KEY|aws-sdk)\b", re.I),
    "SMTP / MailHog / Email": re.compile(r"\b(mailhog|maildev|SMTP_HOST|nodemailer|sendgrid)\b", re.I),
    "Google / OAuth esterno": re.compile(r"\b(googleapis|googleSheets|GOOGLE_CLIENT_ID|GITHUB_CLIENT_ID|auth0)\b", re.I),
    "Redis": re.compile(r"\b(REDIS_URL|redis://|ioredis)\b", re.I),
    "MongoDB / Elastic": re.compile(r"\b(MONGODB_URI|mongodb://|ELASTICSEARCH)\b", re.I),
    "OpenAI / LLM API": re.compile(r"\b(OPENAI_API_KEY|api\.openai\.com)\b", re.I),
}

LOCAL_PORT_RE = re.compile(r"(?:localhost|127\.0\.0\.1):(\d{2,5})")
EXTERNAL_VISIT_RE = re.compile(r"""(?:goto|visit)\(\s*['"](https?://(?!(?:localhost|127\.0\.0\.1))[^'"]+)['"]""")
TEST_EXT_RE = re.compile(r"\.(spec|test|cy)\.(js|jsx|ts|tsx|mjs)$", re.I)


def find_repo_and_config(target: Path):
    if target.is_file() and target.name == "config.json":
        cfg_path = target
        repo_base = target.parent.parent
    else:
        repo_base = target
        cfg_path = repo_base / "docker" / "config.json"
    if not cfg_path.is_file():
        sys.exit(f"Errore: config.json non trovato in {cfg_path}")
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    return repo_base, cfg_path, cfg


def main():
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/interfaccia/preflight_check.py <cartella_repo>")
        sys.exit(1)

    repo_base, cfg_path, cfg = find_repo_and_config(Path(sys.argv[1]).resolve())
    repo_dir = repo_base / "repo"
    test_workdir_rel = (cfg.get("test_workdir") or "/app").removeprefix("/app").lstrip("/")
    scan_root = (repo_dir / test_workdir_rel) if test_workdir_rel else repo_dir
    if not scan_root.exists():
        scan_root = repo_dir

    app_start = cfg.get("app_start_cmd") or ""
    app_url = cfg.get("app_url") or ""
    declared_ports = set(LOCAL_PORT_RE.findall(app_url + " " + app_start + " " + (cfg.get("test_cmd") or "")))

    if (cfg.get("framework") or "").lower() == "cypress" and cfg.get("spec_glob"):
        raw = cfg["spec_glob"]
        globs = [raw] if isinstance(raw, str) else list(raw)
        test_files = []
        for g in globs:
            m = re.search(r"\{([^{}]+)\}", g)
            pats = [g[:m.start()] + alt + g[m.end():] for alt in m.group(1).split(",")] if m else [g]
            for pat in pats:
                test_files.extend(p for p in scan_root.glob(pat) if p.is_file())
        test_files = sorted(set(test_files))
    else:
        test_files = [
            p for p in scan_root.rglob("*")
            if p.is_file()
            and TEST_EXT_RE.search(p.name)
            and "node_modules" not in p.parts
            and "dist" not in p.parts
            and ".next" not in p.parts
        ]

    hits_by_service = defaultdict(list)
    extra_ports = defaultdict(list)
    external_urls = []
    setup_files = []

    for tf in sorted(test_files):
        rel = tf.relative_to(repo_dir).as_posix()
        if re.search(r"(global\.setup|^0[-_]|/0[-_])", rel, re.I):
            setup_files.append(rel)
        try:
            text = tf.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue

        for label, pat in EXTERNAL_PATTERNS.items():
            if pat.search(text):
                hits_by_service[label].append(rel)

        for port in set(LOCAL_PORT_RE.findall(text)):
            if port not in declared_ports:
                extra_ports[port].append(rel)

        for url in EXTERNAL_VISIT_RE.findall(text):
            external_urls.append((rel, url))

    print(f"=== PREFLIGHT CHECK: {cfg.get('repo_name', repo_base.name)} ({cfg.get('framework', 'playwright')}) ===")
    print(f"File di test scansionati: {len(test_files)} (in {scan_root.relative_to(repo_base)})")
    print(f"app_url: {app_url or '(gestito da webServer/config)'} | porte dichiarate: {sorted(declared_ports) or 'nessuna'}")
    print()

    warnings = 0

    if hits_by_service:
        print("[!] Dipendenze/servizi esterni o secondari rilevati nei test:")
        for label, files in sorted(hits_by_service.items(), key=lambda x: -len(x[1])):
            warnings += 1
            sample = ", ".join(files[:4]) + (f" (+{len(files)-4})" if len(files) > 4 else "")
            print(f"  - {label:25s}: {len(files):2d} file -> {sample}")
    else:
        print("[OK] Nessun riferimento a servizi esterni noti (Stripe, S3/MinIO, SMTP, Google API, Redis, Mongo).")

    if extra_ports:
        print("\n[!] Porte localhost usate nei test NON presenti in app_url/app_start_cmd:")
        for port, files in sorted(extra_ports.items()):
            warnings += 1
            sample = ", ".join(files[:3]) + (f" (+{len(files)-3})" if len(files) > 3 else "")
            print(f"  - localhost:{port:<6s} ({len(files)} file) -> {sample}")

    if external_urls:
        warnings += 1
        print(f"\n[!] Navigazioni verso URL esterni ({len(external_urls)}):")
        for rel, url in external_urls[:6]:
            print(f"  - {rel} -> {url}")

    if setup_files:
        print(f"\n[i] File di setup globale / numerati (possibile OD State-Setter): {', '.join(setup_files[:6])}")

    print()
    if warnings == 0:
        print("VERDETTO: VERDE — Nessuna dipendenza non avviabile evidente. Pronto per run_battery_docker.py.")
    elif warnings <= 2:
        print(f"VERDETTO: GIALLO ({warnings} avvisi) — Verifica se i servizi segnalati sono mockati o avviati da app_start_cmd.")
    else:
        print(f"VERDETTO: ROSSO ({warnings} avvisi) — Alto rischio di timeout/ALWAYS_FAIL: verifica i servizi mancanti prima di lanciare la batteria.")


if __name__ == "__main__":
    main()
