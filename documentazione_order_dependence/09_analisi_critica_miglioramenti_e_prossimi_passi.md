# Analisi Critica, Miglioramenti della Pipeline e Piano Dettagliato per Proseguire

> **Data:** 15 dicembre 2026  
> **Ambito:** stato aggiornato del dataset a **61 repository** (`38` Playwright + `23` Cypress, **7.572 test unici**), diagnosi dei limiti nel rilevamento OD, modifiche applicate e verificate agli script della pipeline, strategie per trovare nuovi OD reali e roadmap operativa dettagliata (Step 0 → Step 5).  
> **Riferimenti:** [01_idea_progetto_dipendenze_ordine_e2e.md](./01_idea_progetto_dipendenze_ordine_e2e.md), [03_piano_operativo_cose_da_fare.md](./03_piano_operativo_cose_da_fare.md), [05_audit_od_tempi_e_falsi_positivi.md](./05_audit_od_tempi_e_falsi_positivi.md), [06_candidate_repo_cypress_playwright_od.md](./06_candidate_repo_cypress_playwright_od.md).

---

## 1. Stato Aggiornato del Dataset (61 Repository — Post-Rianalisi)

Dopo gli aggiornamenti di `analyzer.py` e `aggrega_risultati.py` (separazione `SKIPPED`/`OTHER`, filtro simmetrico `rank=1`, conteggio *Universal OD* e denominatore pulito `analyzable_tests` + `is_multi_file`), la fotografia complessiva del dataset in `02-E2EGit-TestE2E/results/risultati_globali.csv` è la seguente:

| Framework | Repo totali | Repo multi-file | Repo con OD (% multi-file) | Test unici | Test analizzabili | `CLEAN` | `ALWAYS_FAIL` | `SKIPPED` | `OTHER` | `NOD_FLAKY` | **OD grezzi (`V+B`)** | **OD Rate tot / ana** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 38 | 34 | 10 (`29,4%`) | 4.667 | 3.801 | 3.721 | 405 | 455 | 6 | 33 | **47** (`39V + 8B`) | `1,01%` / **`1,24%`** |
| **Cypress** | 23 | 23 | 3 (`13,0%`) | 2.905 | 2.788 | 2.752 | 51 | 66 | 0 | 8 | **28** (`23V + 5B`) | `0,96%` / **`1,00%`** |
| **Totale** | **61** | **57** | **13 (`22,8%`)** | **7.572** | **6.589** | **6.473** | **456** | **521** | **6** | **41** | **75 (`62V + 13B`)** | **`0,99%` / `1,14%`** |

### Efficacia delle strategie (RQ2 — partizione esatta 100%)
- **Totale candidati OD (Fase 1):** `75`
- **Entrambi (`REVERSE + RANDOM`):** `36` (`48,0%`)
- **Solo `REVERSE`:** `7` (`9,3%`)
- **Solo `RANDOM` (persi da `REVERSE`):** `30` (`40,0%`)
- **Solo `ISOLATED` (*Universal OD*):** `2` (`2,7%`) — da verificare in Fase 2 (`3x ISOLATED`)
- *(Totale `REVERSE` = `43` [`57,3%`]; Totale `RANDOM` = `66` [`88,0%`])*

### Stato delle 13 repository con candidati OD (Fase 2 — `verifica_od.py`)

