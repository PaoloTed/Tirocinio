# Nota di Audit — Tempi di Esecuzione, Falsi Positivi OD e Selezione Repo per Fase 2

> **Data:** 15 dicembre 2026  
> **Fonti analizzate:** `02-E2EGit-TestE2E/results/risultati_globali*.csv`, `order_test_results.csv` delle 14 repository con `has_od = 1`, `scripts/interfaccia/ordine/{runner,analyzer}.py`, configurazioni Docker e codice sorgente a $t_0$.

---

## 1. Sintesi Numerica (Impatto del Filtraggio sugli OD)

Su **54 repository completate** (`31` Playwright + `23` Cypress, **7.430 test unici**), la Fase 1 rileva **78 candidati OD** (`66 OD_VICTIM + 12 OD_BRITTLE`) su **14 repository**. L'audit dei log d'errore, dei rank di esecuzione e del carico di sistema mostra però che una quota consistente deriva da **timeout, race condition di avvio o contesa di risorse**:

| Scenario di filtraggio | OD rimasti | Breakdown (`V + B`) | Repo con OD | Playwright | Cypress |
|---|---:|---|---:|---:|---:|
| **0. Grezzi Fase 1 (`risultati_globali.csv`)** | **78** | `66V + 12B` | 14 | 51 (11 repo) | 27 (3 repo) |
| **1. Escludendo `nocodb` + `jupyterlab` + `strapi`** (−36) | **42** | `34V + 8B` | 11 | 15 (8 repo) | 27 (3 repo) |
| **2. Escludendo tutte e 6 le repo dominate da timeout/setting** *(+ `workadventure`, `mui`, `jupyterlite`)* (−44) | **34** | `28V + 6B` | 8 | 7 (5 repo) | 27 (3 repo) |
| **3. Stima OD confermabili in Fase 2 (`ddmin`)** *(scartando anche i ~11 falsi positivi interni a `n8n`)* | **~20–23** | ~`19–21V + 1–2B` | 5–8 | ~5–7 | ~15–16 |

> **Nota per la tesi:** un tasso reale intorno allo **0,3%** (~20–23 OD autentici su ~7.430 test) con cause radice dimostrate nel codice è pienamente coerente con la letteratura sui test E2E e molto più difendibile di 78 OD grezzi contenenti timeout a `rank=1`. Il passaggio **78 candidati Fase 1 → ~20–23 OD confermati in Fase 2** costituisce esso stesso un risultato metodologico rilevante (dimostra la necessità di isolamento delle risorse e conferma tramite coppia *Polluter → Victim*).

---

## 2. Perché le Suite Grandi Ci Mettono Così Tanto?

Tempi medi per singola run completa delle 4 suite esaminate (`strapi` ~12,5 min, `n8n` ~31 min, `jupyterlab` ~60 min, `nocodb` ~58 min):

### Cause strutturali comuni
1. **Un sottoprocesso per singolo spec file + `--workers=1`** (`scripts/interfaccia/ordine/runner.py`):
   - Per garantire l'ordine inter-file (`NORMAL`, `REVERSE`, `RANDOM`), il runner invoca Playwright o Cypress **separatamente per ogni file** e in modo strettamente seriale.
   - Oltre ad azzerare il parallelismo interno, questo aggiunge un overhead fisso di avvio browser/runner/bundler per ogni spec:
     - `strapi_strapi` (26 file): **~100–163 s** (~1,7–2,7 min, ~4–6 s/file) di overhead.
     - `n8n-io_n8n` (49 file Cypress): **~565–704 s** (**~9,5–11,7 min**, ~12–14 s/file tra boot Chrome, bundling TS e tempo dei test falliti che nel reporter Cypress riportano `duration_ms = 0`).
     - `jupyterlab_jupyterlab` (54 file): **~454–586 s** (**~7,5–9,8 min**, ~8,5–11 s/file) di overhead.
     - `nocodb_nocodb` (55 file): **~89–190 s** (~1,5–3,2 min) di overhead, più boot di backend NocoDB + frontend Nuxt.
