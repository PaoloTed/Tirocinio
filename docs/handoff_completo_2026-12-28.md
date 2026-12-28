# Handoff Completo — Test OD & NIO su Playwright e Cypress (4 macchine)

**Data:** 28 dicembre 2026  
**Obiettivo:** Raggiungere **75 repository Playwright valide** (`> 0` test eseguiti nei CSV) testate su:
- **OD Fase 1** (`order`: run `NORMAL`, `REVERSE`, `RANDOM`)
- **OD Fase 2** (`ddmin` via `verifica_od.py`, con verifica `dependencies.json`)
- **NIO `<F, F>`** (`nio` via `run_nio_docker.py`)
- **NIO `<t, t>`** (`nio_test`: modalità `ES` via `run_nio_test_docker.py`, più `IF` + `IM 3×` condizionale via `run_nio_isolated_docker.py` quando `1 <= NIO_CANDIDATE <= 25`)

> **Vincolo operativo:** ridurre al minimo il numero di turni/crediti LLM evitando polling continuo. Usare pipeline autonome in background e controlli mirati.  
> **Sicurezza:** non scrivere mai password nei file del repository.

---

## 1. Situazione attuale dei risultati (validi in locale sul PC Fisso)

Conteggio verificato il `2026-12-28` sulle cartelle in `/home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/repositories/nodejs/{playwright,cypress}` (solo repo con `> 0` test effettivamente eseguiti in `order_runs.csv` / `nio_test_runs.csv`):

| Framework | OD Fase 1 (`order`) | OD Fase 2 (`ddmin`) | NIO `<F, F>` (`nio`) | NIO `<t, t>` ES (`nio_test`) | NIO `<t, t>` IF/IM |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Playwright** | **52** / 75 | **12** | **51** / 75 | **55** / 75 | **0** |
| **Cypress** | **23** / 23 (100%) | **3** / 3 | **23** / 23 (100%) | N/A *(non supportato da Cypress CLI)* | N/A |
| **Totale** | **75** | **15** | **74** | **55** | **0** |

### Cosa manca per l'obiettivo 75 Playwright
- **OD Fase 1 (`order`)**: mancano **23 repo** valide
- **NIO `<F, F>` (`nio`)**: mancano **24 repo** valide
- **NIO `<t, t>` ES (`nio_test`)**: mancano **20 repo** valide
- **Repo parziali già configurate da completare / verificare:**
  - `builderio_builder` (`OD=0, NIO_FF=0, NIO_TT=1`)
  - `elementor_elementor` (`OD=0, NIO_FF=0, NIO_TT=1`)
  - `pwa-builder_pwabuilder` (`OD=0, NIO_FF=0, NIO_TT=1`)
  - `workadventure_workadventure` (`OD=1, NIO_FF=0, NIO_TT=1`)
  - `patternfly_patternfly-elements` (`results/` appena sincronizzata il 28/12 da VM 2, da includere nel prossimo conteggio/aggregazione)

### Repo completate e sincronizzate di recente (23–28 dic 2026)
- `facebook_lexical` (PC Fisso, `order` + `nio` + `nio_test`, `failures=0`)
- `microsoftgraph_microsoft-graph-explorer-v4` (Portatile, `order` + `nio` + `nio_test`, `failures=0`)
- `mui_material-ui-docs` (Azure VM 1, `order` + `nio` + `nio_test`, `failures=0`)
- `mui-org_material-ui-docs` (PC Fisso, `order` + `nio` + `nio_test`, `failures=0`)
- `getsentry_sentry-javascript` (PC Fisso, `failures=0`)
- `bigcapitalhq_bigcapital` (Azure VM 1, `order` + `nio` + `nio_test`, `failures=0`)
- `clerkinc_javascript` (Azure VM 1, `order` + `nio` + `nio_test`, `failures=0`)
- `wordpress_gutenberg` (PC Fisso, `failures=0`)
- `sefaria_sefaria-project` (Azure VM 1, `order` + `nio` + `nio_test`, `failures=0`)
- `kubeshop_monokle` (PC Fisso, `failures=0`)
- `epam_ketcher` (Azure VM 2, `order` + `nio` + `nio_test`, `failures=0`)
- `staltz_manyverse` (PC Fisso, `failures=0`)
- `patternfly_patternfly-elements` (Azure VM 2, `order` + `nio` + `nio_test`, `failures=0`, sincronizzata il 28/12)

---

## 2. Le 4 macchine: stato, collegamenti SSH e chiavi

