# Piano Operativo per il Portatile (8 GB RAM) — NIO `<t, t>` e Completamenti

> **Obiettivo:** far lavorare il portatile in modo sicuro su repository leggere e sui completamenti ad alto rendimento (confronto a 3 visioni `ES` / `IF` / `IM` e repo non assegnate), **senza sovrapporsi** al lavoro già assegnato alla **VM Azure** e al **PC Fisso**.

---

## 0. Regole Operative Obbligatorie (Portatile 8 GB RAM)

1. **Sincronizza sempre Git prima di iniziare** (dopo aver fatto `git push` dal PC Fisso):
   ```bash
   cd ~/Tirocinio   # o il percorso del repo sul portatile
   git pull --rebase origin main
   ```
2. **Sempre 1 solo container alla volta (`parallel=1`):** non aprire 2 terminali Docker in parallelo su 8 GB RAM (rischio swap e falsi positivi da timeout).
3. **Libera disco dopo ogni repository:**
   ```bash
   docker rmi -f <immagine>
   docker builder prune -af
   ```
4. **Repository da NON toccare sul portatile** (già completate o in esecuzione su PC Fisso / Azure VM):
   - **Già completate:** `flipt` (`ES` + `IM 3×`), `graphweaver` (`ES` + `IM 3×`), `strapi` (`ES` + `IM 3×`), `memories` (`ES`), `openmct` (`ES`), `oasis-wallet-web` (`ES`), `documenso` (`ES` + `IM 3×` in corso su Azure).
   - **Assegnate al PC Fisso (non eseguire):** `duckduckgo`, `modernweb`, `react-navigation`, `bundle-stats`, `turbo`, `opensumi_core`, `nocodb`, `jupyterlab`, `mathlive`, `tldraw`, `material-ui`, `primer_react`, `tryghost_koenig`, `xterm.js`, `floating-ui`.
   - **Assegnate alla VM Azure (non eseguire se non controllando prima dopo `git pull`):** `typebot.io`, `theia`, `slate`, `quill`, `jupyterlite`, `fabricjs`, `xyflow` *(e la coda leggera `twinejs`..`tui.calendar` solo se Azure non ci è arrivata)*.

---

## 1. Blocco 1 — Completare il Confronto a 3 Visioni (`ES` + `IF` + `IM 3×`) (~10 min)

Sia `graphweaver` sia `flipt` hanno già `entire-suite` (`ES`) e `isolated-method 3×` (`IM`). Manca solo la vista intermedia **`isolated-file` (`IF`)** per avere la **tabella completa a 3 colonne (`ES / IF / IM`)** al 100% su entrambe le repo pilota (fondamentale per **RQ2** e **RQ3** nella tesi!).

### 1.1 `exogee-technology_graphweaver` (9 test su 4 file, ~2 min)
```bash
cd ~/Tirocinio/02-E2EGit-TestE2E

# Clona il sorgente se repo/ non esiste
[ -d repositories/nodejs/playwright/exogee-technology_graphweaver/repo/.git ] || \
  git clone https://github.com/exogee-technology/graphweaver.git repositories/nodejs/playwright/exogee-technology_graphweaver/repo

docker build \
  --build-arg T0_COMMIT=bba86f63ac271e97516d9acd6f2caab6a550ea0c \
  -f repositories/nodejs/playwright/exogee-technology_graphweaver/docker/Dockerfile \
  -t e2e-graphweaver .

python3 scripts/interfaccia/run_nio_isolated_docker.py \
  e2e-graphweaver \
  repositories/nodejs/playwright/exogee-technology_graphweaver/results \
  --mode isolated-file

docker rmi -f e2e-graphweaver && docker builder prune -af
```

