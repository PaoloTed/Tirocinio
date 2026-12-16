# Piano di Lavoro 💻 Laptop — Campagna `SELF_REPEAT / NIO` (`<F, F>`)

> **Macchina:** Laptop (Intel Core i5 11ª gen, **8 GB RAM**)  
> **Obiettivo principale:** eseguire **`SELF_REPEAT / REPEAT2` (`<F, F>`)** per rilevare **Self-Polluters / Non-Idempotency (`NIO`, Wei et al. ICST 2021)** sulle **24 repository leggere/medie disgiunte dal PC Fisso**.  
> **Regole operative (8 GB RAM):** **1 solo container Docker alla volta**, chiudere browser/IDE pesanti, eseguire sempre `docker rmi <immagine>` subito dopo ogni repo e `docker builder prune -f` ogni 3–4 repo.

---

## 0. Prerequisito prima di iniziare sul Laptop

1. Sul **PC Fisso**, fare `git push origin main` (così arrivano `runner.py` con `SELF_REPEAT`, `run_nio_docker.py`, `nio_analyzer.py` e `verifica_od.py`).
2. Sul **Laptop**, sincronizzare:
   ```bash
   git pull --rebase
   cd 02-E2EGit-TestE2E
   ```

---

## 1. Repo GIÀ fatte o riservate al 🖥️ PC Fisso (NON TOCCARE sul Laptop)

Per evitare lavoro duplicato e conflitti Git, **non eseguire** nessuna delle seguenti repo sul Laptop:

- **Già completate o in esecuzione NIO sul PC Fisso (22 repo):**  
  `relative-ci_bundle-stats`, `modernweb-dev_web`, `pulsejet_memories`, `react-navigation_react-navigation`, `flipt-io_flipt`, `duckduckgo_duckduckgo-privacy-extension`, `owncast_owncast`, `exogee-technology_graphweaver`, `fallenbagel_jellyseerr`, `marmelab_react-admin`, `owasp_threat-dragon`, `gladysassistant_gladys`, `quilljs_quill`, `xtermjs_xterm.js`, `osrd-project_osrd`, `ianstormtaylor_slate`, `arnog_mathlive`, `ng-bootstrap_ng-bootstrap`, `oasisprotocol_oasis-wallet-web`, `eclipse-theia_theia`, `tldraw_tldraw`, `documenso_documenso`.
- **Pesanti riservate al PC Fisso (> 8 GB RAM o suite lunghe, 15 repo):**  
  `nocodb_nocodb`, `jupyterlab_jupyterlab`, `n8n-io_n8n`, `strapi_strapi`, `opensumi_core`, `baptistearno_typebot.io`, `tooljet_tooljet`, `dxos_dxos`, `workadventure_workadventure`, `jupyterlite_jupyterlite`, `tryghost_koenig`, `floating-ui_floating-ui`, `nhn_tui.calendar`, `primer_react`, `vercel_turbo`.

---

## 2. Lista Repo Assegnate al 💻 Laptop (24 repo — 100% disgiunte)

### Priorità 1 — Stateful / DB / Storage (più probabili per `NIO_SELF_POLLUTER`)

| Stato | Framework | Repository | Test | Tempo NIO stim. | Immagine | Commit `T0_COMMIT` |
|---|---|---|---:|---:|---|---|
| [ ] | Cypress | `bpatrik_pigallery2` | 29 | ~2,0 min | `e2e-pigallery2` | `fafab0db1812738d833af434e42e407fa5f52e52` |
| [ ] | Cypress | `verdaccio_verdaccio` | 18 | ~1,2 min | `e2e-verdaccio` | `717fe79fe064eacf0597edb08e4ad6d862f87744` |
| [ ] | Cypress | `laststance_react-typescript-todomvc-2022` | 16 | ~1,8 min | `e2e-todomvc` | `171ce174e849243726fc8c2ee2ea5444141d8a4a` |
| [ ] | Playwright | `klembot_twinejs` | 6 | ~1,3 min | `e2e-twinejs` | `55ca65dbb9991ed588c3f01049e4a0e7ce16d43a` |
| [ ] | Cypress | `allegro_turnilo` | 183 | ~7,8 min | `e2e-turnilo` | `baf83840ca3abff7026cc0333a157cd4fec8a895` |

### Priorità 2 — Veloci Cypress & Playwright (0,4 – 6 min ciascuna)

