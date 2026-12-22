# Handoff Operativo — Tirocinio OD & NIO su 4 Macchine (22 dicembre 2026)

> **Scopo:** documento di contesto completo per riprendere il lavoro in una nuova chat Gemini/Antigravity senza perdere stato, infrastruttura SSH/VM, script autonomi o piano verso le **75 repository Playwright**.  
> **Workspace principale (PC Fisso):** `/home/paolo/Scrivania/Universita/Tirocinio` (repo `https://github.com/PaoloTed/Tirocinio.git`, sotto-cartella esperimenti `02-E2EGit-TestE2E`).  
> **Vincolo operativo chiave:** minimizzare il consumo di crediti/turni Gemini — **zero polling continuo**; usare script autonomi in background e controllare tutte e 4 le macchine con **1 solo comando**: `~/stato_4_macchine.sh`.

---

## 1. Infrastruttura delle 4 Macchine & Accesso SSH

| Macchina | Ruolo / Specs | Connessione SSH dal PC Fisso | Servizio / Log |
|---|---|---|---|
| **1. PC Fisso** (`paolopc-1`) | Arch/CachyOS, Ryzen 7 (16 thread), 16 GB RAM, 50 GB SSD liberi | Locale *(oppure da remoto via Tailscale SSH: `ssh paolo@100.78.66.41`)* | `systemd --user` (`e2e-pc-pipeline.service`), log `/home/paolo/pipeline_pc.log`, stato `/home/paolo/pipeline_status.txt` |
| **2. Portatile** (`paolopc`) | Arch/CachyOS, 8 thread, 7,5 GB RAM (+7,5 GB swap), 13 GB SSD liberi | `ssh paolo@100.97.116.65` *(Tailscale SSH attivo, nessuna password/chiave)* | Docker pronto (`num_container=1`, `prune` dopo ogni repo) |
| **3. Azure VM 1** (`vm-tirocinio-nio`) | Ubuntu 24.04, `Standard_E2as_v7` **Spot** (2 vCPU, 16 GB RAM, 128 GB SSD, `italynorth`, RG `VM-TIROCINIO-NIO_GRUPPO`) | `ssh -i /home/paolo/Scaricati/vm-tirocinio-nio_key.pem azureuser@172.213.2.140` | `nohup`, log `~/pipeline_vm1.log`, stato `~/pipeline_status.txt` *(attenzione: è **Spot**, può spegnersi per eviction)* |
| **4. Azure VM 2** (`vm-tirocinio-nio-2`) | Ubuntu 24.04, `Standard_D4s_v4` **Standard non-Spot** (4 vCPU, 16 GB RAM + 8 GB swap, 200 GB SSD, `spaincentral`, RG `VM-TIROCINIO-NIO_GRUPPO`) | `ssh -i /home/paolo/Scaricati/vm-tirocinio-nio_key.pem azureuser@158.158.103.91` | `nohup`, log `~/pipeline_vm2.log`, stato `~/pipeline_status.txt` *(169 GB liberi, nessuna eviction Spot)* |

- **Comando unico di monitoraggio (PC Fisso / Termius):** `~/stato_4_macchine.sh`
- **Accesso dal telefono (Termius):** con app **Tailscale** attiva sullo stesso account (`tedesco.paolo.tp@...`), connettersi a `paolo@100.78.66.41` (PC Fisso) o `paolo@100.97.116.65` (Portatile) senza password/chiave.

---

## 2. Riepilogo Metodologico: Tassonomia OD & Modalità NIO

### Categorie OD (Order Dependence)
- **`OD_VICTIM` (vittima, Polluter $P$):** `PASS` da solo (`ISOLATED 3/3`), ma `FAIL` dopo uno o più file $P$ (`<P, V> = FAIL`). $P$ sporca stato condiviso (DB, RAM server, file, configurazione) senza ripulirlo. *Esempi confermati:* `n8n` (`32-worker-view.cy.ts` lascia `executions.mode = 'queue'`), `gladys` (`SignUp.cy.js` richiede DB vuoto), `opensumi_core` (`keymaps.test.ts` altera le scorciatoie e rompe `undoRedo.test.ts`).
- **`OD_BRITTLE` (fragile, State-Setter $S$):** `FAIL` da solo (`ISOLATED 3/3`), ma `PASS` solo dopo $S$ (`<S, B> = PASS`). Non è autosufficiente: assume prerequisiti (utente, record CRUD, setup) creati da un test/file precedente.
  - **`INTRA_OD_BRITTLE`:** stessa dipendenza ma *dentro lo stesso file* tra un `test(...)` e l'altro (es. in `flipt`, 27/48 test falliscono se lanciati singolarmente con `-g`).