### 1.2 `flipt-io_flipt` (completa i 4 file mancanti di `IF`, ~5 min)
*(Su `flags.spec.ts` e `rollouts.spec.ts` `IF` c'è già; qui lo eseguiamo su tutti e 6 i file candidati così `nio_modes_comparison.csv` ha tutti i 41 test coperti su tutte e 3 le visioni.)*
```bash
cd ~/Tirocinio/02-E2EGit-TestE2E

[ -d repositories/nodejs/playwright/flipt-io_flipt/repo/.git ] || \
  git clone https://github.com/flipt-io/flipt.git repositories/nodejs/playwright/flipt-io_flipt/repo

docker build \
  --build-arg T0_COMMIT=7578c102814de2d47cebb3184fd4456f36107884 \
  -f repositories/nodejs/playwright/flipt-io_flipt/docker/Dockerfile \
  -t e2e-flipt .

python3 scripts/interfaccia/run_nio_isolated_docker.py \
  e2e-flipt \
  repositories/nodejs/playwright/flipt-io_flipt/results \
  --mode isolated-file \
  --files flags.spec.ts namespaces.spec.ts rollouts.spec.ts rules.spec.ts segments.spec.ts tokens.spec.ts

docker rmi -f e2e-flipt && docker builder prune -af
```

---

## 2. Blocco 2 — Repo Playwright Leggere per il Portatile (`ES` + eventuale `IM 3×`)

In questo blocco trovi:
1. **`dxos_dxos`** — unica repo standalone Playwright **non assegnata né ad Azure né al PC Fisso**;
2. le **7 repo leggere** in fondo alla coda di Azure (che probabilmente Azure non raggiungerà entro le 09:00): lo script qui sotto controlla automaticamente dopo `git pull` se `results/nio_test/<sha>/nio_test_runs.csv` esiste già, e **salta** quelle già completate da Azure.

Esegui questo script Python direttamente dalla cartella `02-E2EGit-TestE2E`:

```bash
cd ~/Tirocinio/02-E2EGit-TestE2E
python3 - <<'EOF'
import subprocess, sys, shutil
from pathlib import Path

sys.path.insert(0, "scripts/interfaccia")
from ordine.nio_test_runner import analyze_nio_test_dir

E2E = Path.cwd()
PW = E2E / "repositories" / "nodejs" / "playwright"

QUEUE = [
    ("dxos_dxos", "e2e-dxos", "1ada56e1267f33f81433fbc19d807fcd33870e0d", "https://github.com/dxos/dxos.git"),
    ("klembot_twinejs", "e2e-twinejs", "55ca65dbb9991ed588c3f01049e4a0e7ce16d43a", "https://github.com/klembot/twinejs.git"),
    ("master-co_css", "e2e-master-css", "4157fb2f49e4bbbebb2e8aef4a61f2669f649af7", "https://github.com/master-co/css.git"),
    ("mkosir_react-parallax-tilt", "e2e-react-parallax-tilt", "0ec95fb9e1c53fb2af4963444f62545a7989ee02", "https://github.com/mkosir/react-parallax-tilt.git"),
    ("carbon-design-system_carbon", "e2e-carbon", "203c3b9f38f95cdb2e262699b28aa1f0adb6271c", "https://github.com/carbon-design-system/carbon.git"),
    ("valor-software_ngx-bootstrap", "e2e-ngx-bootstrap", "5b0fc2e5095d8365108d30fc17009d030a29ee64", "https://github.com/valor-software/ngx-bootstrap.git"),
    ("ng-bootstrap_ng-bootstrap", "e2e-ng-bootstrap", "b5d5febde5691286211dd2401c2cb5334db0851f", "https://github.com/ng-bootstrap/ng-bootstrap.git"),
    ("nhn_tui.calendar", "e2e-tui-calendar", "b53e765e8d896ab7c63d9b9b9515904119a72f46", "https://github.com/nhn/tui.calendar.git"),
]

for name, tag, sha, url in QUEUE:
    rdir = PW / name
    res_dir = rdir / "results"
    es_dir = res_dir / "nio_test" / sha
    im_dir = res_dir / "nio_isolated_method" / sha

    if (es_dir / "nio_test_runs.csv").is_file():
        print(f"[SKIP] {name}: ES gia' presente.")
        continue

    print(f"\n=== [{name}] ({sha[:10]}) ===", flush=True)
    try:
        src = rdir / "repo"
        if not (src / ".git").is_dir():
            subprocess.run(["git", "clone", url, str(src)], check=True)
        subprocess.run([
            "docker", "build", "--build-arg", f"T0_COMMIT={sha}",
            "-f", str(rdir / "docker" / "Dockerfile"), "-t", tag, "."
        ], check=True)
        subprocess.run(["python3", "-u", "scripts/interfaccia/run_nio_test_docker.py", tag, str(res_dir)], check=True)

        info = analyze_nio_test_dir(es_dir)
        cand_files = []
        for _, fn, _, _ in info.get("groups", {}).get("NIO_CANDIDATE", []):
            if fn and fn not in cand_files:
                cand_files.append(fn)
        if cand_files and not (im_dir / "nio_test_runs.csv").is_file():
            subprocess.run([
                "python3", "-u", "scripts/interfaccia/run_nio_isolated_docker.py",
                tag, str(res_dir), "--mode", "isolated-method", "--files", *cand_files[:10], "--reps", "3"
            ], check=True)
    except Exception as e:
        print(f"[ERRORE] {name}: {e}", flush=True)
    finally:
        subprocess.run(["docker", "rmi", "-f", tag], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["docker", "builder", "prune", "-af"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
EOF
```

---

## 3. Blocco 3 (Opzionale) — Chiusura Fase 2 OD Leggera (`verifica_od.py`)

Se avanza tempo, sul portatile resta solo **1 verifica Fase 2 rapida** (`fabricjs_fabric.js` e `mui_material-ui` sono già state completate nel commit `3e67d4c`):

- **`bcakmakoglu_vue-flow`** (Cypress, `T0_COMMIT=a90010b5c47cd1c5236611c8c420189ec3d480dd`, `1` candidato):
  ```bash
  cd ~/Tirocinio/02-E2EGit-TestE2E
  [ -d repositories/nodejs/cypress/bcakmakoglu_vue-flow/repo/.git ] || \
    git clone https://github.com/bcakmakoglu/vue-flow.git repositories/nodejs/cypress/bcakmakoglu_vue-flow/repo
  docker build --build-arg T0_COMMIT=a90010b5c47cd1c5236611c8c420189ec3d480dd \
    -f repositories/nodejs/cypress/bcakmakoglu_vue-flow/docker/Dockerfile -t e2e-vue-flow .
  python3 scripts/interfaccia/verifica_od.py e2e-vue-flow repositories/nodejs/cypress/bcakmakoglu_vue-flow/results
  docker rmi -f e2e-vue-flow && docker builder prune -af
  ```

---

## 4. Sincronizzazione Finale su GitHub

Al termine di ciascun blocco (o prima di cambiare macchina):
```bash
cd ~/Tirocinio
git pull --rebase origin main
git add 02-E2EGit-TestE2E/repositories/
git commit -m "Risultati portatile: IF 3-visioni (graphweaver/flipt) e NIO Playwright"
git push
```