| Stato | Framework | Repository | Test | Tempo NIO stim. | Immagine | Commit `T0_COMMIT` |
|---|---|---|---:|---:|---|---|
| [ ] | Playwright | `master-co_css` | 7 | ~0,4 min | `e2e-master-css` | `4157fb2f49e4bbbebb2e8aef4a61f2669f649af7` |
| [ ] | Playwright | `mkosir_react-parallax-tilt` | 9 | ~0,5 min | `e2e-react-parallax-tilt` | `0ec95fb9e1c53fb2af4963444f62545a7989ee02` |
| [ ] | Playwright | `xyflow_xyflow` | 40 | ~1,0 min | `e2e-xyflow` | `2c590b90787aabce42de2b4108174bdf31ad6155` |
| [ ] | Playwright | `carbon-design-system_carbon` | 61 | ~1,1 min | `e2e-carbon` | `203c3b9f38f95cdb2e262699b28aa1f0adb6271c` |
| [ ] | Playwright | `fabricjs_fabric.js` | 20 | ~1,9 min | `e2e-fabricjs` | `2953be4cb35dca41bedce9115673be1ced561d32` |
| [ ] | Playwright | `valor-software_ngx-bootstrap` | 84 | ~2,7 min | `e2e-ngx-bootstrap` | `5b0fc2e5095d8365108d30fc17009d030a29ee64` |
| [ ] | Playwright | `mui_material-ui` | 23 | ~6,2 min | `e2e-material-ui` | `e1d94d5ce097815bcd738352e69bb43ce03bd266` |
| [ ] | Cypress | `shepherd-pro_shepherd` | 35 | ~1,0 min | `e2e-shepherd` | `a6e31b45439ecfba19aba0b4a6f034cc54761fa6` |
| [ ] | Cypress | `webpack_webpack.js.org` | 17 | ~1,3 min | `e2e-webpack-js-org` | `f71118f2fa3fd15a61a40ec0ca6da59e29ee89ee` |
| [ ] | Cypress | `vue-styleguidist_vue-styleguidist` | 39 | ~1,4 min | `e2e-vue-styleguidist` | `6158668d712c3bcc99edd61be5b56a5b173c4815` |
| [ ] | Cypress | `rx-angular_rx-angular` | 64 | ~1,4 min | `e2e-rx-angular` | `bb585460445aa32caf0cd6f77181d18f38f18007` |
| [ ] | Cypress | `graphql_graphiql` | 58 | ~2,3 min | `e2e-graphiql` | `c500e825094acac01d65840943d5ccd80e7de18a` |
| [ ] | Cypress | `milkdown_milkdown` | 89 | ~3,4 min | `e2e-milkdown` | `a1262cfa933f04a1be8cc976957c12c0ba2e346c` |
| [ ] | Cypress | `adaptlearning_adapt_framework` | 29 | ~3,6 min | `e2e-adapt` | `94cf5c59746b66cfb022c32ec514bcc9390cad48` |
| [ ] | Cypress | `bcakmakoglu_vue-flow` | 108 | ~4,7 min | `e2e-vue-flow` | `a90010b5c47cd1c5236611c8c420189ec3d480dd` |

### Priorità 3 — Cypress più lunghe (solo se resta tempo)

| Stato | Framework | Repository | Test | Tempo NIO stim. | Immagine | Commit `T0_COMMIT` |
|---|---|---|---:|---:|---|---|
| [ ] | Cypress | `react-hook-form_react-hook-form` | 88 | ~8,8 min | `e2e-react-hook-form` | `79964dc6ead20652dbe7e32d4b54558cd7dd4c97` |
| [ ] | Cypress | `svg-edit_svgedit` | 236 | ~10,4 min | `e2e-svgedit` | `29216f4f68975b0b989e60d1457803f28d630bcb` |
| [ ] | Cypress | `angular-slickgrid` | 696 | ~13,0 min | `e2e-angular-slickgrid` | `5d8d115651f209579be3a536cd8406ec830bb708` |
| [ ] | Cypress | `swagger-api_swagger-ui` | 474 | ~29,4 min | `e2e-swagger-ui` | `c0a1ca441b9662611fb68e879bc1911a7fac2994` |

---

## 3. Comando Automatico Pronto per il Laptop (1 repo alla volta + pulizia SSD)

Da eseguire dentro `02-E2EGit-TestE2E` (salta automaticamente le repo che hanno già `results/nio/` o a cui manca `repo/` in locale):