2. **Contesa di CPU/RAM/swap da troppi container paralleli sul PC Fisso (Ryzen 7 5800X, 16 GB RAM):**
   - Dai timestamp in `risultati_globali_runs.csv`, il 14 dicembre tra le `16:19` e le `18:15` sul PC Fisso giravano **fino a 7–10 container full-stack contemporaneamente** (`nocodb` ×3 + `jupyterlab` ×2 + `typebot` ×2 + `tooljet` ×3).
   - Impatto misurato: `nocodb_nocodb` ha impiegato **69–72 min** nelle 3 `NORMAL` sotto picco, **51–54 min** in `REVERSE`/`RANDOM_1-2`, ma solo **34,3 min** in `RANDOM_3` quando ha girato **da solo** (`conc = 1`) — meno della metà del tempo. Analogamente `jupyterlab_jupyterlab` è passato da 55–59 min (`NORMAL`) a **67–69 min** (`REVERSE`/`RANDOM_1`).
3. **Tempo bruciato da `ALWAYS_FAIL` e timeout lunghi:**
   - **`jupyterlab_jupyterlab` (~60 min, 435 test):** **214 test su 435 (49%) sono `ALWAYS_FAIL`**, di cui **203 per `Error: Screenshot comparison failed`** (differenze di font/rendering rispetto alle baseline visive), più 10–14 timeout da `60 s` a run. I soli fallimenti/timeout assorbono **~30–37 min su 60** (i ~210 test che passano impiegano solo ~17–22 min).
   - **`nocodb_nocodb` (~58 min medi, 66 test attivi + 92 skip):** ogni test attivo in `beforeEach` copia `sakila.db`, crea una base via API introspettando tutte le tabelle e aspetta `page.goto(..., { waitUntil: 'networkidle' })` (20–50 s/test anche in isolamento). Nelle 3 `NORMAL`, **13–15 test a run saturano il timeout da `100 s`**, bruciando **~28–33 min** in soli fallimenti/timeout.
   - **`n8n-io_n8n` (~31 min, 355 test):** ~20–22 min di esecuzione reale su 310–323 test passati + ~10 min tra 49 avvii Cypress e 21 `ALWAYS_FAIL` (ciascuno attende 10–12 s di retry Cypress).
   - **`strapi_strapi` (~12,5 min, 72 test attivi + 28 skip):** ~10 min di esecuzione reale, perché `beforeEach` re-importa `with-admin.tar` e i test del Content-Type Builder riavviano il server Strapi (~70–85 s per singolo test).

---

## 3. Cause Metodologiche dei Falsi Positivi OD in Fase 1

In `scripts/interfaccia/ordine/analyzer.py`:
1. **`3× NORMAL` non basta a filtrare i `NOD_FLAKY` rari** quando il runner forza `--retries=0`: un test non-deterministico con tasso di fallimento ~15% ha probabilità $(0{,}85)^3 \approx 61\%$ di passare `3/3` in `NORMAL`, fallire `1/4` in `REVERSE+RANDOM` e passare `1/1` in `ISOLATED`, venendo classificato `OD_VICTIM`.
2. **Asimmetrie di carico tra blocchi di run** (es. `NORMAL` eseguito sotto carico estremo e `REVERSE`/`RANDOM`/`ISOLATED` sotto carico minore) fanno fallire in blocco gli stessi test lenti in `NORMAL` e li fanno passare altrove.
3. **`ISOLATED` eseguito 1 sola volta:** un singolo errore transitorio al boot in `ISOLATED` basta a classificare un test come `OD_BRITTLE` (accaduto sia in `nocodb` su `erd.spec.ts` sia in `n8n` su `28-debug.cy.ts`).
4. **Rimozione della variabile `CI` in `runner.py` (`env.pop("CI", None)`):** quando c'è un server esterno gestito dal runner, togliere `CI` può alterare i timeout nativi definiti nel `playwright.config.ts` della repo (es. in `nocodb` abbassa il timeout da `140 s` a `100 s`).