| Framework | Repository | Candidati Fase 1 (`V+B`) | Stato Fase 2 | Esito (`conf` / `FP`) | Immagine Docker |
|---|---|---:|---|---|---|
| Cypress | `gladysassistant_gladys` | 9 (`9V + 0B`) | **VERIFICATA** | `9` confermati / `0` FP | `e2e-gladys` |
| Cypress | `n8n-io_n8n` | 18 (`13V + 5B`) | `PENDING` | *(~6 reali attesi da `32-worker-view.cy.ts`)* | `e2e-n8n` |
| Cypress | `bcakmakoglu_vue-flow` | 1 (`1V + 0B`) | `PENDING` | — | `e2e-vue-flow` |
| Playwright | `opensumi_core` | 1 (`1V + 0B`) | `PENDING` | *(promettente — 1° candidato PW solido)* | `e2e-opensumi` *(già pronta)* |
| Playwright | `fabricjs_fabric.js` | 1 (`0V + 1B`) | `PENDING` | — | `e2e-fabricjs` |
| Playwright | `eclipse-theia_theia` | 3 (`2V + 1B`) | **VERIFICATA** | `0` confermati / `3` FP | `e2e-theia` |
| Playwright | `exogee-technology_graphweaver` | 1 (`1V + 0B`) | **VERIFICATA** | `0` confermati / `1` FP | `e2e-graphweaver` |
| Playwright | `ianstormtaylor_slate` | 1 (`1V + 0B`) | **VERIFICATA** | `0` confermati / `1` FP | `e2e-slate` |
| Playwright | `mui_material-ui` | 3 (`2V + 1B`) | `PENDING` | *(probabili timeout)* | `e2e-material-ui` |
| Playwright | `strapi_strapi` | 3 (`3V + 0B`) | `PENDING` | *(probabili timeout/race)* | `e2e-strapi` |
| Playwright | `workadventure_workadventure` | 3 (`3V + 0B`) | `PENDING` | *(probabili timeout)* | `e2e-workadventure` |
| Playwright | `nocodb_nocodb` | 26 (`23V + 3B`) | `PENDING` | *(log sporcati da contesa RAM/CPU)* | `e2e-nocodb` |
| Playwright | `jupyterlab_jupyterlab` | 5 (`3V + 2B`) | `PENDING` | *(log sporcati da contesa/timeout)* | `e2e-jupyterlab` |

---

## 2. Diagnosi Critica: Perché gli OD Confermati Sono Pochi?

Un tasso reale di OD inter-file intorno allo `0,2%–0,4%` è coerente con la letteratura sui test E2E, ma con solo **2–3 cause radice confermate** (`gladys`, `n8n` + eventuali da `opensumi`/altro) si rischia di avere poco materiale per le Fasi 2, 3 e 4. L'analisi ha individuato **5 cause strutturali**:

1. **Si è analizzato solo il Livello 1 (Inter-file) e mai il Livello 2 (Intra-file)**
   - In Playwright e Cypress l'isolamento *tra file* è quasi garantito di default (nuovo browser context, cookie, `localStorage` e processo a ogni spec).
   - **La maggioranza delle dipendenze d'ordine nei test E2E vive *dentro* lo stesso file**: flussi CRUD sequenziali (*crea → modifica → verifica → elimina*), hook `beforeAll`/`before()` mutati dai test successivi, variabili `let` condivise nel `describe`, `page` riutilizzata, blocchi `test.describe.serial` o `testIsolation: false`.
   - Nel dataset sono già presenti suite ad altissima densità intra-file che a livello inter-file danno `0 OD`: `xterm.js` (`77,2` test/file), `floating-ui` (`38,8` test/file), `mathlive` (`27,8` test/file), `rx-angular` (`21,3` test/file), `angular-slickgrid` (`16,6` test/file), `tryghost_koenig` (`12,5` test/file).

2. **Bias di campionamento del dataset (troppe repo stateless e/o con pochissimi file)**
   - **4 repo completate hanno 1 solo file di test** (`vercel_turbo`, `relative-ci_bundle-stats`, `klembot_twinejs`, `modernweb-dev_web`): con 1 solo file `REVERSE` e `RANDOM` sono identici a `NORMAL`, quindi trovare OD inter-file è matematicamente impossibile (ora marcate `is_multi_file = 0`).
   - **16 repo su 61 (>25%) hanno ≤ 5 file di test**.
   - Oltre metà delle 61 repo sono **librerie UI, componenti frontend o siti docs senza DB né backend persistente** (`floating-ui`, `angular-slickgrid`, `primer/react`, `carbon`, `swagger-ui`, `milkdown`, `react-hook-form`, `ng-bootstrap`, `ngx-bootstrap`, `svgedit`, `shepherd`, `graphiql`, `webpack.js.org`, `rx-angular`, `xyflow`, ecc.). Senza stato persistente condiviso tra spec, l'OD inter-file è quasi impossibile per costruzione.