- **`Cleaner` ($C$):** file intermedio che ripulisce incidentalmente lo stato sporcato da $P$ (`<P, V> = FAIL`, ma `<P, C, V> = PASS`); per questo servono run `RANDOM` oltre a `REVERSE`.
- **`NOD_FLAKY` / `MIXED_FLAKY`:** cambia esito ripetendo lo **stesso** ordine (`NORMAL ×3`, `ISOLATED ×3`, `IM ×3`) o viola il vincolo `rank=1` (timing, animazioni, rete, contesa CPU).
- **`FALSE_POSITIVE_NOD`:** candidato Fase 1 che in Fase 2 (`verifica_od.py` + `ddmin` a `parallel=1`) non è riproducibile 3/3 volte.
- **`CLEAN` / `IDEMPOTENT_PASS`:** passa sempre in ogni ordine e ripetizione.
- **`ALWAYS_FAIL` / `SKIPPED`:** fallisce o viene saltato sempre → escluso dal denominatore analizzabile (`analyzable_tests`).

### Modalità NIO (Non-Idempotent-Outcome, Wei et al. ICST '21 / ICSE '22)
Misura se un file o un singolo test **altera/inquina sé stesso** se eseguito **2 volte consecutive** sullo stesso server senza reset intermedio:
- **`NIO_SELF_POLLUTER` (`PASS → FAIL`):** auto-inquinamento (crea risorse con nome fisso senza cleanup).
- **`NIO_SELF_ENABLER` (`FAIL → PASS`):** il 1° giro fallisce ma prepara stato/cache che fa passare il 2°.

Due famiglie implementate:
1. **NIO `<F, F>` file-level (`run_nio_docker.py`, `results/nio/`):** duplica ogni file adiacente `[F1, F1, F2, F2, ...]` sullo stesso `AppServer`. Funziona sia su **Playwright** sia su **Cypress** (unico modo NIO nativo su Cypress, che non ha `--repeat-each=2` né `-g`).
2. **NIO `<t, t>` test-level (solo Playwright, usa `--repeat-each=2` e `-g`):**
   - **`ES` (*Entire-Suite*, `run_nio_test_docker.py`, `results/nio_test/`):** tutta la suite in 1 container con `--repeat-each=2 --workers=1 --retries=0` (screening veloce).
   - **`IF` (*Isolated-File*, `run_nio_isolated_docker.py --mode isolated-file`, `results/nio_isolated_file/`):** 1 container Docker pulito per singolo file con `--repeat-each=2` (elimina interferenze inter-file, mantiene contesto intra-file).
   - **`IM 3×` (*Isolated-Method*, `run_nio_isolated_docker.py --mode isolated-method --reps 3`, `results/nio_isolated_method/`):** 1 container Docker pulito per **singolo test** (`-g "^<titolo>$" --repeat-each=2`), ripetuto 3 volte (gold standard causale).
   - **Diagnosi combinate a 3 visioni (`nio_modes_comparison.csv`):**
     - **`PURE_NIO`:** `PASS → FAIL` 3/3 in `IM` (vero auto-inquinamento anche in container vuoto).
     - **`NIO_ON_BRITTLE`:** `NIO` in `ES`/`IF`, ma `ALWAYS_FAIL` in `IM` (è un `BRITTLE` intra-file che una volta abilitato non ripulisce).
     - **`PURE_BRITTLE`:** `PASS` in `ES`/`IF`, ma `ALWAYS_FAIL` in `IM`.
     - **`MASKED_IN_ES`:** `ALWAYS_FAIL` in `ES`, ma `PASS` o `NIO` in `IF`/`IM` (rotto da un test precedente nella suite).
     - **`IDEMPOTENT_ALL`:** `IDEMPOTENT_PASS` in tutte e 3 le modalità.

---

## 3. Script Autonomi & Fix Già Applicati

