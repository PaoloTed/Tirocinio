# Note per la Tesi — Dipendenze d'Ordine (OD) e Non-Idempotenza (NIO) nei Test End-to-End Web

> **Stato di aggiornamento:** *Snapshot al 22 dicembre 2026*  
> **Copertura corrente:** 61 repository OD Fase 1 (`38` Playwright + `23` Cypress), 13 repository verificate in Fase 2 (`ddmin`), 58 repository NIO `<F, F>`, 44 repository Playwright NIO `<t, t> ES` (di cui 6 con confronto completo `ES`/`IF`/`IM 3×`).  
> **Target di completamento:** chiusura Fase 0 (46/49 Playwright già Dockerizzate) e Fase 1 (+26 nuove repo Playwright → **75 repository Playwright**), seguite da RQ3 (bisezione storica Git) e RQ4 (fix pilota e validazione).  
> **Fonti:** [`docs/handoff_stato_test_4_macchine.md`](../docs/handoff_stato_test_4_macchine.md), [`docs/spiegazione_scelte_e_modalita_di_test.md`](../docs/spiegazione_scelte_e_modalita_di_test.md), [`docs/nota_audit_od_tempi_e_falsi_positivi.md`](../docs/nota_audit_od_tempi_e_falsi_positivi.md), [`documentazione_order_dependence/01_idea_progetto_dipendenze_ordine_e2e.md`](../documentazione_order_dependence/01_idea_progetto_dipendenze_ordine_e2e.md) e [`02-E2EGit-TestE2E/results/`](../02-E2EGit-TestE2E/results/).

> [!NOTE]
> Questo documento funge da **ossatura tecnica e scientifica** già riutilizzabile nella stesura dei capitoli della tesi (*Introduzione/Contesto*, *Metodologia*, *Disegno Sperimentale*, *Risultati*, *Minacce alla Validità*). I valori numerici contrassegnati con `[DA AGGIORNARE]` andranno ricalcolati dopo la sincronizzazione finale delle 4 macchine e il completamento della Fase 1.

---

## Indice