---

## 4. Audit Forense delle 14 Repository con OD

### A. Le 4 repository grandi/medie analizzate nel dettaglio

#### 1. `n8n-io_n8n` (Cypress — 17 OD: `13V + 4B`) — **DA TENERE (6 OD REALI confermati nel codice)**
- Ha girato l'11/12 con soli 2 container in parallelo (nessuna saturazione di risorse).
- **6 OD REALI con causa radice confermata nel codice sorgente:**
  - `cypress/e2e/32-worker-view.cy.ts` (righe 28 e 33) invoca `cy.enableQueueMode()` → `PATCH /rest/e2e/queue-mode { enabled: true }`, impostando in memoria `config.set('executions.mode', 'queue')` **senza mai ripristinarlo in `after()`**.
  - Nel backend (`packages/cli/src/controllers/e2e.controller.ts`), `POST /rest/e2e/reset` (invocato da `cy.resetDatabase()` in ogni spec) resetta DB, cache, feature flag, workflow attivi e log streaming, **ma dimentica di resettare `executions.mode` a `'regular'`**.
  - In `NORMAL`, `32-worker-view.cy.ts` gira al `rank=36` (dopo i 6 file sotto). Ogni volta che `REVERSE` o `RANDOM` lo esegue *prima*, il backend resta bloccato in `queue` mode senza worker e **tutti e 6 i file falliscono con corrispondenza perfetta 30/30**:
    1. `10-settings-log-streaming.cy.ts` (fail in `REVERSE`, `RANDOM_3`)
    2. `12-canvas.cy.ts` — *preserve connections after rename* (fail su tutti e 3 i run dopo `32`: `REVERSE`, `RANDOM_1`, `RANDOM_3`, più 1 timeout diverso in `RANDOM_2`)
    3. `19-execution.cy.ts` (fail in `REVERSE`, `RANDOM_1`)
    4. `20-workflow-executions.cy.ts` (fail in `REVERSE`, `RANDOM_1`)
    5. `30-editor-after-route-changes.cy.ts` — *Editor and Debug* (fail in `REVERSE`, `RANDOM_1`, `RANDOM_3`)
    6. `28-debug.cy.ts` (fail solo in `REVERSE`, unica run dopo `32`; marcato `OD_BRITTLE` solo perché il suo `ISOLATED` dell'11/12 ha avuto il timeout `loadSettings` da 12 s, lo stesso poi risolto rilanciando `19-execution` e `20-workflow-executions` il 14/12). In realtà è anch'esso un `OD_VICTIM` di `32-worker-view.cy.ts`.
- **Altri ~11 OD di `n8n`:** quasi tutti falliscono 1/7 con **0 polluter/setter consistenti** per timeout Cypress (`10000–10050 ms` su click/re-render/campo disabilitato), esposti da `retries=0` (in CI n8n usa `retries.runMode: 2`).

#### 2. `nocodb_nocodb` (Playwright — 27 OD: `25V + 2B`) — **DA ESCLUDERE così com'è (o rilanciare pulita)**
- Su **75 fallimenti** nei test OD (escluso `ISOLATED`): **70 sono timeout** (`Test timeout of 100000ms exceeded [while running "beforeEach" hook]` e `waitForResponse/locator: Timeout 4000ms`), **3 sono `Failed to reset test data`**, solo **2** sono assertion (`verticalFillHandle`, `cellSelection`, entrambi con 0 polluter/setter consistenti).
- **Bug di setting #1 (race condition al boot):** `docker/config.json` controlla solo `/api/v1/health`, ma `packages/nocodb/src/run/testDocker.ts` crea `user@nocodb.com` e `user-0..3@nocodb.com` *dopo* che `/api/v1/health` risponde `200`:
  - `columnAttachments.spec.ts` fallisce in tutte e 3 le `NORMAL` **al `rank=1`** (impossibile avere un polluter prima!) in ~500 ms con `Failed to reset test data`, poi passa al `rank=1` in `RANDOM_2`, `RANDOM_3` e `ISOLATED`.
  - In `ISOLATED` di `erd.spec.ts`, i primi 2 test falliscono alle `18:59:08–09` con `Failed to reset test data` e **1,5 s dopo** (`18:59:10`) il 3° test passa → falso `OD_BRITTLE`.
- **Bug di setting #2 (`CI` rimosso):** in `playwright.config.ts` il timeout scende da `140 s` a `100 s` con `actionTimeout: 4000 ms`.
- **Contesa estrema durante le 3 `NORMAL`:** le 3 `NORMAL` hanno girato in parallelo sotto picco (7–10 container su 16 GB RAM), rallentando i test Sakila di **2,5×–4×** oltre i 100 s. Anche `toolbarOperations.spec.ts` è andato in timeout al **`rank=1`** in `RANDOM_1`. Escludendo i file 100% skippati (`columnDuration`, `columnFormula`, `columnDateTime`, `authChangePassword`), quasi nessun test ha un singolo polluter coerente.

#### 3. `jupyterlab_jupyterlab` (Playwright — 6 OD: `4V + 2B`) — **DA ESCLUDERE**
- **14 fallimenti su 15** sono timeout espliciti (`60000 ms` o `5000 ms`), il 15° è `Target page, context or browser has been closed` (`metadataform.test.ts`).
- Tutti e 4 gli `OD_VICTIM` sono falliti **1/7** durante il picco del 14/12 (`REVERSE`/`RANDOM_1`, 67–69 min) con **0 polluter consistenti**; `workspace.test.ts` è fallito in `REVERSE` al **`rank=1`** (`Timed out 5000ms`).
- I 2 `OD_BRITTLE` sono entrambi `Test timeout of 60000ms exceeded`: `inline-completer.test.ts` (nel `beforeEach`, con 4 `NOD_FLAKY` nello stesso file e 0 setter) e `cells.test.ts` (`Run code cell with Ctrl + Enter`, test autocontenuto con `createNew()`).

#### 4. `strapi_strapi` (Playwright — 3 OD: `3V + 0B`) — **SCONSIGLIATA (eventualmente solo come controllo falsi positivi)**
- Tutti e 3 i test falliscono **1/7** con **0 polluter consistenti**, nonostante `resetDatabaseAndImportDataFromPath('with-admin.tar')` in ogni `beforeEach`:
  1. `content-manager/uniqueness.spec.ts`: `Test finished within timeout of 30000ms, but tearing down "context" ran out of time` (timeout di teardown).
  2. `content-type-builder/collection-type/edit-collection-type.spec.ts`: `Timed out 20000ms waiting for expect(locator).toBeVisible()`.
  3. `i18n/settings.spec.ts`: `expect(received).toHaveLength(expected)` su `expect(await page.getByRole('row').all()).toHaveLength(3)` (asserzione senza auto-retry → race condition UI).

---

### B. Classificazione delle altre 10 repository con OD

| Gruppo | Framework | Repo | OD Fase 1 | Durata media | Evidenza dai log |
|---|---|---|---:|---:|---|
| **✅ Solida (OD reale)** | Cypress | `gladysassistant_gladys` | 9 (`9V`) | ~5,6 min | `0-signup/SignUp.cy.js` passa solo al `rank=1` (`NORMAL` + `ISOLATED`) e fallisce 4/4 dopo qualsiasi altro file (`expected '/login' to equal '/signup'`). |
| **✅ Solida (stato DB)** | Playwright | `exogee-technology_graphweaver` | 1 (`1V`) | ~0,4 min | `strict mode violation: getByText(...)` in `REVERSE` e `RANDOM_2` (record duplicato nel DB). |
| **✅ Solida (workspace)** | Playwright | `eclipse-theia_theia` | 3 (`2V + 1B`) | ~3,3 min | Vere assertion (`expect().toBe()`) su `theia-text-editor` (`REVERSE`, `RANDOM_1`) e `theia-terminal-view`. |
| **✅ Solida (workspace)** | Playwright | `opensumi_core` | 1 (`1V`) | ~14,8 min | Assertion `expect().toEqual()` su `editor/undoRedo.test.ts` in `REVERSE` e `RANDOM_2` con 5 polluter coerenti. |
| **🟡 Da verificare (rapide, non-timeout)** | Playwright | `fabricjs_fabric.js` | 1 (`1B`) | ~1,0 min | `Screenshot comparison failed` (`REVERSE`, `RANDOM_2`, `RANDOM_3`, `ISOLATED`). |
| **🟡 Da verificare (rapide, non-timeout)** | Playwright | `ianstormtaylor_slate` | 1 (`1V`) | ~1,4 min | `expect().toBe()` 1/7 (`RANDOM_2`), 0 polluter singoli. |
| **🟡 Da verificare (rapide, non-timeout)** | Cypress | `bcakmakoglu_vue-flow` | 1 (`1V`) | ~2,3 min | `expected [] to have a length of 6` 1/7 (`RANDOM_1`), 0 polluter singoli. |
| **❌ Timeout / setting** | Playwright | `mui_material-ui` | 3 (`2V + 1B`) | ~3,1 min | Tutti e 3 sono `Test timeout of 20000ms exceeded`; `material-icons.spec.ts` fallisce a `rank=1` in `RANDOM_1`. |
| **❌ Timeout / setting** | Playwright | `workadventure_workadventure` | 4 (`3V + 1B`) | ~5,1 min | 3/4 sono `page.fill: Timeout 20000ms exceeded` falliti 1/7; 1 `Unable to find the script frame` 1/7. |
| **❌ Timeout / setting** | Playwright | `jupyterlite_jupyterlite` | 1 (`1V`) | ~20,3 min | `Test timeout of 60000ms exceeded` fallito al **`rank=1`** in tutte e 3 le `NORMAL`. |

---

## 5. Checklist Operativa per Fase 2 (`ddmin`) e Riesecuzioni

1. **⚠️ Attenzione al default `test_timeout_ms = 20000` in `runner.py`:** introdotto nel commit `f600cfe8` (14/12 alle 22:08, *dopo* le batterie sopra). Se si rilanciano suite con test leciti > 20 s (`nocodb`, `strapi`, `jupyterlab`, ecc.), **non lasciare il default 20 s** — impostare `test_timeout_ms` esplicito in `docker/config.json` oppure rispettare il timeout nativo della repo quando `test_timeout_ms` non è configurato.
2. **Regole di validazione per Fase 2 / `analyzer.py`:**
   - Segnalare o scartare i test che falliscono a **`rank=1`** (non possono avere un polluter inter-file precedente).
   - Ripetere **`ISOLATED` almeno 3 volte** per evitare falsi `OD_BRITTLE` da glitch di avvio.
   - Confermare ogni OD eseguendo la coppia isolata **`[Polluter, Victim]`** (es. `[32-worker-view.cy.ts, 19-execution.cy.ts]` su `n8n`).
3. **Se si vuole rilanciare `nocodb_nocodb` in modo pulito:**
   - Eseguire con **`parallel = 1`** (nessun altro container pesante in parallelo sul PC Fisso).
   - Attendere in `app_start_cmd` che `user-0@nocodb.com` risponda al login `/api/v1/auth/user/signin` (non solo `/api/v1/health`).
   - Impostare `test_timeout_ms: 140000` (valore CI nativo di NocoDB).