- **`02-E2EGit-TestE2E/scripts/interfaccia/run_machine_pipeline.py`** (presente su PC Fisso, VM 1, VM 2):
  - Legge un manifest JSON (`queue_pc.json`, `queue_vm1.json`, `queue_vm2.json`).
  - **Idempotente e resumable:** clona `repo/` se manca, builda Docker se manca, fa **resume parziale** dei tag OD mancanti (`NORMAL_1..3`, `REVERSE`, `RANDOM_1..3`), poi in sequenza `ddmin` → `NIO <F, F>` → `NIO <t, t> ES` → `NIO <t, t> IF + IM 3×` automatico solo se `1 ≤ NIO_CANDIDATE ≤ 25`.
  - Rimuove sempre l'immagine Docker nel `finally:` e fa `docker builder prune` se lo spazio libero scende sotto soglia (`min_free_gb`).
- **Fix già applicati nel codebase:**
  - `run_battery_docker.py`: fallback automatico headless senza `konsole` (non fallisce più sulle VM Azure).
  - `taiga-family_taiga-ui/docker/Dockerfile`: aggiunti `ENV NX_NO_CLOUD=true NX_DAEMON=false` e rimozione `nxCloudAccessToken` da `nx.json` (build & run OK al 100%).
  - `ordine/nio_isolated_runner.py`: `_select_latest_mode_data` aggiornato al merge per test del batch più recente (risolto `graphweaver` → ora 9/9 test su ES/IF/IM con `2 PURE_NIO`, `7 IDEMPOTENT_ALL`; `flipt` invariato a 41 test).
  - Puliti artefatti `workadventure` corrotti da `ERR_CONNECTION_REFUSED` (stack `docker compose` spento).

---

## 4. Stato Live al Momento dell'Handoff (22 dic, 10:41)

- **🖥️ PC Fisso (`queue_pc.json`):** `e2e-porsche-design-system-NORMAL_3` + `REVERSE` in esecuzione (`resume` automatico: `NORMAL_1` e `NORMAL_2` già salvate); seguiranno `RANDOM_1/2/3`, `ddmin`, `ES`, `<F, F>`, poi **`azure_communication-ui-library`**.
- **☁️ Azure VM 1 (`queue_vm1.json`):** `e2e-typebot-nio-self-repeat` (`<F, F>`) in esecuzione (`Up 9 min`, `24 GB` liberi); seguiranno **`dxos_dxos`** e **`carbon-design-system_carbon`** (`<F, F>`).
  - *Già completati stanotte su VM 1 e **già sincronizzati sul PC Fisso**:* `ionic-team_ionic-framework` (OD + `ddmin` + `ES` + `<F, F>`), `taiga-family_taiga-ui` (OD + `ddmin` + `ES` + `<F, F>`), `nocodb_nocodb` (`<F, F>`).
- **☁️ Azure VM 2 (`queue_vm2.json`):** `e2e-ketcher-NORMAL_1`, `NORMAL_2`, `NORMAL_3` in esecuzione (**3 container paralleli**, `169 GB` liberi); seguiranno `REVERSE`, `RANDOM_1/2/3`, `ddmin`, `<F, F>`.
- **💻 Portatile (`100.97.116.65`):** libero (`13 GB` SSD liberi), pronto per il primo lotto di repo leggere della Fase 1.

---

## 5. Stato Numerico del Dataset & Obiettivo **75 Playwright**

### Cypress (praticamente chiuso)
- **OD Fase 1:** `23 / 23` (100%)
- **OD Fase 2 (`ddmin`):** `3 / 3` (100% — confermati: `gladys` 9, `n8n` 5)
- **NIO `<F, F>`:** `23 / 23` (100% — `gladys` 9, `n8n` 1)
- **NIO `<t, t>`:** non supportato nativamente da Cypress (mancano `--repeat-each=2` e `-g`).

