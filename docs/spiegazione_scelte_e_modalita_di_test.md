# Spiegazione Approfondita delle Scelte Metodologiche, delle Modalità di Test e dei Risultati

> **Documento di accompagnamento alla presentazione:** [`presentazione_modalita_test_e_risultati.pptx`](presentazione_modalita_test_e_risultati.pptx)  
> **Data di aggiornamento:** 21 dicembre 2026  
> **Ambito:** Tirocinio su *Dipendenze d'Ordine (OD)* e *Non-Idempotenza (NIO)* nei test End-to-End Web (Node.js: Playwright & Cypress) sul dataset **E2EGit** (SQuIDS Lab – UniNA).

---

## Indice

1. [Contesto e Obiettivo dello Studio](#1-contesto-e-obiettivo-dello-studio)
2. [Scelte Metodologiche, Architetturali e Operative](#2-scelte-metodologiche-architetturali-e-operative)
3. [Tassonomia Unificata (OD e NIO)](#3-tassonomia-unificata-od-e-nio)
4. [Le 5 Modalità di Test Effettuate (Funzionamento e Risultati)](#4-le-5-modalità-di-test-effettuate-funzionamento-e-risultati)
   - [4.1 Modalità 1 — OD Inter-file, Fase 1 (Detection)](#41-modalità-1--od-inter-file-fase-1-detection)
   - [4.2 Modalità 2 — Verifica Causale e Delta Debugging (`ddmin`), Fase 2](#42-modalità-2--verifica-causale-e-delta-debugging-ddmin-fase-2)
   - [4.3 Modalità 3 — Analisi Statica e Livello 2A (Intra-file Isolation)](#43-modalità-3--analisi-statica-e-livello-2a-intra-file-isolation)
   - [4.4 Modalità 4 — NIO File-level (`<F, F>`)](#44-modalità-4--nio-file-level-f-f)
   - [4.5 Modalità 5 — NIO Test-level (`<t, t>`) e Confronto a 3 Visioni (`ES` / `IF` / `IM`)](#45-modalità-5--nio-test-level-t-t-e-confronto-a-3-visioni-es--if--im)
5. [Sintesi delle Evidenze Scientifiche e Limiti Tecnici](#5-sintesi-delle-evidenze-scientifiche-e-limiti-tecnici)
6. [Prossimi Passi e Roadmap di Chiusura](#6-prossimi-passi-e-roadmap-di-chiusura)

---

## 1. Contesto e Obiettivo dello Studio

I test End-to-End (E2E) Web verificano il comportamento di un'applicazione completa attraverso un browser reale, interagendo con frontend, backend, database, filesystem e stato in memoria del server. A differenza degli unit test — dove la letteratura sulle dipendenze d'ordine (*Order-Dependent flaky tests*, **OD**) e sulla non-idempotenza (*Non-Idempotent-Outcome*, **NIO**) è consolidata — nei test E2E moderni il fenomeno presenta sfide specifiche:

- **Isolamento a doppio livello:** framework moderni come Playwright e Cypress creano un nuovo *browser context* (o un nuovo processo) tra file di test diversi, ma lasciano condiviso lo stato lato server (database, flag di configurazione in RAM, file sul disco) e spesso condividono stato anche *all'interno* dello stesso file di test (`beforeAll`, variabili `let`, flussi CRUD sequenziali).
- **Rumore e tempi elevati:** una singola esecuzione di una suite full-stack può richiedere dai 10 ai 60 minuti (`jupyterlab`, `nocodb`, `n8n`), e la contesa di CPU/RAM può generare timeout che simulano falsi fallimenti dipendenti dall'ordine.

Lo studio parte dal dataset **E2EGit** (MSR 2025, 472 repository reali con test E2E) con l'obiettivo di:
1. **Rilevare** sistematicamente dipendenze d'ordine inter-file, intra-file e comportamenti non idempotenti.
2. **Verificare causalmente** ogni candidato, separando le vere dipendenze deterministiche dalla flakiness non deterministica (**NOD**).
3. **Analizzare le cause radice** e porre le basi per la bisezione storica dei commit (**RQ3**) e il refactoring verso suite indipendenti (**RQ4**).

---

## 2. Scelte Metodologiche, Architetturali e Operative

Ogni scelta tecnica della pipeline risponde a un problema concreto incontrato sul campo.

### 2.1 Scelta dello stack: solo Node.js (Playwright & Cypress)
- **Perché:** Playwright e Cypress coprono circa l'**85% delle repository Node.js** del dataset E2EGit e dispongono di meccanismi strutturati per esecuzione selettiva, configurazione e reporting.
- **Cosa è stato escluso:** Puppeteer, Selenium (poche repo idonee, eterogeneità dei runner) e gli stack Java/Python. Questo ha permesso di concentrare lo sforzo ingegneristico su un **unico runner universale** (`scripts/interfaccia/ordine/runner.py`) e un **reporter JSON dedicato per Cypress** (`cypress_json_reporter.js`), garantendo formati di output identici e confrontabili tra i due framework.

### 2.2 Architettura Docker riproducibile (`1 Dockerfile al commit t0`)
- **Scelta:** invece di creare immagini separate per ogni versione/esperimento, ogni repository è impacchettata in **un solo Dockerfile al commit base `T0_COMMIT`** con un file `docker/config.json` standardizzato (`app_start_cmd`, `health_url`, comando di test, timeout).
- **Server persistente (`AppServer`):** durante una batteria, il server applicativo viene avviato una volta dentro il container e mantenuto vivo tra un file di test e l'altro. Questo è essenziale: se il server venisse riavviato a ogni file, qualsiasi inquinamento di stato in memoria verrebbe azzerato artificialmente.
- **Aggiramento della "trappola CLI" di Playwright:** passando più file sulla riga di comando (`npx playwright test z.spec.ts a.spec.ts`), Playwright li riordina comunque alfabeticamente (`a` prima di `z`), rendendo inefficaci le strategie `REVERSE` e `RANDOM`. Per questo `runner.py` invoca **un file alla volta nell'ordine esatto richiesto**, mantenendo però vivo lo stesso `AppServer`.

### 2.3 I 4 vincoli sperimentali rigidi
1. **Esecuzione sequenziale (`--workers=1`):** elimina il parallelismo interno dei test per isolare le *dipendenze d'ordine* (`OD`) dalle *dipendenze di concorrenza* (`CD`, accessi simultanei allo stesso DB).
2. **Zero retry (`--retries=0`):** impedisce al framework di ritentare automaticamente un test fallito mascherando sia i fallimenti OD sia i Self-Polluter.
3. **Baseline ripetuta (`NORMAL ×3`):** esegue l'ordine predefinito 3 volte per intercettare subito i test instabili a parità d'ordine (`NOD_FLAKY`) prima di attribuire le variazioni al riordinamento.
4. **Seed deterministici (`101, 102, 103`) e tracciamento del rank:** ogni permutazione casuale è riproducibile tramite `random.Random(seed)` e registra sia `requested_rank` sia `start_time`.

### 2.4 Scelte maturate durante gli esperimenti
- **Stop alle librerie UI stateless (decisione del 15/12):** dopo 61 repository completate, tutte le 31 librerie frontend/UI pure senza database (`floating-ui`, `angular-slickgrid`, `tryghost_koenig`, `swagger-ui`, `xterm.js`, `primer_react`, `carbon`, `milkdown`, ecc.) hanno prodotto **0 OD inter-file** e **0 NIO**. Aggiungere altre repo stateless avrebbe diluito il tempo di calcolo senza valore scientifico; le risorse sono state quindi spostate su **verifica causale `ddmin`**, **Intra-file (Livello 2A)** e **NIO (`ES`/`IF`/`IM`)**.
- **Verifica causale sempre a `parallel=1`:** nei primi batch di Fase 1, lanciare 7–10 container full-stack in parallelo su 16 GB di RAM ha causato contesa di CPU/RAM/swap e timeout spuri (es. `nocodb` passata da 34 a 72 minuti a run). Imporre **`parallel=1`** in `verifica_od.py` e nelle conferme NIO `IM 3×` ha eliminato questo artefatto sperimentale.
- **Miglioramenti di precisione statistica in `analyzer.py` e `verifica_od.py`:**
  - *Filtro simmetrico `rank=1`:* un test che fallisce al 1° posto di una run (`rank=1`) ma passa in `ISOLATED` non può essere un `OD_VICTIM` (nessun file lo ha preceduto!); specularmente, un test che passa a `rank=1` ma fallisce in `ISOLATED` non può essere un `OD_BRITTLE`. Entrambi vengono riclassificati automaticamente come `NOD_FLAKY`.
  - *`ISOLATED ×3`:* un singolo glitch di avvio in `ISOLATED` generava falsi `OD_BRITTLE`; oggi la verifica in isolamento richiede 3/3 esiti coerenti.
  - *Denominatore pulito (`analyzable_tests`):* i test `ALWAYS_FAIL` (456) e `SKIPPED` (521) — circa il 13% del totale — non possono manifestare variazioni d'ordine e vengono esclusi dal denominatore analizzabile (`CLEAN + NOD_FLAKY + OD`).
  - *Fallback multi-prefisso + early-exit in `verifica_od.py`:* se il prefisso più corto osservato in Fase 1 era frutto di un timeout casuale, lo script non scarta subito il candidato ma prova i prefissi unici successivi, interrompendo le ripetizioni al primo esito discordante (*early-exit*, risparmiando fino a 2/3 del tempo sui falsi positivi).
- **Calcolo distribuito su 3 macchine disgiunte:** per gestire decine di ore di esecuzione Docker senza sovrapposizioni né saturazione RAM:
  - **PC Fisso** (Ryzen 7 5800X, 16 GB RAM): repository pesanti/full-stack con DB/Redis/monorepo e verifiche `ddmin`.
  - **VM Azure:** coda *overnight* per le batterie NIO test-level (`ES` + `IM 3×`).
  - **Portatile** (Intel i5, 8 GB RAM): 1 container alla volta (`parallel=1`) con pulizia immagini dopo ogni repo, dedicato a repository leggere e completamenti `IF` (*Isolated-File*).

---

## 3. Tassonomia Unificata (OD e NIO)

La classificazione integra la tassonomia classica degli *Order-Dependent tests* (**Luo et al. FSE '14**, **DTDetector ISSTA '14**, **iDFlakies ICST '19**, **iFixFlakies OOPSLA '19**) con quella dei test *Non-Idempotenti* (**Wei et al. ICST '21 / ICSE '22**):

| Classe | Definizione operativa | Relazione causale | Fix tipico |
|---|---|---|---|
| **`CLEAN` / `IDEMPOTENT_PASS`** | `PASS` costante in `NORMAL`, `REVERSE`, `RANDOM`, `ISOLATED` e in entrambe le ripetizioni `<t, t>`. | Nessuna dipendenza rilevata. | Nessuno (test sicuro). |
| **`NOD_FLAKY` / `MIXED_FLAKY`** | Cambia esito ripetendo lo **stesso** ordine (`NORMAL ×3`, `ISOLATED ×3`, `IM ×3`) o viola il vincolo `rank=1`. | Instabilità non deterministica (timing, animazioni, rete, contesa). | Attese esplicite, mock, stabilizzazione ambiente. |
| **`OD_VICTIM`** *(Polluter $P$)* | `PASS` in `ISOLATED` (3/3), ma `FAIL` dopo uno o più file $P$ (`<P, V> = FAIL`). | $P$ sporca lo stato condiviso (DB, RAM, configurazione) e rompe $V$. | Teardown / reset dello stato al termine di $P$. |
| **`OD_BRITTLE`** *(State-Setter $S$)* | `FAIL` in `ISOLATED` (3/3), ma `PASS` solo dopo $S$ (`<S, B> = PASS`). Vale sia inter-file sia intra-file (`INTRA_OD_BRITTLE`). | $B$ assume prerequisiti creati da $S$ (es. record CRUD, login). | Setup autonomo in `beforeEach`. |
| **`Cleaner`** ($C$) | File intermedio tale che `<P, V> = FAIL` ma `<P, C, V> = PASS`. | $C$ ripulisce incidentalmente lo stato lasciato da $P$. | Motivo per cui servono run `RANDOM` oltre al solo `REVERSE`. |
| **`NIO_SELF_POLLUTER`** (`PURE_NIO`) | `PASS` al 1° giro e `FAIL` al 2° (`<F, F>` o `<t, t>`, confermato 3/3 in `IM`) sullo stesso server. | Auto-inquinamento $t \to t$ (crea risorse con nome fisso senza eliminarle). | Cleanup idempotente (`afterEach`) o identificativi univoci. |
| **`NIO_SELF_ENABLER`** (`FAIL → PASS`) | `FAIL` al 1° giro e `PASS` al 2° sulla stessa istanza server. | Il 1° giro inizializza stato/cache che abilita il 2° tentativo. | Setup iniziale completo prima delle asserzioni. |
| **`ALWAYS_FAIL` / `SKIPPED`** | Sempre fallito o sempre skippato in tutte le run. | Non analizzabile rispetto all'ordine. | Escluso da `analyzable_tests`. |

---

## 4. Le 5 Modalità di Test Effettuate (Funzionamento e Risultati)

### 4.1 Modalità 1 — OD Inter-file, Fase 1 (Detection)
- **Script:** `run_battery_docker.py` → `ordine/runner.py` → `ordine/analyzer.py` → `ordine/aggrega_risultati.py`.
- **Come funziona:** permuta l'ordine di esecuzione dei **file di test** (`.spec.ts` / `.cy.ts`) mantenendo persistente l'`AppServer`. Per ogni repository esegue:
  - `3× NORMAL` (ordine alfabetico/predefinito, per filtrare `NOD_FLAKY`);
  - `1× REVERSE` (ordine inverso);
  - `3× RANDOM` (seed `101`, `102`, `103`, per rompere eventuali *Cleaner* e scoprire ordini parziali);
  - `3× ISOLATED` sui file emersi come candidati (più supporto `--full-isolated` per scoprire eventuali *Universal Brittle*).
- **Risultati (61 repository completate, 57 multi-file, 500 run Docker, ~48,7 ore totali):**

| Framework | Repo (Multi) | Test (Analizzabili) | Clean | AF | Skip | NOD | OD (`V+B`) | OD Rate (Tot / Ana) | Repo $\ge 1$ OD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 38 (34) | 4.667 (3.801) | 3.721 | 405 | 455 | 33 | 47 (39+8) | 1,01% / 1,24% | 10 / 34 (29,4%) |
| **Cypress** | 23 (23) | 2.905 (2.788) | 2.752 | 51 | 66 | 8 | 28 (23+5) | 0,96% / 1,00% | 3 / 23 (13,0%) |
| **Totale** | **61 (57)** | **7.572 (6.589)** | **6.473** | **456** | **521** | **41** | **75 (62+13)** | **0,99% / 1,14%** | **13 / 57 (22,8%)** |

- **Efficacia delle strategie (RQ2, 75 candidati):**
  - Entrambi `REVERSE + RANDOM`: **36 (48,0%)**
  - Solo `RANDOM`: **30 (40,0%)**
  - Solo `REVERSE`: **7 (9,3%)**
  - Solo `ISOLATED` (*Universal OD*): **2 (2,7%)**
  - *Conclusione RQ2:* il solo `REVERSE` perde il **40% dei candidati**, dimostrando che le permutazioni casuali sono indispensabili negli E2E.

---

### 4.2 Modalità 2 — Verifica Causale e Delta Debugging (`ddmin`), Fase 2
- **Script:** `verifica_od.py` + `ordine/ddmin.py` (algoritmo di Zeller & Hildebrandt, IEEE TSE 2002).
- **Perché è necessaria:** in Fase 1 un test può fallire in `RANDOM` semplicemente per un picco di CPU o un timeout momentaneo, venendo classificato come candidato `OD_VICTIM`. Serve una prova causale deterministica a risorse isolate.
- **Come funziona (sempre a `parallel=1`, 1 container alla volta):**
  1. **Step A1 (`3× ISOLATED`):** esegue il file target da solo fino a 3 volte (con *early-exit*). Se è instabile → `FALSE_POSITIVE_NOD (unstable_in_isolated)`. Altrimenti determina la classe effettiva (`VICTIM` se 3/3 `PASS`, `BRITTLE` se 3/3 `FAIL`).
  2. **Step A2 (Verifica multi-prefisso):** estrae tutti i prefissi unici osservati in Fase 1 in cui il test ha avuto l'esito opposto a `ISOLATED`, li ordina dal più corto al più lungo e cerca un prefisso che riproduca l'esito **3/3 volte** a `parallel=1`. Se nessuno riproduce → `FALSE_POSITIVE_NOD (prefix_not_reproducible)`.
  3. **Step B (`ddmin`):** applica Delta Debugging sul prefisso vincente fino a trovare il sottoinsieme **1-minimale** di file partner (`[Partner..., Target]`).
  4. **Step C (Conferma `3×`):** riesegue 3 volte la coppia/sequenza minima `[Partner..., Target]` per certificare `CONFIRMED_VICTIM` o `CONFIRMED_BRITTLE`.
- **Risultati (13 repository verificate: 12/13 della Fase 1 + `nasa_openmct`; resta solo `workadventure`):**
  - **73 candidati verificati → 15 `CONFIRMED_VICTIM` (20,5%) e 58 `FALSE_POSITIVE_NOD` (79,5%)**.
  - Il tasso reale di OD inter-file scende così dall'1,14% grezzo a circa lo **0,23%** sui test analizzabili, concentrato esclusivamente su **3 applicazioni stateful**:
    1. **`gladysassistant_gladys` (Cypress — 9/9 confermati):** `[BluetoothCreateDevice.cy.js] → 0-signup/SignUp.cy.js`. `SignUp` passa solo con database vuoto (`rank=1`); qualsiasi spec precedente crea un utente nel DB e provoca il redirect automatico `/signup → /login`.
    2. **`n8n-io_n8n` (Cypress — 5/18 confermati, 13 FP):** `[32-worker-view.cy.ts] → 5 spec` (`10-settings-log-streaming`, `12-canvas`, `20-workflow-executions`, `28-debug`, `30-editor-after-route-changes`). Nel codice applicativo, `cy.enableQueueMode()` imposta `executions.mode = 'queue'` in memoria senza mai ripristinarlo in `after()`, e l'endpoint `POST /rest/e2e/reset` dimentica di riportarlo a `'regular'`. Nota metodologica: `12-canvas.cy.ts` è stato salvato proprio dal **fallback multi-prefisso** (il 1° prefisso più corto era un timeout casuale; il 2° ha riprodotto 3/3 ed isolato `32-worker-view.cy.ts`).
    3. **`opensumi_core` (Playwright — 1/1 confermato, primo Playwright!):** `[keymaps.test.ts] → editor/undoRedo.test.ts`. Il test sui keymap altera le scorciatoie da tastiera del workspace IDE senza ripristinarle, rompendo i test di undo/redo successivi.
    4. **Le altre 10 repo verificate (`nocodb` 26, `jupyterlab` 5, `theia` 3, `mui` 3, `strapi` 3, `vue-flow`/`graphweaver`/`fabricjs`/`slate`/`openmct` 1 ciascuna):** 45/45 candidati smascherati come `FALSE_POSITIVE_NOD` a `parallel=1`.

---

### 4.3 Modalità 3 — Analisi Statica e Livello 2A (Intra-file Isolation)
- **Script:** `ordine/analisi_statica.py` e `intra_isolated.py`.
- **Perché è necessaria:** Playwright e Cypress isolano quasi completamente il browser tra file diversi, ma **non** eliminano le dipendenze tra test scritti *dentro lo stesso file* (es. test 1 crea una risorsa, test 2 la modifica, test 3 la elimina).
- **Come funziona:**
  1. **Analisi Statica (`analisi_statica.py`):** scansiona i sorgenti di test su disco cercando indicatori strutturali di stato condiviso (`let` a livello di `describe`, `beforeAll`/`before()`, `afterAll`/`after()`, `test.describe.serial`, `testIsolation: false`, prefissi numerici `0-`, `1-`, `32-`).
  2. **Livello 2A (`intra_isolated.py`):** per ogni `test(...)` dei file candidati, lancia il singolo test completamente da solo tramite filtro `-g "^<titolo>$"` in un container fresco. Se un test passa nella suite completa ma fallisce se eseguito singolarmente, è un **`INTRA_OD_BRITTLE`**.
- **Risultati Analisi Statica (629 file scansionati su 36 repo disponibili su disco):**
  - **199 file** con variabili `let` condivise tra test;
  - **125 file** con `beforeAll`/`before()` e **100 file** con `afterAll`/`after()`;
  - **89 file** con prefissi numerici espliciti di ordinamento;
  - **6 file** con `test.describe.serial` e **1 configurazione** con `testIsolation: false`;
  - **164 file candidati** selezionati (su 473 multi-test) per il Livello 2A.
- **Risultati pilota Livello 2A (5 repo Playwright, 94 test totali):**
  - **`flipt-io_flipt`:** **27 / 48 `INTRA_OD_BRITTLE` (56,3%)**, 21 `INTRA_CLEAN`.
  - **`pulsejet_memories`:** **1 / 5 `INTRA_OD_BRITTLE` (20,0%)**, 4 `INTRA_CLEAN`.
  - **`strapi_strapi` (25), `duckduckgo` (12), `graphweaver` (4):** **0 `INTRA_OD_BRITTLE`**.
  - **Totale pilota:** **28 / 94 (29,8%)**. Il caso `flipt` è emblematico: risultava **0 OD inter-file**, ma oltre metà dei suoi test fallisce in isolamento perché strutturata in catene CRUD intra-file.

---

### 4.4 Modalità 4 — NIO File-level (`<F, F>`)
- **Script:** `run_nio_docker.py` + `ordine/nio_analyzer.py`.
- **Come funziona:** esegue ogni file di test **2 volte consecutive** (`[F, F]`) sullo stesso server applicativo senza reset intermedio. Non testa la dipendenza tra file diversi ($P \to V$), ma la **non-idempotenza** di un file rispetto a sé stesso ($F \to F$).
- **Perché è rilevante:** in produzione/CI, un test non idempotente rompe meccanismi standard come `--retries > 0`, `--repeat-each` o il rilancio rapido in sviluppo (`--watch`).
- **Risultati (58 repository: 35 Playwright + 23 Cypress, 7.372 test appaiati):**

| Framework | Repo | Test appaiati | `IDEMPOTENT_PASS` | `NIO_SELF_POLLUTER` (repo) | `NIO_SELF_ENABLER` (repo) | `ALWAYS_FAIL` | `OTHER` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 35 | 4.484 | 3.676 | **21** (5 repo) | 5 (4 repo) | 340 | 442 |
| **Cypress** | 23 | 2.888 | 2.766 | **10** (2 repo) | 4 (2 repo) | 44 | 64 |
| **Totale** | **58** | **7.372** | **6.442** | **31** (7 repo) | **9** (6 repo) | **384** | **506** |

- **Le 7 repo con `NIO_SELF_POLLUTER` (`PASS → FAIL`):** `flipt` (12/48, 25,0%), `gladys` (9/110, 8,2%), `graphweaver` (3/9, 33,3%), `jupyterlab` (3/435, 0,7%), `strapi` (2/101, 2,0%), `n8n` (1/343, 0,3%), `nasa_openmct` (1/294, 0,3%).
- **Le 6 repo con `NIO_SELF_ENABLER` (`FAIL → PASS`):** `n8n` (3), `jupyterlab` (2), `documenso` (1), `slate` (1), `jupyterlite` (1), `jellyseerr` (1).
- Anche a livello NIO, tutte le librerie UI stateless risultano **0% NIO**.

---

### 4.5 Modalità 5 — NIO Test-level (`<t, t>`) e Confronto a 3 Visioni (`ES` / `IF` / `IM`)
- **Script:** `run_nio_test_docker.py`, `run_nio_isolated_docker.py`, `ordine/nio_test_runner.py`, `ordine/nio_isolated_runner.py`, `run_overnight_nio.py`.
- **Riferimento teorico:** adattamento a Playwright (`--repeat-each=2`) delle 3 configurazioni di **Wei et al. (ICSE '22)**:
  1. **Entire-Suite (`ES`):** tutta la suite viene eseguita in un unico container con `--repeat-each=2` (ogni test gira 2 volte di fila `<t, t>` all'interno del flusso normale della suite). È veloce (coperta su **44 repository / 7.435 test**), ma può confondere veri NIO con test Brittle o flakiness.
  2. **Isolated-File (`IF`, equivalente E2E di *Isolated-Class*):** un container Docker fresco per ogni singolo file di test, con `--repeat-each=2` sui test del file (**5 repository**). Elimina l'interferenza di altri file mantenendo però il contesto intra-file.
  3. **Isolated-Method (`IM 3×`):** un container Docker fresco per **ogni singolo test** (`-g "^<titolo>$" --repeat-each=2`), ripetuto **3 volte** (**6 repository**). È il gold standard causale per la non-idempotenza: se un test fa `PASS → FAIL` 3/3 volte in un container completamente vuoto, è indiscutibilmente un **`PURE_NIO`**.
- **Risultati `ES` su 44 repository (7.435 test):** 6.108 `IDEMPOTENT_PASS`, **27 `NIO_CANDIDATE`** concentrati in **6 repository** (`flipt` 17, `jupyterlab` 4, `graphweaver` 2, `workadventure` 2, `documenso` 1, `strapi` 1), 3 `FAIL_THEN_PASS`, 565 `ALWAYS_FAIL`, 732 `OTHER`.
- **Confronto diagnostico incrociato (`nio_modes_comparison.csv` sulle 6 repo con candidati `ES`):**

| Repository | Candidati `ES` | `PURE_NIO` (`ES=IF=IM`) | `NIO_ON_BRITTLE` (`ES=NIO`, `IM=AF`) | `PURE_BRITTLE` (`ES=PASS`, `IM=AF`) | `MASKED_IN_ES` | Diagnosi |
|---|---:|---:|---:|---:|---:|---|
| **`flipt-io_flipt`** (41 test) | 17 | **8** | **9** | **14** | 0 | 9 candidati `ES` fallivano già al 1° giro in `IM` (erano Brittle intra-file!). |
| **`graphweaver`** (9 test) | 2 | **2** | 0 | 0 | 0 | 100% `PURE_NIO` confermati in tutte e 3 le visioni. |
| **`documenso`** (53 test) | 1 | **1** | 0 | 0 | 0 | 1 `PURE_NIO` confermato 3/3 in `IM`. |
| **`strapi`** (101 test) | 1 | **1** | 0 | 0 | 0 | 1 `PURE_NIO` confermato 3/3 in `IM`. |
| **`workadventure`** (103 test) | 2 | 0 | **2** | 0 | 0 | Entrambi i candidati `ES` sono `NIO_ON_BRITTLE` (`ALWAYS_FAIL` in `IM`). |
| **`jupyterlab`** (435 test) | 4 | 0 | 0 | 0 | **2** | I 4 candidati `ES` erano instabili/flaky in `IM`; 2 casi mascherati in `ES`. |
| **Totale (6 repo)** | **27** | **12 (44,4%)** | **11 (40,7%)** | **14** | **2** | **Meno della metà dei candidati `ES` è un vero `PURE_NIO`.** |

- **Perché questo risultato è centrale per la tesi:** dimostra che valutare la non-idempotenza solo in modalità `ES` produce una miscela spuria di **veri NIO (`PURE_NIO`, 12)**, **test Brittle intra-file (`NIO_ON_BRITTLE`, 11)** e **flaky non deterministici (`jupyterlab`, 4)**. Solo incrociando `ES`, `IF` e `IM 3×` si separa con rigore non-idempotenza da dipendenza d'ordine intra-file.

---

## 5. Sintesi delle Evidenze Scientifiche e Limiti Tecnici

### Principali conclusioni scientifiche
1. **Il profilo architetturale governa il fenomeno (Stateful vs Stateless):** il 100% degli OD inter-file confermati (15 test su 3 repo) e il 100% dei `PURE_NIO` (12 test su 4 repo) si manifestano in applicazioni con stato persistente (database, stato server in RAM, workspace IDE). Le librerie UI pure risultano completamente esenti.
2. **Negli E2E la verifica causale in isolamento è obbligatoria:** i protocolli di rilevamento grezzi sovrastimano drasticamente il fenomeno. La verifica a `parallel=1` + `ddmin` elimina il **79,5% dei candidati OD** (58/73), e la conferma `IM 3×` elimina il **55,6% dei candidati NIO** di `ES` (15/27).
3. **Geografia reale delle dipendenze:** grazie all'isolamento tra file dei framework moderni, gli OD inter-file confermati sono rari (~0,23%), mentre le **dipendenze intra-file** (`flipt`: 27/48 `INTRA_OD_BRITTLE`) e la **non-idempotenza** (`12 PURE_NIO`) rappresentano le fonti dominanti di fragilità nelle suite stateful.

### Limiti tecnici incontrati
- **Tempi di esecuzione elevati:** le suite full-stack più grandi richiedono 30–60 minuti per singola run (`jupyterlab` 60 min, `nocodb` 58 min, `typebot.io` 49 min, `n8n` 31 min), rendendo necessarie esecuzioni notturne e distribuzione su 3 macchine.
- **Specificità dei setup applicativi:** race condition di boot (es. seed utenti di `nocodb` eseguito dopo che `/api/v1/health` risponde `200`) e presenza di `webServer` interno su 5 repository senza `app_start_cmd` (`verdaccio`, `jupyterlite`, `fabricjs`, `master-co_css`, `react-navigation`), che azzera lo stato in memoria tra file diversi.
- **Copertura intra-file ancora parziale:** il Livello 2A è stato validato su 5 repository pilota; il riordinamento intra-file completo (Livello 2B) e la *Concurrency-Dependence* restano estensioni aperte.

---

## 6. Prossimi Passi e Roadmap di Chiusura

1. **Chiusura verifiche residue (Fase 2 & NIO):** completare `verifica_od.py` su `workadventure` (unica repo OD rimasta `PENDING` delle 13 di Fase 1) e rigenerare i CSV globali finali sincronizzati.
2. **Fase 3 — Bisezione storica Git (RQ3):** applicare la ricerca binaria sui commit per le coppie confermate (`gladys`, `n8n`, `opensumi_core`) eseguendo solo i 2 file `[Partner, Target]` fino al *Dependency-Introducing Commit* $c^*$ e analizzarne il `git diff`.
3. **Fase 4 — Grafo delle dipendenze, fix pilota e validazione (RQ4):** costruire il grafo $G=(V, E)$, implementare patch mirate di isolamento (es. reset `executions.mode` in `n8n`, cleanup DB in `gladys`, reset keymap in `opensumi`, cleanup idempotente in `flipt` e `graphweaver`) e verificare il raggiungimento di `0 OD / 0 NIO`.
4. **Estensioni opzionali:** Livello 2B (*Intra-file Reordering* per intercettare anche `INTRA_OD_VICTIM`) e *Concurrency-Dependence* (`--workers=4` vs `--workers=1`) sulle applicazioni stateful.