| Macchina | Hostname / IP | Utente | Autenticazione / Chiave | Hardware & Disco | Stato al 28/12/2026 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. PC Fisso** | Locale (`100.78.66.41` via Tailscale) | `paolo` | Locale (o Tailscale SSH) | Arch/CachyOS, 16 thread, 16 GB RAM, **`36 GiB` liberi** | **Fermo / libero** |
| **2. Portatile** | `100.97.116.65` (Tailscale) | `paolo` | Tailscale SSH (senza password; a volte richiede ri-auth web) | Arch/CachyOS, 8 thread, 7.5 GB RAM + 7.5 GB swap, ~`9 GiB` liberi | **Offline** (timeout SSH) |
| **3. Azure VM 1** | `172.213.2.140` (`vm-tirocinio-nio`) | `azureuser` | `/home/paolo/Scaricati/vm-tirocinio-nio_key.pem` | Ubuntu 24.04, `Standard_E2as_v7` **Spot** (2 vCPU, 16 GB RAM, 128 GB SSD, `italynorth`, RG `VM-TIROCINIO-NIO_GRUPPO`) | **Offline / deallocata** (probabile eviction Spot) |
| **4. Azure VM 2** | `158.158.103.91` (`vm-tirocinio-nio-2`) | `azureuser` | `/home/paolo/Scaricati/vm-tirocinio-nio_key.pem` | Ubuntu 24.04, `Standard_D4s_v4` **non-Spot** (4 vCPU, 16 GB RAM + 8 GB swap, 200 GB SSD, `spaincentral`, RG `VM-TIROCINIO-NIO_GRUPPO`), **`175 GiB` liberi** | **ONLINE / libera** |

### Comandi rapidi di connessione
```bash
# Portatile (Tailscale SSH)
ssh -o ConnectTimeout=5 -o BatchMode=yes paolo@100.97.116.65

# Azure VM 1 (Spot)
ssh -i /home/paolo/Scaricati/vm-tirocinio-nio_key.pem -o StrictHostKeyChecking=no -o ConnectTimeout=5 azureuser@172.213.2.140

# Azure VM 2 (Standard non-Spot)
ssh -i /home/paolo/Scaricati/vm-tirocinio-nio_key.pem -o StrictHostKeyChecking=no -o ConnectTimeout=5 azureuser@158.158.103.91

# Riaccendere Azure VM 1 se deallocata (da Cloud Shell / Azure CLI):
az vm start -g VM-TIROCINIO-NIO_GRUPPO -n vm-tirocinio-nio
```

---

## 3. Dove trovare tutto (mappa file principali)

- **Root workspace (PC Fisso):** `/home/paolo/Scrivania/Universita/Tirocinio`
- **Root su Portatile e VM Azure:** `~/Tirocinio`
- **Database E2EGit (sorgente repo da testare):**  
  `/home/paolo/Scrivania/Universita/Tirocinio/data/IST2025_Zenodo/E2EGit_e2e.db`  
  *(tabelle principali: `repository` con `name`, `last_commit_sha`, `main_language`, `size`, `is_archived`; `gui_testing_repo_details` con `repository_name`, `number_files_playwright_js`, `number_files_playwright_ts`)*
- **Repo Docker e risultati:**  
  `/home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner_repo>/`
  - `docker/Dockerfile`
  - `docker/config.json`
  - `results/{order,nio,nio_test}/<sha>/`
- **Pipeline autonoma:**  
  `/home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/scripts/interfaccia/run_machine_pipeline.py`
- **Code JSON usate per le macchine:**  
  `/home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/scripts/interfaccia/queues/`
  - `queue_pc_next.json`
  - `queue_laptop_next.json`
  - `queue_vm1_next.json`
  - `queue_vm2_next.json`
- **Script di controllo stato 4 macchine:** `/home/paolo/stato_4_macchine.sh`
- **Log pipeline:**
  - PC Fisso: `/home/paolo/pipeline_pc.log`
  - Portatile: `~/pipeline_laptop.log`
  - Azure VM 1: `~/pipeline_vm1.log`
  - Azure VM 2: `~/pipeline_vm2.log`
- **Handoff precedente:** `/home/paolo/Scrivania/Universita/Tirocinio/docs/handoff_stato_test_4_macchine.md`

---

## 4. Come funziona la pipeline e come eseguirla

La pipeline `run_machine_pipeline.py` è idempotente e per ogni repo nella coda:
1. Verifica spazio disco (`min_free_gb`)
2. Clona la repo (se `repo/` non esiste)
3. Costruisce l'immagine Docker usando `docker/Dockerfile`
4. Esegue in sequenza `od` → `ddmin` → `nio_ff` → `nio_es` → `nio_iso` (condizionale)
5. Rimuove l'immagine Docker in `finally:` per liberare spazio

### Formato obbligatorio della queue JSON
**Attenzione:** le chiavi obbligatorie sono `name`, `url`, `sha`, `image`, **`"build_context": "repo"`**, `steps`, `num_container`.
```json
{
  "machine": "azure-vm2",
  "num_container": 2,
  "min_free_gb": 15,
  "repos": [
    {
      "name": "owner_repo",
      "url": "https://github.com/owner/repo.git",
      "sha": "<commit_sha>",
      "image": "e2e-slug",
      "build_context": "repo",
      "steps": ["od", "ddmin", "nio_ff", "nio_es", "nio_iso"],
      "num_container": 2
    }
  ]
}
```