3. **Isolamento artificiale introdotto dal runner per file (`runner.py`) e audit delle 14 repo senza `app_start_cmd`**
   - `runner.py` avvia un sottoprocesso `npx playwright test <file>` / `cypress run --spec <file>` separato per ogni file.
   - Questo azzera ad ogni file eventuali **fixture `{ scope: 'worker' }`** e globali Node condivisi tra file in un'esecuzione single-process.
   - Inoltre, quando `app_start_cmd` è vuoto in `docker/config.json` (`14` repo completate), se la repo usa il `webServer` interno di Playwright/Cypress, **il server applicativo viene riavviato e azzerato tra un file e l'altro**.
   - **Audit puntuale delle 14 repo completate senza `app_start_cmd`:**
     - **2 usano uno stack `docker compose` esterno già persistente** (`workadventure_workadventure`, `osrd-project_osrd`) → nessun azzeramento tra file.
     - **4 hanno 1 solo file di test** (`vercel_turbo`, `relative-ci_bundle-stats`, `klembot_twinejs`, `modernweb-dev_web`) → ordine inter-file ininfluente.
     - **3 non hanno un backend web** (`bcakmakoglu_vue-flow` e `rx-angular_rx-angular` sono Cypress `--component`; `duckduckgo_duckduckgo-privacy-extension` è un'estensione browser).
     - **5 usano `webServer` interno / avvio per-spec** (`jupyterlite_jupyterlite`, `fabricjs_fabric.js`, `verdaccio_verdaccio`, `master-co_css`, `react-navigation_react-navigation`): in caso di riesecuzione (soprattutto per `verdaccio` e `jupyterlite`), conviene spostare il comando del server in `app_start_cmd` + `app_url` dentro `docker/config.json` così `AppServer` resta persistente e Playwright usa `reuseExistingServer`.

4. **Contesa di CPU/RAM in Fase 1 (`run_battery_docker.py`)**
   - Eseguire `3–10` container pesanti in parallelo su 16 GB RAM ha generato falsi positivi da timeout/race (`nocodb`, `jupyterlab`, `strapi`, `mui`, `workadventure`, e persino `graphweaver`/`theia`), che spariscono a `parallel=1` in `verifica_od.py`.

5. **Punti ciechi negli script originali (ora corretti — vedi Sezione 3)**
   - *Universal Brittle* invisibili (`ISOLATED` eseguito solo sui test già flippati + ramo mancante in `analyzer.py`).
   - `verifica_od.py` testava solo il prefisso più corto scartando subito gli altri prefissi falliti.
   - `13%` di test non analizzabili (`456 ALWAYS_FAIL` + `521 SKIPPED` + `6 OTHER`) che diluivano il denominatore `OD Rate`.

---

## 3. Miglioramenti Già Implementati e Verificati nella Pipeline (15/12/2026)

Tutte le modifiche sotto sono state applicate, compilate, testate (12/12 unit test sui casi limite di `analyzer.py` + verifica 100% degli invarianti aritmetici su tutte e 61 le repo) e usate per rigenerare `order_summary.txt`, `order_matrix.csv` e `risultati_globali*.csv`:

1. **`02-E2EGit-TestE2E/scripts/interfaccia/ordine/analyzer.py`**
   - Aggiunto il rilevamento esplicito di **Universal Brittle** (sempre `PASS` in `NORMAL+REVERSE+RANDOM`, ma sempre `FAIL` in `ISOLATED` → `OD_BRITTLE`) e **Universal Victim** (sempre `FAIL` nelle run non isolate, sempre `PASS` in `ISOLATED` con `rank > 1` → `OD_VICTIM`), tracciati in `universal_od=...`.
   - Aggiunto il **filtro simmetrico `rank1_pass`** (duale di `rank1_fail`): se un test **passa a `rank=1`** senza alcun file precedente ma fallisce in `ISOLATED`, non può essere `OD_BRITTLE` inter-file → classificato `NOD_FLAKY` (`filtrati_rank1 += 1`). Questo ha rimosso subito 2 falsi `OD_BRITTLE` (`nocodb/toolbarOperations.spec.ts` e `workadventure/api_players.spec.ts`).
   - Separata la categoria **`SKIPPED`** (tutti gli esiti `skipped`) da **`OTHER`** (casi misti/incompleti): `521` test spostati correttamente in `SKIPPED`, restano solo `6` `OTHER` reali (tutti in `nocodb`).

2. **`02-E2EGit-TestE2E/scripts/interfaccia/verifica_od.py`**
   - Estrazione di **tutti i prefissi unici** (sia `fail_prefixes` che `pass_prefixes`) ordinati per lunghezza crescente, gestendo automaticamente eventuali riclassificazioni `OD_BRITTLE ↔ OD_VICTIM` dopo Step A1 (es. `28-debug.cy.ts` in `n8n`).
   - **Fallback multi-prefisso** in Step A2: se il prefisso più corto non riproduce il comportamento (es. timeout spurio su `n8n/12-canvas.cy.ts` in `RANDOM_2`), prova automaticamente i prefissi successivi fino a trovare quello riproducibile.
   - **Early-exit** in Step A1, A2 e C: interrompe subito le ripetizioni appena un esito contraddice la stabilità/il target atteso (risparmio fino a 2/3 del tempo Docker sui falsi positivi).
   - Distinzione esplicita del motivo di scarto: `no_matching_prefix_for_effective_class` (es. *Universal Brittle* di Fase 1 che passa `3/3` in `ISOLATED`) separato da `empty_prefix_rank1`.

3. **`02-E2EGit-TestE2E/scripts/interfaccia/run_battery_docker.py`**
   - Aggiunto il flag opzionale `--full-isolated` (retrocompatibile con la CLI precedente): esegue `ISOLATED` (`1x`) su **tutti** i file della suite (per intercettare gli *Universal Brittle*), oltre a `3x` sui candidati.
   - Conferma automatica **`3x` (`ISOLATED_2` e `ISOLATED_3`)** su eventuali nuovi file candidati emersi dal solo giro `1x`, evitando falsi positivi da glitch di boot.

4. **`02-E2EGit-TestE2E/scripts/interfaccia/ordine/aggrega_risultati.py`**
   - Aggiunto il flag `--reanalyze` (riesegue `analyzer.analyze_dir` su tutte le repo prima di aggregare).
   - Aggiunte le colonne `test_files_count`, `is_multi_file`, `analyzable_tests`, `skipped`, `od_rate_analyzable_pct`, `od_detected_only_by_isolated` (in `risultati_globali.csv`) e `caught_by_isolated_only` (in `risultati_globali_od_tests.csv`), garantendo partizione RQ2 esatta al `100,0%`.

---

## 4. Come Trovare Molti Più OD (Senza Costruire Nuovi Dockerfile)

La pipeline inter-file attuale è ormai matura: aumentare semplicemente i `RANDOM` da 3 a 10 **non** porta molti OD in più (lo confermano le 7 repo eseguite con 5 `RANDOM`, senza nuovi OD confermati), così come non serve aggiungere altre repo UI/stateless.

Per far emergere molti più OD reali sfruttando i container già pronti, le leve ad alto rendimento sono **4**:

| Approccio | Cosa rileva (oggi invisibile) | Sforzo tecnico | OD nuovi attesi |
|---|---|---|---:|
| **1. `SELF_REPEAT` / `REPEAT2` (`<F, F>`)** | **Self-Polluters / Non-Idempotency ($F \to F$):** file che creano record/utenti/risorse senza cleanup e falliscono al 2° giro sullo stesso server (impossibile da vedere in `NORMAL`/`REVERSE`/`RANDOM` dove ogni file gira 1 sola volta). | Bassissimo (~15 righe in `runner.py`) | **Medio–Alto** sulle ~20 repo stateful |
| **2. Livello 2A — Intra-file Isolation (`-g` / `--grep`)** | **Intra-file `OD_BRITTLE`:** test dentro uno stesso file che passano nella sequenza del file ma falliscono se eseguiti da soli (flussi *create → edit → delete*, `beforeAll`, `let` condivisi, `describe.serial`). Zero modifiche al codice delle repo. | Basso (1 script dedicato) | **Molto alto** |
| **3. Analisi Statica + Livello 2B — Intra-file Reordering** | **Dipendenze dichiarate vs nascoste:** conteggio di `describe.serial`, `beforeAll`, `testIsolation: false`, file numerati (`0-`, `1-`, ...) su tutte le 61 repo + riordinamento intra-file (`REVERSE`/`RANDOM` dei `test(...)`) per catturare anche **Intra-file `OD_VICTIM`**. | Basso (statico) / Medio (dinamico) | **Molto alto** |
| **4. Concurrency-Dependence (`--workers=4` vs `1`)** | **Dipendenze da concorrenza (CD):** test `CLEAN` in tutti gli ordini sequenziali (perché puliscono in `afterEach`), ma che falliscono in parallelo accedendo contemporaneamente allo stesso DB/stato (già prevista nel modello di [01_idea_progetto_dipendenze_ordine_e2e.md](./01_idea_progetto_dipendenze_ordine_e2e.md)). | Bassissimo (flag workers in `runner.py`) | **Alto** sulle app stateful |

*(Opzionale, priorità minore: **Meccanismo 1B — Playwright single-process** per rilevare anche dipendenze su fixture `{ scope: 'worker' }` e globali Node).*

### Nota sul framing scientifico (valorizzazione dei dati già raccolti)
Anche a parità di dataset inter-file, due scelte di analisi rafforzano enormemente la tesi:
1. **Stratificazione `Stateful (DB/backend)` vs `Stateless (UI/docs)`** (escludendo dal denominatore inter-file le 4 repo mono-file): dimostra *perché* l'OD inter-file è basso sulla media globale ma concentrato sulle app stateful.
2. **Contributo metodologico Fase 1 → Fase 2:** dimostrare su 61 progetti reali che applicare agli E2E il protocollo classico degli unit test (`iDFlakies`/`DTDetector`) genera una quota altissima di falsi positivi da timeout/contesa/race, e che servono isolamento risorse (`parallel=1`), filtro `rank=1`, `ISOLATED ×3` e verifica causale `[Partner, Target]` via `ddmin`.

---

## 5. Piano Operativo Dettagliato — Come Proseguire (Step 0 → Step 5)

### Step 0 — Congelare e sincronizzare le modifiche su Git *(2 minuti)*
Prima di alternare lavoro tra PC Fisso e Laptop:
```bash
git status
git add 02-E2EGit-TestE2E/scripts/interfaccia/ 02-E2EGit-TestE2E/results/ 02-E2EGit-TestE2E/repositories/ documentazione_order_dependence/
git commit -m "Aggiorna pipeline OD (analyzer, verifica_od, run_battery_docker, aggregatore) e documentazione"
git push
```

### Step 1 — Chiudere la Fase 2 Inter-file (`verifica_od.py` / `ddmin`) *(priorità massima)*
Obiettivo: certificare quanti dei **75 candidati Fase 1** sono OD reali con coppia minima `[Partner, Target]` e quanti sono falsi positivi.

1. **Subito (immagine `e2e-opensumi` già buildata in locale):**
   ```bash
   python3 02-E2EGit-TestE2E/scripts/interfaccia/verifica_od.py \
     e2e-opensumi \
     02-E2EGit-TestE2E/repositories/nodejs/playwright/opensumi_core/results
   ```
   *(1 solo candidato `editor/undoRedo.test.ts`: se confermato, diventa il primo OD Playwright confermato).*
2. **Repo `PENDING` prioritarie ad alto rendimento:**
   - **`n8n-io_n8n`** *(18 candidati)*: con il nuovo multi-prefisso + early-exit confermerà tutti e ~6 i veri `OD_VICTIM` causati da `32-worker-view.cy.ts` (inclusi `12-canvas.cy.ts` e `28-debug.cy.ts`) e scarterà velocemente i falsi positivi da timeout.
   - **`fabricjs_fabric.js`** *(1 candidato, ~1 min/run)* e **`bcakmakoglu_vue-flow`** *(1 candidato, ~2 min/run)*.
3. **Repo rapide di completamento tabella Fase 2 (opzionale ma consigliato per 11/13 repo verificate):**
   - `mui_material-ui`, `strapi_strapi`, `workadventure_workadventure` (3 candidati ciascuna; con early-exit richiedono pochi minuti).
4. **Gestione `nocodb_nocodb` e `jupyterlab_jupyterlab`:**
   - **Non** eseguire `ddmin` sui vecchi log sporcati dalla contesa del 14/12.
   - O rilanciare `nocodb_nocodb` pulita a `parallel=1` (login check su `user-0@nocodb.com` + `test_timeout_ms: 140000`), oppure documentarle come caso-studio sui falsi positivi da contesa/timeout (vedi [05_audit_od_tempi_e_falsi_positivi.md](./05_audit_od_tempi_e_falsi_positivi.md)).
5. **Chiusura Fase 1 solo su immagini stateful/grandi già pronte (stop a nuove repo stateless):**
   - Eseguire solo **`e2e-openmct`** (64 file, già buildata) e **`e2e-shieldbattery`** (PostgreSQL + Redis, già buildata) a `parallel=1..2`, eventualmente con `--full-isolated` sulle stateful più piccole.
   - Aggiornare sempre i CSV globali al termine:
     ```bash
     python3 02-E2EGit-TestE2E/scripts/interfaccia/ordine/aggrega_risultati.py --reanalyze
     ```

### Step 2 — Espandere gli OD reali con i nuovi approcci *(sulle immagini già pronte)*
1. **Analisi statica sulle 61 repo:** script di scansione per quantificare `describe.serial`, `beforeAll`/`before()`, `testIsolation: false`, variabili condivise e file numerati (`0-`, `1-`, ...) + classificazione esplicita **Stateful vs Stateless**.
2. **Implementare `SELF_REPEAT` (`[f1, f1, f2, f2, ...]`) in `runner.py`** ed eseguirlo sulle **10–15 repo stateful** già nel dataset (`flipt`, `gladys`, `n8n`, `strapi`, `documenso`, `jellyseerr`, `owncast`, `pigallery2`, `graphweaver`, `theia`, `opensumi`, `osrd`, `verdaccio`, `workadventure`, `openmct`). Confermare `3x` a `parallel=1` tutti i self-polluter trovati.
3. **Prototipare ed eseguire il Livello 2A (Intra-file Isolation con `-g`)** su **8–10 repo pilota** (mix stateful + suite dense: `flipt`, `opensumi`, `n8n`, `gladys`, `strapi`, `theia`, `tryghost_koenig`, `openmct`) per raccogliere gli **Intra-file `OD_BRITTLE`**.
4. *(Opzionale, se resta margine di tempo)*: aggiungere **Livello 2B (riordinamento intra-file)** sui file con più test/serializzazioni e/o **Concurrency-Dependence (`--workers=4` vs `1`)** su 4–5 app stateful.

### Step 3 — Fase 3: Bisezione sui commit nella storia Git (RQ3)
*(Direttamente allineato alle indicazioni del Ricevimento 4 in [08_appunti_ricevimenti.md](./08_appunti_ricevimenti.md)).*
1. Selezionare **3–5 coppie confermate reali** (es. `gladys`: `[BluetoothCreateDevice.cy.js, SignUp.cy.js]`; `n8n`: `[32-worker-view.cy.ts, 19-execution.cy.ts]`; + eventuali coppie confermate da `opensumi`, `SELF_REPEAT` o Intra-file).
2. Implementare la **ricerca binaria sui commit** eseguendo nel container **solo i 2 file della coppia** ($\approx \log_2 N$ iterazioni invece di eseguire l'intera suite).
3. Individuare il **Dependency-Introducing Commit ($c^*$)**, ispezionare il `git diff` e classificare l'origine della dipendenza (*stato condiviso nell'app*, *teardown mancante*, *setup mancante*).
4. Collegare i risultati all'analisi statistica delle finestre di commit già calcolata da `calcola_intervalli_playwright.py`.

### Step 4 — Fase 4: Grafo delle Dipendenze, Separazione/Fix e Validazione (RQ4)
1. Costruire il **Grafo delle Dipendenze $G = (V, E)$** per le repo con OD confermati (archi `pollutes`, `enables`, eventuali self-loop $F \to F$ e dipendenze intra-file).
2. Applicare un **fix mirato** su **2–3 repo pilota**:
   - `n8n`: ripristinare `executions.mode = 'regular'` in `after()` di `32-worker-view.cy.ts` o in `POST /rest/e2e/reset` (`e2e.controller.ts`);
   - `gladys`: reset dello stato DB prima di `0-signup/SignUp.cy.js`;
   - + almeno 1 fix su un caso Playwright / Intra-file / Self-Polluter.
3. **Validazione post-fix:** rieseguire la batteria completa sulle repo fixate certificando il passaggio a **`0 OD` (`100% CLEAN`)** e misurando l'eventuale speedup con esecuzione parallela (`--workers=2..4`).

### Step 5 — Consolidamento finale per relazione / tesi (struttura RQ1–RQ4)
- **RQ1 (Prevalenza & Metodologia):** 61+ repo (`57+` multi-file, `~6.600+` test analizzabili), stratificazione **Stateful vs Stateless**, confronto **Playwright vs Cypress**, confronto **Inter-file vs Self-Polluter vs Intra-file**, più analisi dell'abbattimento dei falsi positivi tra Fase 1 e Fase 2 (`ddmin` a `parallel=1`).
- **RQ2 (Efficacia strategie):** confronto quantitativo `REVERSE` vs `RANDOM` vs `ISOLATED` vs `SELF_REPEAT`.
- **RQ3 (Origine temporale):** bisezione binaria sui commit, `git diff` dei *Dependency-Introducing Commit* e distribuzione delle finestre di commit.
- **RQ4 (Separazione e indipendenza):** grafi delle dipendenze, fix applicati sulle repo pilota e validazione post-fix.