1. [Contesto, Motivazione e Domande di Ricerca (RQ1–RQ4)](#1-contesto-motivazione-e-domande-di-ricerca-rq1rq4)
2. [Metodologia e Procedimenti Sperimentali](#2-metodologia-e-procedimenti-sperimentali)
3. [Modello Formale e Tassonomia Unificata (OD e NIO)](#3-modello-formale-e-tassonomia-unificata-od-e-nio)
4. [Strategie di Test e Differenze Operative](#4-strategie-di-test-e-differenze-operative)
5. [Risultati Sperimentali (Snapshot 22 dicembre 2026)](#5-risultati-sperimentali-snapshot-22-dicembre-2026)
6. [Evidenze Principali e Minacce alla Validità](#6-evidenze-principali-e-minacce-alla-validità)
7. [Segnaposto per il Completamento della Tesi](#7-segnaposto-per-il-completamento-della-tesi)

---

## 1. Contesto, Motivazione e Domande di Ricerca (RQ1–RQ4)

### 1.1 Specificità dei test End-to-End Web

I test End-to-End (E2E) Web esercitano un'applicazione reale attraverso un browser automatizzato, interagendo simultaneamente con frontend, backend, database, filesystem e stato in memoria del server. Rispetto agli unit test — dove lo studio delle dipendenze d'ordine (*Order-Dependent flaky tests*, **OD**) e della non-idempotenza (*Non-Idempotent-Outcome*, **NIO**) dispone di un'ampia letteratura consolidata — il dominio E2E moderno introduce due criticità strutturali:

- **Isolamento a doppio livello:** framework moderni come Playwright e Cypress creano tipicamente un nuovo *browser context* (o processo browser) tra file di test differenti, ma **non azzerano lo stato lato server** (database, flag in memoria RAM, file temporanei sul disco, configurazioni del workspace). Inoltre, *all'interno dello stesso file di test*, è frequente la condivisione di stato tramite variabili a livello di modulo/`describe`, hook `beforeAll`/`before()` e catene CRUD sequenziali.
- **Costi temporali e rumore sistemico elevati:** una singola esecuzione di una suite full-stack può richiedere tra i **10 e i 60 minuti** (es. `strapi` ~12,5 min, `n8n` ~31 min, `typebot.io` ~49 min, `nocodb` ~58 min, `jupyterlab` ~60 min). Inoltre, la contesa di CPU, RAM o swap e le race condition di avvio possono produrre timeout che **simulano falsi fallimenti dipendenti dall'ordine**.

### 1.2 Dataset di partenza e letteratura di riferimento

Lo studio empirico utilizza come base il dataset **E2EGit** (MSR 2025, 472 repository reali contenenti test E2E) e adotta/estende metodologie consolidate dalla letteratura sul *flaky testing*:

- **Tassonomia Order-Dependence:** Luo et al. (*FSE '14*), DTDetector (*ISSTA '14*), iDFlakies (*ICST '19*), iFixFlakies (*OOPSLA '19*).
- **Non-Idempotenza (NIO):** Wei et al. (*ICST '21* / *ICSE '22*), adattando all'ambito Playwright/Docker le tre configurazioni *Entire-Suite*, *Isolated-File/Class* e *Isolated-Method*.
- **Isolamento causale della dipendenza:** algoritmo di **Delta Debugging (`ddmin`)** di Zeller & Hildebrandt (*IEEE TSE 2002*).

### 1.3 Domande di Ricerca (RQ)

| ID | Domanda di ricerca | Metriche / Output principali |
|---|---|---|
| **RQ1** | **Prevalenza:** quanta parte dei test e delle suite E2E reali (Playwright e Cypress) presenta dipendenze d'ordine inter-file, dipendenze intra-file e comportamenti non idempotenti (NIO)? | *OD Rate* (su test totali e analizzabili), *Flip Rate*, prevalenza post-`ddmin`, distribuzione `OD_VICTIM` / `OD_BRITTLE` / `NOD_FLAKY` / `PURE_NIO` / `NIO_ON_BRITTLE`. |
| **RQ2** | **Efficacia delle strategie e delle modalità:** quali strategie di ordinamento (`REVERSE`, `RANDOM_k`, `ISOLATED`) e quali modalità di verifica NIO (`<F, F>`, `ES`, `IF`, `IM 3×`) sono necessarie per rilevare e confermare correttamente i fenomeni reali? | Contributo marginale per strategia (es. rilevati solo da `RANDOM` vs `REVERSE`), tasso di falsi positivi eliminati da `ddmin` e da `IM 3×`. |
| **RQ3** | **Origine storica:** in quale momento della storia evolutiva del repository vengono introdotte le dipendenze confermate e quale tipologia di modifica nel codice le genera? | Bisezione binaria Git sul prefisso minimo `[Partner, Target]` fino al *Dependency-Introducing Commit* $c^*$, ispezione qualitativa del `git diff`. |
| **RQ4** | **Isolamento e rimediazione:** come possono essere rappresentate e rimosse le dipendenze confermate tramite refactoring mirato, ripristinando l'indipendenza delle suite? | Grafo delle dipendenze $G=(V, E)$, patch pilota su OD e `PURE_NIO`, verifica post-fix (`0 OD / 0 NIO`). |

---

## 2. Metodologia e Procedimenti Sperimentali

### 2.1 Selezione dello stack tecnologico

Lo studio si concentra sull'ecosistema **Node.js**, limitandosi ai due framework **Playwright** e **Cypress**:

- **Motivazione:** insieme coprono circa l'**85% delle repository Node.js** presenti in E2EGit e offrono interfacce strutturate per filtraggio, esecuzione selettiva e reporting.
- **Esclusioni:** Puppeteer, Selenium (numero ridotto di repository idonee e runner eterogenei) e gli stack Java/Python. Questa focalizzazione ha consentito di sviluppare un **unico runner universale** ([`runner.py`](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/runner.py)) e un **reporter JSON dedicato per Cypress** (`cypress_json_reporter.js`), uniformando i formati di output (`order_runs.csv`, `order_test_results.csv`).

### 2.2 Infrastruttura Docker riproducibile (`1 Dockerfile` a `T0_COMMIT`)

Per garantire riproducibilità e coerenza tra esperimenti sullo stesso repository:

1. **Un solo `Dockerfile` per repository** ancorato al commit di riferimento `T0_COMMIT`, affiancato da un file di configurazione standardizzato `docker/config.json` (`app_start_cmd`, `health_url`, `test_cmd`, timeout).
2. **`AppServer` persistente tra i file di test:** durante una batteria di esecuzione, il server applicativo viene avviato **una sola volta** all'interno del container e mantenuto attivo tra uno spec e l'altro. Se il server venisse riavviato a ogni file, l'inquinamento dello stato in memoria (es. flag globali del backend) verrebbe azzerato artificialmente nascondendo vere dipendenze d'ordine.
3. **Aggiramento della "trappola CLI" di Playwright:** passando più file sulla riga di comando (`npx playwright test z.spec.ts a.spec.ts`), Playwright li interpreta come filtri e li riordina comunque alfabeticamente (`a` prima di `z`), invalidando le strategie `REVERSE` e `RANDOM`. Per imporre l'ordine effettivo richiesto, `runner.py` invoca **un file alla volta nell'esatta sequenza desiderata**, mantenendo però vivo lo stesso `AppServer`. (Limite noto: questo genera un processo Node Playwright nuovo per file, catturando lo stato persistente lato app/server/DB/filesystem ma non eventuali globali Node condivisi tra spec.)

### 2.3 I 4 vincoli sperimentali rigidi

Ogni esecuzione della pipeline rispetta quattro vincoli progettuali volti a separare causalmente dipendenza d'ordine, concorrenza e instabilità non deterministica:

1. **Esecuzione strettamente sequenziale (`--workers=1`):** elimina il parallelismo interno, impedendo di confondere *Order-Dependence* (`OD`) con *Concurrency-Dependence* (`CD`).
2. **Disabilitazione dei retry (`--retries=0`):** evita che il ritentativo automatico mascheri i fallimenti al primo tentativo (sia `OD` sia `NIO_SELF_POLLUTER`).
3. **Baseline ripetuta (`NORMAL ×3`):** esegue l'ordine predefinito tre volte per identificare subito i test instabili a parità d'ordine (`NOD_FLAKY`) prima di attribuire variazioni al riordinamento.
4. **Riproducibilità e tracciamento dell'ordine:** ogni permutazione casuale impiega seed deterministici (`101, 102, 103` via `random.Random(seed)`) e registra sia `requested_rank` sia `start_time` / `actual_rank` nel report JSON, così da verificare *a posteriori* che la sequenza osservata coincida con quella richiesta.

### 2.4 Raffinamenti metodologici maturati durante gli esperimenti

L'esperienza sul campo ha evidenziato sorgenti concrete di rumore sperimentale, portando a sei miglioramenti chiave nella pipeline:

- **Prioritizzazione delle app *stateful* (decisione del 15 dicembre 2026):** dopo 61 repository completate, tutte le 31 librerie UI/frontend *stateless* prive di backend/database (es. `floating-ui`, `angular-slickgrid`, `tryghost_koenig`, `swagger-ui`, `xterm.js`, `primer_react`, `carbon`, `milkdown`) hanno riportato **0 OD inter-file** e **0 NIO**. Si è quindi deciso di concentrare lo sforzo computazionale successivo sulle verifiche causali (`ddmin`), sul Livello 2A intra-file, sulle modalità NIO (`ES`/`IF`/`IM`) e sull'aggiunta di repository prevalentemente *stateful* verso l'obiettivo di 75 Playwright.
- **Verifica causale sempre isolata (`parallel=1`):** nei primi batch di Fase 1, l'esecuzione simultanea di 7–10 container full-stack su 16 GB di RAM ha indotto contesa di CPU/RAM/swap e timeout spuri (es. `nocodb` passata da 34 min a 72 min per singola run). Imporre `parallel=1` in [`verifica_od.py`](../02-E2EGit-TestE2E/scripts/interfaccia/verifica_od.py) e nelle conferme NIO `IM 3×` ha rimosso questo artefatto.
- **Filtro simmetrico `rank=1` in `analyzer.py`:** un test che fallisce al primo posto di una run (`rank=1`) ma passa in `ISOLATED` non può essere un `OD_VICTIM` (nessun file lo ha preceduto); simmetricamente, un test che passa a `rank=1` ma fallisce in `ISOLATED` non può essere un `OD_BRITTLE`. Entrambi sono riclassificati automaticamente come `NOD_FLAKY`.
- **Isolamento ripetuto (`ISOLATED ×3`):** un singolo glitch transitorio di avvio in `ISOLATED` produceva falsi `OD_BRITTLE`; la conferma in isolamento richiede ora **3/3 esiti coerenti**.
- **Denominatore pulito (`analyzable_tests`):** i test `ALWAYS_FAIL` e `SKIPPED` (~13% del dataset nella Fase 1) non possono manifestare dipendenze d'ordine e vengono esclusi dal denominatore analizzabile: `analyzable_tests = CLEAN + NOD_FLAKY + OD`.
- **Fallback multi-prefisso + *early-exit* in `verifica_od.py`:** se il prefisso più corto osservato in Fase 1 fallisce per un timeout occasionale, la verifica testa i prefissi unici successivi in ordine crescente di lunghezza; inoltre interrompe le 3 ripetizioni al primo esito discordante (*early-exit*), riducendo fino a 2/3 il tempo sprecato sui falsi positivi.

### 2.5 Infrastruttura distribuita e orchestrazione autonoma su 4 macchine

Per sostenere decine di ore di esecuzione Docker evitando saturazione di memoria e sovrapposizioni, le batterie sono state orchestrate da uno script autonomo, idempotente e *resumable* (`scripts/interfaccia/run_machine_pipeline.py`) su quattro macchine distinte:

| Macchina | Caratteristiche hardware / cloud | Ruolo assegnato | Note operative |
|---|---|---|---|
| **PC Fisso** (`paolopc-1`) | Ryzen 7 (16 thread), 16 GB RAM, 50 GB liberi | Suite pesanti/full-stack e verifiche `ddmin` | Servizio `systemd --user` (`e2e-pc-pipeline.service`); `nc=2` |
| **Portatile** (`paolopc`) | 8 thread, 7,5 GB RAM (+7,5 GB swap), 13 GB liberi | Repository leggere/veloci e completamenti `IF` | `num_container=1` con `docker prune` dopo ogni repo |
| **Azure VM 1** (`vm-tirocinio-nio`) | `Standard_E2as_v7` **Spot** (2 vCPU, 16 GB RAM, 128 GB SSD) | Code NIO test-level e completamenti Fase 0/1 | `nohup`; soggetta a possibile eviction Spot |
| **Azure VM 2** (`vm-tirocinio-nio-2`) | `Standard_D4s_v4` **Standard** (4 vCPU, 16 GB RAM + 8 GB swap, 200 GB SSD) | Suite medie/grosse in parallelo controllato | Non-Spot, 169 GB liberi (`nc=2–3`) |

Per ogni repository la pipeline: (1) clona e builda l'immagine Docker se assente, (2) riprende automaticamente i tag OD mancanti (`NORMAL_1..3`, `REVERSE`, `RANDOM_1..3`), (3) esegue `ddmin`, `NIO <F, F>`, `NIO <t, t> ES` e infine `IF + IM 3×` solo se `1 ≤ NIO_CANDIDATE ≤ 25`, rimuovendo sempre l'immagine Docker al termine e attivando `docker builder prune` sotto soglia disco.

---

## 3. Modello Formale e Tassonomia Unificata (OD e NIO)

### 3.1 Formalizzazione

Sia $S = \{t_1, t_2, \dots, t_n\}$ l'insieme dei test (o file di test) di una suite al commit $c$, e sia $\pi = \langle t_{\pi(1)}, \dots, t_{\pi(n)} \rangle$ una permutazione eseguita in modalità sequenziale (`--workers=1`) e senza retry (`--retries=0`). Indichiamo con:

- $\text{out}(t, \pi) \in \{\text{PASS}, \text{FAIL}, \text{SKIP}\}$ l'esito del test $t$ nell'ordine $\pi$;
- $\text{out}(t, \langle t \rangle)$ l'esito del test $t$ eseguito in **isolamento totale**;
- $\text{out}(t, \langle t, t \rangle) = (e_1, e_2)$ la coppia di esiti ottenuti eseguendo $t$ due volte consecutive sulla stessa istanza server senza reset intermedio.

### 3.2 Tassonomia completa delle classi

| Classe | Definizione operativa | Relazione causale / significato | Azione tipica |
|---|---|---|---|
| **`CLEAN` / `IDEMPOTENT_PASS`** | $\text{out}(t, \pi) = \text{PASS}$ in tutti gli ordini, in $\langle t \rangle$ e in entrambe le ripetizioni $\langle t, t \rangle$. | Nessuna dipendenza rilevata. | Nessuna (test sicuro). |
| **`NOD_FLAKY` / `MIXED_FLAKY`** | Esito variabile ripetendo lo **stesso** ordine (`NORMAL ×3`, `ISOLATED ×3`, `IM ×3`) oppure violazione del vincolo `rank=1`. | Instabilità non deterministica (timing, animazioni, rete, contesa CPU). | Attese esplicite, mock, stabilizzazione ambiente. |
| **`FALSE_POSITIVE_NOD`** | Candidato Fase 1 non riproducibile 3/3 volte in Fase 2 (`verifica_od.py` + `ddmin` a `parallel=1`). | Artefatto da rumore/timeout in Fase 1. | Scartato dal conteggio OD confermati. |
| **`OD_VICTIM`** *(Polluter $P$)* | $\text{out}(V, \langle V \rangle) = \text{PASS}$ (3/3), ma esiste un prefisso minimo $P$ tale che $\text{out}(V, \langle P, V \rangle) = \text{FAIL}$ (3/3). | $P$ sporca stato condiviso (DB, RAM server, configurazione, file) senza ripulirlo. | Teardown / reset dello stato al termine di $P$. |
| **`OD_BRITTLE`** *(State-Setter $S$)* | $\text{out}(B, \langle B \rangle) = \text{FAIL}$ (3/3), ma esiste $S$ tale che $\text{out}(B, \langle S, B \rangle) = \text{PASS}$. | $B$ assume prerequisiti (utente, record CRUD, setup) creati da $S$. | Setup autonomo in `beforeEach` / fixture. |
| **`INTRA_OD_BRITTLE`** | Passa nella suite completa ma fallisce se lanciato singolarmente via `-g` in container fresco. | Dipendenza d'ordine *all'interno dello stesso file* (`beforeAll`, `let`, CRUD). | Rimuovere stato condiviso intra-file. |
| **`Cleaner`** ($C$) | File intermedio tale che $\langle P, V \rangle = \text{FAIL}$ ma $\langle P, C, V \rangle = \text{PASS}$. | Ripulisce incidentalmente lo stato sporcato da $P$, mascherando il bug. | Motivo per cui servono permutazioni `RANDOM`. |
| **`NIO_SELF_POLLUTER`** (`PURE_NIO`) | $(e_1, e_2) = (\text{PASS}, \text{FAIL})$, confermato 3/3 in `IM` (container vuoto). | Auto-inquinamento $t \to t$ (crea risorse con nome fisso senza eliminarle). | Cleanup idempotente (`afterEach`) o ID univoci. |
| **`NIO_SELF_ENABLER`** | $(e_1, e_2) = (\text{FAIL}, \text{PASS})$ sullo stesso server. | Il 1° giro inizializza stato/cache che fa passare il 2°. | Setup completo prima delle asserzioni. |
| **`NIO_ON_BRITTLE`** | `NIO` in `ES`/`IF`, ma `ALWAYS_FAIL` in `IM`. | Test fragile intra-file: abilitato da un test precedente, una volta eseguito non ripulisce. | Sia setup autonomo sia cleanup. |
| **`PURE_BRITTLE`** | `PASS` in `ES`/`IF`, ma `ALWAYS_FAIL` in `IM`. | Dipendenza stretta da stato creato da altri test; non auto-inquinante. | Setup autonomo in `beforeEach`. |
| **`MASKED_IN_ES`** | `ALWAYS_FAIL` in `ES`, ma `PASS` o `NIO` in `IF`/`IM`. | Compromesso da un test precedente nella suite che ne maschera il comportamento reale. | Isolare il test inquinante a monte. |
| **`ALWAYS_FAIL` / `SKIPPED`** | Sempre fallito o sempre saltato in tutte le esecuzioni. | Non informativa rispetto all'ordine. | Esclusa da `analyzable_tests`. |

---

## 4. Strategie di Test e Differenze Operative

### 4.1 Tabella comparativa delle 5 modalità di test

| Modalità | Script principali | Granularità | Cosa rileva | Costo / Scalabilità | Limiti principali | Framework |
|---|---|---|---|---|---|---|
| **1. OD Inter-file (Fase 1)** | `run_battery_docker.py`, `ordine/runner.py`, `ordine/analyzer.py` | File (`.spec` / `.cy`) | Candidati `OD_VICTIM`, `OD_BRITTLE`, `NOD_FLAKY` tramite `3× NORMAL`, `REVERSE`, `3× RANDOM`, `3× ISOLATED` | Medio-alto (7+ run complete per repo; 10–60 min/run sulle grandi) | Sovrastima i candidati se c'è contesa risorse o timeout rari | Playwright, Cypress |
| **2. Verifica Causale & `ddmin` (Fase 2)** | `verifica_od.py`, `ordine/ddmin.py` | Coppia/sottoinsieme minimo di file `[Partner..., Target]` | Conferma `CONFIRMED_VICTIM` / `CONFIRMED_BRITTLE` vs `FALSE_POSITIVE_NOD` (3/3 a `parallel=1`) | Basso-medio (solo sui candidati; *early-exit* riduce il costo sui FP) | Richiede `parallel=1` rigoroso e timeout coerenti con la repo | Playwright, Cypress |
| **3. Analisi Statica & Livello 2A (Intra-file)** | `ordine/analisi_statica.py`, `intra_isolated.py` | Singolo `test(...)` dentro un file candidato | Pattern statici di stato condiviso + `INTRA_OD_BRITTLE` via `-g "^<titolo>$"` in container fresco | Basso (statico) / Medio (1 container per singolo test) | Intercetta i `BRITTLE` intra-file, non ancora gli `INTRA_OD_VICTIM` (servirebbe Livello 2B) | Statico: entrambi; 2A: **solo Playwright** |
| **4. NIO File-level (`<F, F>`)** | `run_nio_docker.py`, `ordine/nio_analyzer.py` | File (`[F1, F1, F2, F2, ...]`) | `NIO_SELF_POLLUTER` e `NIO_SELF_ENABLER` sullo stesso `AppServer` | Medio (~2× durata di una singola run) | Può mescolare effetti di altri file e non isola il singolo `test(...)` | **Playwright e Cypress** *(unico NIO nativo in Cypress)* |
| **5. NIO Test-level (`<t, t>`, 3 visioni)** | `run_nio_test_docker.py`, `run_nio_isolated_docker.py`, `ordine/nio_isolated_runner.py` | Singolo test con `--repeat-each=2` in `ES`, `IF`, `IM 3×` | Separa `PURE_NIO`, `NIO_ON_BRITTLE`, `PURE_BRITTLE`, `MASKED_IN_ES` e `NOD_FLAKY` | `ES` veloce; `IF` medio; `IM 3×` alto (riservato ai candidati `1..25`) | Richiede supporto CLI `--repeat-each=2` e filtro `-g` | **Solo Playwright** |

### 4.2 Strategie di ordinamento a confronto (Fase 1)

| Strategia | Definizione | Ripetizioni | Ruolo metodologico |
|---|---|---|---|
| `NORMAL` | Ordine predefinito (tipicamente alfabetico) | `3×` | Baseline di stabilità per filtrare `NOD_FLAKY` e identificare `ALWAYS_FAIL`. |
| `REVERSE` | Ordine inverso $\langle F_n, \dots, F_1 \rangle$ | `1×` | Massimizza l'inversione relativa tra coppie di file in un solo giro. |
| `RANDOM_k` | Shuffle con seed fisso (`101, 102, 103`) | `3×` | Spezza eventuali **Cleaner** $C$ interposti tra $P$ e $V$ che mascherano la dipendenza in `NORMAL` e `REVERSE`. |
| `ISOLATED` | Esecuzione del singolo file target da solo | `3×` | Distingue `OD_VICTIM` (`PASS` da solo) da `OD_BRITTLE` (`FAIL` da solo). |

### 4.3 Differenze strutturali chiave

1. **Playwright vs Cypress:**
   - Entrambi supportano OD inter-file, `ddmin` e NIO file-level `<F, F>`.
   - **Playwright** offre nativamente `--repeat-each=2` e filtraggio per titolo esatto (`-g "^<titolo>$"`), abilitando il **Livello 2A intra-file** e tutte e 3 le modalità **NIO test-level (`ES`/`IF`/`IM`)**. Richiede però l'invocazione per singolo file per aggirare la trappola CLI sull'ordinamento.
   - **Cypress** non dispone nativamente di `--repeat-each=2` né di `-g` equivalente fuori da plugin esterni: la non-idempotenza viene quindi misurata al livello file `<F, F>`. Inoltre, ha richiesto lo sviluppo di `cypress_json_reporter.js` e presenta un overhead per spec sensibilmente maggiore tra avvio browser e bundling TS (es. `n8n`: ~12–14 s/file vs ~4–6 s/file in `strapi`).
2. **OD vs NIO:**
   - **OD** riguarda l'interazione tra **entità distinte** ($P \to V$ o $S \to B$) e viola il principio di indipendenza tra test.
   - **NIO** riguarda l'interazione di **un'entità con sé stessa** ($F \to F$ o $t \to t$) sullo stesso server: in CI e sviluppo compromette `--retries > 0`, `--repeat-each` e le modalità `--watch`.
3. **Inter-file vs Intra-file:**
   - L'isolamento browser tra file dei framework moderni rende gli **OD inter-file confermati relativamente rari**, ma lascia esposto lo stato server persistente (DB/RAM).
   - Lo stato condiviso **intra-file** (`let`, `beforeAll`, catene CRUD) elude invece l'isolamento inter-file e può colpire più di metà dei test di una singola applicazione (caso `flipt`).
4. **Le 3 visioni NIO (`ES` vs `IF` vs `IM 3×`):**
   - **`ES` (*Entire-Suite*):** tutti i test in 1 container con `--repeat-each=2`. Screening rapido ma vulnerabile a interferenze inter-file, dipendenze intra-file e flakiness.
   - **`IF` (*Isolated-File*):** 1 container fresco per file con `--repeat-each=2`. Elimina l'inquinamento da altri file ma conserva il contesto intra-file.
   - **`IM 3×` (*Isolated-Method*):** 1 container fresco per **singolo test** con `--repeat-each=2`, ripetuto 3 volte. Costituisce il *gold standard causale* per certificare `PURE_NIO` rispetto a `NIO_ON_BRITTLE`.
5. **Applicazioni *Stateful* vs Librerie UI *Stateless*:**
   - Le applicazioni full-stack con persistenza (database, stato server in RAM, configurazione workspace IDE) concentrano **il 100%** sia degli OD confermati sia dei `PURE_NIO` osservati; le librerie UI pure senza stato persistente risultano completamente esenti (0 OD, 0 NIO).

---

## 5. Risultati Sperimentali (Snapshot 22 dicembre 2026)

### 5.1 OD Inter-file — Fase 1 (Detection)

Su **61 repository completate** (**57 multi-file**, **500 run Docker**, ~**48,7 ore** di esecuzione complessiva):

| Framework | Repo (Multi) | Test tot. | Analizzabili | `CLEAN` | `ALWAYS_FAIL` | `SKIPPED` | `NOD_FLAKY` | OD (`V + B`) | OD Rate (Tot / Ana) | Repo ≥ 1 OD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 38 (34) | 4.667 | 3.801 | 3.721 | 405 | 455 | 33 | 47 (`39V + 8B`) | 1,01% / 1,24% | 10 / 34 (29,4%) |
| **Cypress** | 23 (23) | 2.905 | 2.788 | 2.752 | 51 | 66 | 8 | 28 (`23V + 5B`) | 0,96% / 1,00% | 3 / 23 (13,0%) |
| **Totale** | **61 (57)** | **7.572** | **6.589** | **6.473** | **456** | **521** | **41** | **75 (`62V + 13B`)** | **0,99% / 1,14%** | **13 / 57 (22,8%)** |

*(Fonte: [`risultati_globali.csv`](../02-E2EGit-TestE2E/results/risultati_globali.csv), 22 dic 2026.)*

#### Efficacia delle strategie di ordinamento (RQ2 — 75 candidati Fase 1)

| Rilevati da | N° candidati | % sul totale |
|---|---:|---:|
| Entrambi (`REVERSE` + `RANDOM`) | 36 | 48,0% |
| Solo `RANDOM` | **30** | **40,0%** |
| Solo `REVERSE` | 7 | 9,3% |
| Solo `ISOLATED` (*Universal OD*) | 2 | 2,7% |
| **Totale** | **75** | **100,0%** |

> **Implicazione RQ2:** affidarsi al solo ordine inverso (`REVERSE`) farebbe perdere il **40,0% dei candidati**, confermando che le permutazioni casuali sono indispensabili nei test E2E (per aggirare eventuali *Cleaner* e scoprire ordini parziali).

---

### 5.2 OD Inter-file — Fase 2 (Verifica Causale e `ddmin` a `parallel=1`)

Delle 13 repository con candidati in Fase 1, **12 sono già state verificate** (più `nasa_openmct`, portando il totale a **13 repository verificate**; resta `PENDING` solo `workadventure_workadventure`, in attesa di stack `docker compose` esterno).

- **Esito complessivo:** su **73 candidati verificati** → **15 `CONFIRMED_VICTIM` (20,5%)** e **58 `FALSE_POSITIVE_NOD` (79,5%)**.[^csv-note]
- **Tasso OD reale stimato:** scende dall'**1,14%** grezzo di Fase 1 a circa lo **0,23%** sui test analizzabili ($15 / 6.589$), concentrato interamente su **3 applicazioni *stateful***.

[^csv-note]: Nel file [`risultati_globali.csv`](../02-E2EGit-TestE2E/results/risultati_globali.csv) aggiornato al 22/12 risultano già contabilizzati `15` confermati e `55` falsi positivi (escludendo `nasa_openmct`, `1` FP, e `2` FP di `jupyterlab` non ancora riaggregati nel CSV globale); la rigenerazione post-Fase 0 allineerà esattamente i contatori.

#### Le 3 repository con OD inter-file confermati e cause radice

| Repository | Framework | Esito `ddmin` | Coppia minima `[Polluter] → Victim` | Causa radice individuata |
|---|---|---|---|---|
| **`gladysassistant_gladys`** | Cypress | **9 / 9** confermati | `[BluetoothCreateDevice.cy.js]` → `0-signup/SignUp.cy.js` | `SignUp` assume DB vuoto (`rank=1`); qualsiasi spec precedente crea un utente e scatena il redirect `/signup → /login`. |
| **`n8n-io_n8n`** | Cypress | **5 / 18** confermati (13 FP) | `[32-worker-view.cy.ts]` → `10-settings-log-streaming`, `12-canvas`, `20-workflow-executions`, `28-debug`, `30-editor-after-route-changes` | `cy.enableQueueMode()` imposta `executions.mode = 'queue'` in memoria senza ripristinarlo in `after()`, e `POST /rest/e2e/reset` dimentica di riportarlo a `'regular'`. |
| **`opensumi_core`** | Playwright | **1 / 1** confermato | `[keymaps.test.ts]` → `editor/undoRedo.test.ts` | Il test modifica le scorciatoie da tastiera del workspace IDE senza cleanup, rompendo il successivo test di undo/redo. |

> **Nota metodologica (fallback multi-prefisso):** il caso `n8n` / `12-canvas.cy.ts` è stato recuperato esclusivamente grazie al *fallback multi-prefisso* di `verifica_od.py`: il prefisso più corto osservato in Fase 1 era frutto di un timeout casuale, mentre il secondo ha riprodotto 3/3 il fallimento consentendo a `ddmin` di isolare `32-worker-view.cy.ts`.

#### Le 10 repository con 45/45 falsi positivi

`nocodb` (26), `jupyterlab` (5), `theia` (3), `mui` (3), `strapi` (3), `vue-flow` (1), `graphweaver` (1), `fabricjs` (1), `slate` (1), `nasa_openmct` (1). All'audit dei log, la quasi totalità dei falsi positivi deriva da timeout o contesa RAM/CPU durante la Fase 1 (in `nocodb`: 70/75 fallimenti erano timeout da 100 s + race condition sul seed utenti dopo `/api/v1/health`; in `jupyterlab`: 14/15 erano timeout da 60 s / 5 s sotto picco di container paralleli).

---

### 5.3 Analisi Statica e Livello 2A (Intra-file Isolation)

#### Analisi statica (629 file scansionati su 36 repository disponibili su disco)

| Pattern di stato condiviso rilevato | File interessati |
|---|---:|
| Variabili `let` condivise a livello di `describe`/modulo | **199** |
| Hook `beforeAll` / `before()` | **125** |
| Hook `afterAll` / `after()` | **100** |
| Prefissi numerici espliciti di ordinamento (`0-`, `1-`, `32-`, ...) | **89** |
| Blocci `test.describe.serial` | **6** |
| Configurazione `testIsolation: false` | **1** |
| **File candidati selezionati per Livello 2A** (su 473 multi-test) | **164** |

#### Pilota Livello 2A (5 repository Playwright, 94 test totali)

| Repository | Test analizzati | `INTRA_OD_BRITTLE` | `INTRA_CLEAN` | % Brittle intra-file |
|---|---:|---:|---:|---:|
| **`flipt-io_flipt`** | 48 | **27** | 21 | **56,3%** |
| **`pulsejet_memories`** | 5 | **1** | 4 | **20,0%** |
| `strapi_strapi` | 25 | 0 | 25 | 0,0% |
| `duckduckgo` | 12 | 0 | 12 | 0,0% |
| `graphweaver` | 4 | 0 | 4 | 0,0% |
| **Totale pilota** | **94** | **28** | **66** | **29,8%** |

> **Caso emblematico (`flipt-io_flipt`):** presentava **0 OD inter-file**, ma oltre la metà dei suoi test (27/48) fallisce se eseguita in isolamento con `-g` a causa di catene CRUD intra-file.

---

### 5.4 NIO File-level (`<F, F>`)

Su **58 repository** (`35` Playwright + `23` Cypress, **7.372 test appaiati**):

| Framework | Repo | Test appaiati | `IDEMPOTENT_PASS` | `NIO_SELF_POLLUTER` (repo) | `NIO_SELF_ENABLER` (repo) | `ALWAYS_FAIL` | `OTHER` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 35 | 4.484 | 3.676 | **21** (5 repo) | 5 (4 repo) | 340 | 442 |
| **Cypress** | 23 | 2.888 | 2.766 | **10** (2 repo) | 4 (2 repo) | 44 | 64 |
| **Totale** | **58** | **7.372** | **6.442** | **31** (7 repo) | **9** (6 repo) | **384** | **506** |

*(Fonte: [`risultati_nio.csv`](../02-E2EGit-TestE2E/results/risultati_nio.csv), 22 dic 2026.)*

- **Repository con `NIO_SELF_POLLUTER` (`PASS → FAIL`):** `flipt` (`12/48`, 25,0%), `gladys` (`9/110`, 8,2%), `graphweaver` (`3/9`, 33,3%), `jupyterlab` (`3/435`, 0,7%), `strapi` (`2/101`, 2,0%), `n8n` (`1/343`, 0,3%), `nasa_openmct` (`1/294`, 0,3%).
- **Repository con `NIO_SELF_ENABLER` (`FAIL → PASS`):** `n8n` (`3`), `jupyterlab` (`2`), `documenso` (`1`), `slate` (`1`), `jupyterlite` (`1`), `jellyseerr` (`1`).
- Tutte le librerie UI *stateless* risultano **0% NIO** anche a livello file.

---

### 5.5 NIO Test-level (`<t, t>`) e Confronto a 3 Visioni (`ES` / `IF` / `IM 3×`)

- **Screening `ES` su 44 repository Playwright (7.435 test):** `6.108` `IDEMPOTENT_PASS`, **27 `NIO_CANDIDATE`** concentrati in **6 repository** (`flipt` 17, `jupyterlab` 4, `graphweaver` 2, `workadventure` 2, `documenso` 1, `strapi` 1), `3` `FAIL_THEN_PASS`, `565` `ALWAYS_FAIL`, `732` `OTHER`.

#### Diagnosi incrociata (`nio_modes_comparison.csv` sulle 6 repository con candidati `ES`)

| Repository (test) | Candidati `ES` | `PURE_NIO` (`ES=IF=IM`) | `NIO_ON_BRITTLE` (`ES=NIO`, `IM=AF`) | `PURE_BRITTLE` (`ES=PASS`, `IM=AF`) | `MASKED_IN_ES` | Diagnosi |
|---|---:|---:|---:|---:|---:|---|
| **`flipt-io_flipt`** (41) | 17 | **8** | **9** | **14** | 0 | 9 candidati `ES` erano `BRITTLE` intra-file (`AF` già al 1° giro in `IM`). |
| **`graphweaver`** (9) | 2 | **2** | 0 | 0 | 0 | 100% `PURE_NIO` confermati in tutte e 3 le visioni. |
| **`documenso`** (53) | 1 | **1** | 0 | 0 | 0 | `PURE_NIO` confermato 3/3 in `IM`. |
| **`strapi`** (101) | 1 | **1** | 0 | 0 | 0 | `PURE_NIO` confermato 3/3 in `IM`. |
| **`workadventure`** (103) | 2 | 0 | **2** | 0 | 0 | Entrambi i candidati `ES` risultano `NIO_ON_BRITTLE`. |
| **`jupyterlab`** (435) | 4 | 0 | 0 | 0 | **2** | I 4 candidati `ES` erano flaky/instabili in `IM`; 2 casi mascherati in `ES`. |
| **Totale (6 repo)** | **27** | **12 (44,4%)** | **11 (40,7%)** | **14** | **2** | **Meno della metà dei candidati `ES` è un vero `PURE_NIO`.** |

> **Risultato metodologico centrale:** lo screening `ES` da solo sovrastima e confonde la natura dei problemi, mescolando **veri auto-inquinatori (`PURE_NIO`, 44,4%)**, **dipendenze intra-file non idempotenti (`NIO_ON_BRITTLE`, 40,7%)** e **flakiness non deterministica (`jupyterlab`, 14,8%)**. Solo incrociando `ES`, `IF` e `IM 3×` si ottiene una diagnosi causalmente valida.

---

## 6. Evidenze Principali e Minacce alla Validità

### 6.1 Sintesi delle evidenze finora emerse

1. **Il profilo architetturale governa il fenomeno:** il 100% degli OD inter-file confermati (`15` test su `3` repo) e il 100% dei `PURE_NIO` (`12` test su `4` repo) si manifestano in applicazioni *stateful*; le librerie UI *stateless* mostrano zero incidenza.
2. **La verifica causale isolata è imprescindibile negli E2E:** il detection grezzo sovrastima drasticamente il fenomeno reale. La Fase 2 (`parallel=1` + `ddmin`) elimina il **79,5% dei candidati OD** (`58/73`), mentre la conferma `IM 3×` elimina il **55,6% dei candidati NIO** di `ES` (`15/27`).
3. **Geografia reale della fragilità:** grazie all'isolamento browser inter-file dei framework moderni, gli OD inter-file confermati sono rari (~**0,23%**), mentre le **dipendenze intra-file** (`flipt`: 27/48) e la **non-idempotenza** (`12 PURE_NIO`) costituiscono le fonti dominanti di fragilità nelle suite *stateful*.

### 6.2 Minacce alla Validità (*Threats to Validity*)

#### Validità interna
- **Rumore da `NOD_FLAKY` e contesa risorse:** esecuzioni parallele su RAM limitata generano timeout spuri. *Mitigazione:* `NORMAL ×3`, `ISOLATED ×3`, filtro `rank=1`, `parallel=1` obbligatorio in Fase 2 e `IM 3×`, ripetizioni 3/3 con *early-exit*.
- **Race condition di boot applicativo:** alcuni `health_url` rispondono `200` prima che il seeding del database sia terminato (es. `nocodb`). *Mitigazione:* audit dei log e attesa esplicita del servizio/endpoint di autenticazione quando necessario.
- **Timeout alterati / default runner:** rimuovere la variabile d'ambiente `CI` o applicare un timeout di default troppo basso (`20 s`) può introdurre fallimenti artificiali su test leciti più lenti. *Mitigazione:* configurazione esplicita di `test_timeout_ms` in `docker/config.json`.
- **Server interno `webServer`:** 5 repository (`verdaccio`, `jupyterlite`, `fabricjs`, `master-co_css`, `react-navigation`) avviano un `webServer` interno senza `app_start_cmd`, azzerando lo stato in memoria tra file diversi.

#### Validità di costrutto
- **Trappola CLI di Playwright:** affidarsi alla lista di file su CLI non modifica realmente l'ordine di esecuzione. *Mitigazione:* invocazione singolo file con `AppServer` persistente e verifica obbligatoria di `actual_rank` / `start_time`.
- **Confusione tra `PURE_NIO` e `NIO_ON_BRITTLE`:** la sola modalità `ES` etichetta erroneamente come auto-inquinatori test che falliscono già al 1° giro in isolamento. *Mitigazione:* triangolazione `ES` / `IF` / `IM 3×`.
- **Bias del denominatore:** includere `ALWAYS_FAIL` e `SKIPPED` diluisce artificialmente i tassi percentuali. *Mitigazione:* calcolo di `od_rate_analyzable_pct` su `analyzable_tests`.

#### Validità esterna
- **Limiti di framework e linguaggio:** risultati riferiti a progetti open-source Node.js (Playwright e Cypress) provenienti da E2EGit; non sono direttamente generalizzabili senza verifica a Selenium, Java o Python.
- **Bilanciamento *stateful* / *stateless*:** i primi batch includevano una forte quota di librerie UI *stateless* (31/61); l'espansione della Fase 1 verso 75 Playwright privilegerà repository *stateful* per aumentare la potenza statistica sui casi di interesse.
- **Estensione intra-file parziale:** il Livello 2A è attualmente un pilota su 5 repository; il riordinamento intra-file completo (Livello 2B) e la *Concurrency-Dependence* (`--workers=4` vs `--workers=1`) restano estensioni aperte.

---

## 7. Segnaposto per il Completamento della Tesi

| Sezione / Attività | Stato attuale (22 dic 2026) | Dato da inserire al completamento |
|---|---|---|
| **Chiusura Fase 0** | 46/49 Playwright in chiusura su PC Fisso, VM 1, VM 2 (+ 5 repo con stack esterni/fix `test_cmd` fuori coda) | `[DA AGGIORNARE]` Sync `rsync` VM 1 (`typebot.io`, `dxos`, `carbon`) e VM 2 (`epam_ketcher`); rigenerazione CSV globali |
| **Fase 1 — Espansione a 75 Playwright** | 26 nuove repo selezionate da `E2EGit_e2e.db` (+ 6 riserve) distribuite su 4 macchine | `[DA AGGIORNARE]` Nuovi totali OD Fase 1, `ddmin`, NIO `<F, F>` e `<t, t>` |
| **Residui Fase 2** | `workadventure_workadventure` `PENDING` (richiede `docker compose`) | `[DA AGGIORNARE]` Esito `verifica_od.py` (o esclusione documentata) |
| **RQ3 — Bisezione storica Git** | Non ancora avviata | `[DA AGGIORNARE]` *Dependency-Introducing Commit* $c^*$ e `git diff` per `gladys`, `n8n`, `opensumi_core` |
| **RQ4 — Grafo dipendenze e patch pilota** | Non ancora avviata | `[DA AGGIORNARE]` Grafo $G=(V,E)$, patch di reset/cleanup su OD e `PURE_NIO`, verifica `0 OD / 0 NIO` |
| **Estensioni opzionali** | Livello 2A pilota (5 repo) | `[OPZIONALE]` Estensione Livello 2A, Livello 2B (*intra-file reordering*), *Concurrency-Dependence* |