### Come avviare in modo persistente
- **Su PC Fisso e Portatile** (usare SEMPRE `systemd-run --user`, altrimenti `nohup` viene terminato alla chiusura della sessione):
  ```bash
  systemctl --user reset-failed e2e-pc-pipeline-next 2>/dev/null || true
  systemd-run --user --unit=e2e-pc-pipeline-next /bin/bash -c \
    'export E2E_NO_KONSOLE=1; exec python3 -u /home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/scripts/interfaccia/run_machine_pipeline.py /home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/scripts/interfaccia/queues/queue_pc_next.json > /home/paolo/pipeline_pc.log 2>&1'
  ```
- **Su Azure VM 1 / VM 2:**
  ```bash
  nohup env E2E_NO_KONSOLE=1 python3 -u ~/Tirocinio/02-E2EGit-TestE2E/scripts/interfaccia/run_machine_pipeline.py ~/queue_vm2_next.json </dev/null > ~/pipeline_vm2.log 2>&1 &
  ```

### Come sincronizzare i risultati sul PC Fisso
```bash
# Da Azure VM 2 (esempio)
rsync -az -e "ssh -i /home/paolo/Scaricati/vm-tirocinio-nio_key.pem -o StrictHostKeyChecking=no" \
  azureuser@158.158.103.91:~/Tirocinio/02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner_repo>/results/ \
  /home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner_repo>/results/
```

### Pulizia disco PC Fisso / Portatile
Sul **Portatile** (`7.5 GB RAM`, disco piccolo): usare sempre `num_container=1`, `min_free_gb=5`, e cancellare `repo/` + `docker builder prune -af` dopo ogni repo.  
Sul **PC Fisso**, le vecchie cartelle `repo/` di repo già completate possono essere eliminate per recuperare spazio (40 cartelle già pulite il 23/12).

---

## 5. Errori noti e fix già applicati (non ripeterli)

1. **`"build_context": "repo"` mancante** → Docker usa `02-E2EGit-TestE2E` come context e fallisce. Metterlo sempre nelle queue JSON.
2. **`konsole` `FileNotFoundError` headless** → già gestito con `E2E_NO_KONSOLE=1` e fallback in `run_battery_docker.py`.
3. **Warning ESLint trattati come errori in build** (`microsoft-graph-explorer-v4`) → usare `CI=false npm run build` nel `Dockerfile`.
4. **OOM Node (`exit 134`) in build** → aggiungere `ENV NODE_OPTIONS=--max-old-space-size=4096`.
5. **Timeout `yarn install`** → aggiungere `--network-timeout 600000` (e `--ignore-engines` se serve).
6. **Repo che hanno fallito build Docker (da evitare o adattare a mano):**
   - `payloadcms_payload` (`pnpm install` exit 1 su PC Fisso)
   - `internxt_drive-desktop` (`npm install` exit 1)
   - `clerk_javascript` (`npm install` exit 1)
   - `island-is_island.is` (`yarn install` exit 1)
   - `cmsgov_design-system` (`yarn build:storybook` exit 1)
   - `graphcommerce-org_graphcommerce` (build exit 1)
   - `sanity-io_sanity` (monorepo: richiede `pnpm build` completo prima di `e2e:build`)
   - `mui_mui-x` (`yarn docs:build` exit 1)
   - `azure_communication-ui-library` (build exit 1)
   - `bemusic_bemuse` (eseguita ma `results/` vuoto)
   - `freecodecamp_freecodecamp` (richiede rete Docker con `mongo` + `mailhog`)
   - `workadventure_workadventure`, `shieldbattery_shieldbattery` (richiedono stack `docker compose` esterni)

---

## 6. Prossimi passi consigliati

1. **Avviare subito un nuovo batch su Azure VM 2 (`175 GiB` liberi) e PC Fisso (`36 GiB` liberi)** scegliendo nuove repo Playwright non ancora testate dal DB `E2EGit_e2e.db` (preferibilmente con `playwright.config.{ts,js}` e `npm`/`yarn` semplice).
2. **Riaccendere / ricollegare Azure VM 1** (`az vm start`) e **Portatile** (appena torna online su Tailscale `100.97.116.65`) per tornare a 4 macchine in parallelo.
3. **Quando ci si avvicina a 75 repo Playwright valide:** sincronizzare tutto sul PC Fisso, rigenerare i CSV aggregati (`aggrega_risultati.py` + `ordine.nio_analyzer`), verificare il conteggio finale e fare commit/push.