### Playwright (attualmente 49 repo con Docker pronto; obiettivo = **75**)
- **Completate/in corso (Fase 0):** con la chiusura delle code attualmente lanciate su Fisso, VM 1 e VM 2, arriviamo a **46 / 49** Playwright complete su `OD` + `NIO <F, F>` + `NIO <t, t> ES` (e `IF + IM 3×` sulle repo con candidati NIO).
- **Repo esistenti con problemi noti (fuori coda autonoma):**
  - `workadventure_workadventure`: richiede stack esterno `docker compose` (mancano `ddmin`, `IF`, `<F, F>`).
  - `shieldbattery_shieldbattery`: richiede stack esterno `integration/docker-compose.yml` su `localhost:5527`.
  - `freecodecamp_freecodecamp`: richiede rete Docker `--network=fcc-nio` + `mongo` + `mailhog`.
  - `getsentry_sentry-javascript`: `test_cmd: "yarn test:all --project=chromium"` restituisce `file=0` in discovery (da sostituire con `npx playwright test -c playwright.browser.config.ts ...`).
  - `builderio_builder`: OD OK, ma `nio_test` (`129 OTHER`) e `nio` (`order_test_results.csv` vuoto) richiedono fix del `test_cmd`.

---

## 6. Piano Fase 1 — **26 Nuove Repo Playwright** (+ Riserve) da `data/IST2025_Zenodo/E2EGit_e2e.db`

Per ognuna va prima creato e verificato (build + smoke test) `docker/Dockerfile` + `docker/config.json`, poi aggiunta al `queue_<macchina>.json` corrispondente:

- **🖥️ PC Fisso (6 stateful pesanti, `nc=2`):**  
  `novuhq/novu` (`1057257294`), `parabolinc/parabol` (`538c95ce4d`), `nhost/nhost` (`943831fe2e`), `target/goalert` (`f814183981`), `immich-app/immich` (`9b705e4450`), `signoz/signoz` (`43ceb052d8`)
- **💻 Portatile (8 leggere/veloci, `nc=1` + `prune`):**  
  `codyogden/killedbygoogle` (`44bfc8873e`), `jupyterlab/lumino` (`4af2eca531`), `pwa-builder/pwabuilder` (`f624c42f68`), `cmsgov/design-system` (`42fdb9c776`), `bemusic/bemuse` (`68e0d5213b`), `mui/material-ui-docs` (`b7f5def555`), `podkrepi-bg/frontend` (`cd17003402`), `react-cosmos/react-cosmos` (`db623aa483`)
- **☁️ Azure VM 1 (6 medie, `nc=2`):**  
  `sanity-io/sanity` (`5756753c49`), `bigcapitalhq/bigcapital` (`22a016b56e`), `paperless-ngx/paperless-ngx` (`41fc11efff`), `activepieces/activepieces` (`1f552e4468`), `jupyter/nbdime` (`9a02e0d9d6`), `headlamp-k8s/headlamp` (`6e2809c231`)
- **☁️ Azure VM 2 (6 medie/grosse, `nc=2–3`):**  
  `oneuptime/oneuptime` (`1c3e184566`), `kong/insomnia` (`3feef4c85b`), `tagspaces/tagspaces` (`2601a6eb7b`), `mui/mui-x` (`ef40e06213`), `trezor/trezor-suite` (`72a7776e69`), `getstream/stream-chat-react` (`b05169877f`)
- **Riserve (se qualcuna non builda):** `redwoodjs/redwood`, `guardian/dotcom-rendering`, `aurelia/aurelia`, `clerk/javascript`, `quadratichq/quadratic`, `sourcegraph/cody`.

---

## 7. Prossimi Passi Consigliati per la Nuova Chat

1. Lanciare `~/stato_4_macchine.sh` per vedere cosa ha finito della Fase 0 e sincronizzare con `rsync` i risultati completati da **VM 1** (`typebot.io`, `dxos`, `carbon`) e **VM 2** (`epam_ketcher`) sul PC Fisso.
2. Rigenerare i CSV globali (`aggrega_risultati.py` + `ordine.nio_analyzer`) e aggiornare `docs/spiegazione_scelte_e_modalita_di_test.md` e `docs/presentazione_modalita_test_e_risultati.pptx`.
3. Iniziare a preparare i `Dockerfile` + `config.json` del primo lotto della **Fase 1** (partendo dalle 8 leggere del Portatile + le 6 della VM 2, che ha 169 GB liberi e 4 vCPU).
4. **Fasi conclusive tesi (RQ3 & RQ4):** bisezione storica Git sui 3 casi OD confermati (`gladys`, `n8n`, `opensumi_core`) + fix pilota di isolamento su OD e `PURE_NIO`.