```bash
python3 - <<'EOF'
import csv, json, shutil, subprocess
from pathlib import Path

targets = [
    # Priorita' 1 (Stateful)
    ("cypress", "bpatrik_pigallery2"),
    ("cypress", "verdaccio_verdaccio"),
    ("cypress", "laststance_react-typescript-todomvc-2022"),
    ("playwright", "klembot_twinejs"),
    ("cypress", "allegro_turnilo"),
    # Priorita' 2 (Veloci PW + CY)
    ("playwright", "master-co_css"),
    ("playwright", "mkosir_react-parallax-tilt"),
    ("playwright", "xyflow_xyflow"),
    ("playwright", "carbon-design-system_carbon"),
    ("playwright", "fabricjs_fabric.js"),
    ("playwright", "valor-software_ngx-bootstrap"),
    ("playwright", "mui_material-ui"),
    ("cypress", "shepherd-pro_shepherd"),
    ("cypress", "webpack_webpack.js.org"),
    ("cypress", "vue-styleguidist_vue-styleguidist"),
    ("cypress", "rx-angular_rx-angular"),
    ("cypress", "graphql_graphiql"),
    ("cypress", "milkdown_milkdown"),
    ("cypress", "adaptlearning_adapt_framework"),
    ("cypress", "bcakmakoglu_vue-flow"),
    # Priorita' 3 (Grandi CY)
    ("cypress", "react-hook-form_react-hook-form"),
    ("cypress", "svg-edit_svgedit"),
    ("cypress", "angular-slickgrid"),
    ("cypress", "swagger-api_swagger-ui"),
]

global_map = {
    (r["framework"], r["repo"]): r["commit_sha"]
    for r in csv.DictReader(Path("results/risultati_globali.csv").open())
}

for idx, (fw, repo) in enumerate(targets, 1):
    base = Path("repositories/nodejs") / fw / repo
    sha = global_map.get((fw, repo), "")
    if not (base / "repo").is_dir():
        print(f"[SALTO] {repo}: cartella repo/ non presente sul Laptop")
        continue
    if (base / "results" / "nio" / sha / "order_runs.csv").is_file():
        print(f"[GIA' FATTA] {repo}")
        continue

    free_gb = shutil.disk_usage("/").free / (1024**3)
    print(f"\n=== [{idx}/{len(targets)}] {fw}/{repo} | SSD free={free_gb:.1f} GB ===", flush=True)
    if free_gb < 20.0:
        subprocess.run(["docker", "builder", "prune", "-f"], check=False)
        free_gb = shutil.disk_usage("/").free / (1024**3)
        if free_gb < 12.0:
            print("[STOP] Spazio SSD < 12 GB, fermo lo script.")
            break

    cfg = json.loads((base / "docker" / "config.json").read_text())
    img = cfg.get("image") or f"e2e-{repo}"
    df = base / "docker" / "Dockerfile"

    b = subprocess.run(["docker", "build", "--build-arg", f"T0_COMMIT={sha}", "-f", str(df), "-t", img, "."])
    if b.returncode != 0:
        print(f"[WARN] Build fallita per {repo}")
        continue

    try:
        subprocess.run(["python3", "scripts/interfaccia/run_nio_docker.py", img, str(base / "results")], check=False)
    finally:
        subprocess.run(["docker", "rmi", "-f", img], check=False)
        if idx % 3 == 0:
            subprocess.run(["docker", "builder", "prune", "-f"], check=False)

subprocess.run(["python3", "-m", "ordine.nio_analyzer"], env={"PYTHONPATH": "scripts/interfaccia", "PATH": "/usr/local/bin:/usr/bin:/bin"}, check=False)
EOF
```

---

## 4. Bonus Facoltativo sul Laptop — Chiudere Fase 2 (`verifica_od.py`) sulle 3 repo solo-Laptop

Le uniche 3 repo con candidati OD di Fase 1 il cui `repo/` è sul Laptop (e non sul PC Fisso) sono `fabricjs_fabric.js` (1 OD), `bcakmakoglu_vue-flow` (1 OD) e `mui_material-ui` (3 OD). Quando hai l'immagine buildata (prima del `docker rmi`), puoi lanciare anche:

```bash
python3 scripts/interfaccia/verifica_od.py e2e-fabricjs repositories/nodejs/playwright/fabricjs_fabric.js/results
python3 scripts/interfaccia/verifica_od.py e2e-vue-flow repositories/nodejs/cypress/bcakmakoglu_vue-flow/results
python3 scripts/interfaccia/verifica_od.py e2e-material-ui repositories/nodejs/playwright/mui_material-ui/results
```

---

## 5. A fine sessione (sincronizzazione Git)

```bash
cd 02-E2EGit-TestE2E
PYTHONPATH=scripts/interfaccia python3 -m ordine.nio_analyzer
python3 scripts/interfaccia/ordine/aggrega_risultati.py
cd ..
git pull --rebase
git add 02-E2EGit-TestE2E/repositories/nodejs/*/*/results/nio \
        02-E2EGit-TestE2E/repositories/nodejs/*/*/results/order/*/dependencies.json \
        02-E2EGit-TestE2E/results/risultati_nio*.csv \
        02-E2EGit-TestE2E/results/risultati_globali*.csv
git commit -m "feat: add Laptop SELF_REPEAT (NIO) results"
git push origin main
```

