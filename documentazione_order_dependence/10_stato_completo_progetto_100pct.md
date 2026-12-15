# Stato Completo del Progetto al 100% — Tirocinio Order-Dependence nei Test E2E

> **Documento Master di Riferimento (Single Source of Truth)**  
> **Ultimo aggiornamento:** 16 dicembre 2026 (ore 00:15)  
> **Repository / Workspace:** `/home/paolo/Scrivania/Universita/Tirocinio`  
> **Scopo:** fotografare in un unico posto **tutto** ciò che è stato fatto dall'inizio del tirocinio a oggi: storia, scelte strategiche, tassonomie, metodologie, pipeline tecnica, inventario completo di script e repository, risultati Fase 1 e Fase 2 (`ddmin`), registro completo di errori/bug risolti e aperti, conclusioni scientifiche, idee di espansione e checklist operativa esatta per chiudere il progetto.

---

## Indice

1. [Executive Summary — Situazione al 16 Dicembre 2026](#1-executive-summary--situazione-al-16-dicembre-2026)
2. [Origine, Evoluzione Storica e Scelte Strategiche](#2-origine-evoluzione-storica-e-scelte-strategiche)
3. [Tassonomia e Classificazioni (Letteratura + Operative)](#3-tassonomia-e-classificazioni-letteratura--operative)
4. [Metodologia Sperimentale Completa (Fasi 1–4 & RQ1–RQ4)](#4-metodologia-sperimentale-completa-fasi-14--rq1rq4)
5. [Architettura, Processi e Mappa Completa degli Script](#5-architettura-processi-e-mappa-completa-degli-script)
6. [Inventario Completo del Dataset e Stato Live dell'Ambiente](#6-inventario-completo-del-dataset-e-stato-live-dellambiente)
7. [Risultati Fase 1, Fase 2 (`ddmin`) e Cause Radice Confermate](#7-risultati-fase-1-fase-2-ddmin-e-cause-radice-confermate)
8. [Registro Completo degli Errori, Bug, Trappole Tecniche e Limiti](#8-registro-completo-degli-errori-bug-trappole-tecniche-e-limiti)
9. [Conclusioni Scientifiche Raggiunte Finora](#9-conclusioni-scientifiche-raggiunte-finora)
10. [Idee di Estensione e Nuovi Approcci (Senza Nuovi Dockerfile)](#10-idee-di-estensione-e-nuovi-approcci-senza-nuovi-dockerfile)
11. [Stato di Avanzamento Fasi, RQ e Artefatti Documentali](#11-stato-di-avanzamento-fasi-rq-e-artefatti-documentali)
12. [Checklist Operativa Immediata (Cosa Fare Adesso)](#12-checklist-operativa-immediata-cosa-fare-adesso)

---

## 1. Executive Summary — Situazione al 16 Dicembre 2026

| Indicatore | Valore attuale verificato | Note |
|---|---:|---|
| **Repository completate (Fase 1)** | **61** (`38` Playwright + `23` Cypress) | **57 multi-file** (`> 1` file di test), `4` mono-file |
| **File di test / Run eseguite** | **1.073** file / **500** run Docker | **48,71 ore** di esecuzione Docker accumulata (`175.361 s`) |
| **Test unici osservati** | **7.572** (`4.667` PW + `2.905` CY) | **6.589 analizzabili** (`CLEAN + NOD_FLAKY + OD`), `456 ALWAYS_FAIL`, `521 SKIPPED`, `6 OTHER` |
| **Candidati OD grezzi (Fase 1)** | **75** (`62 OD_VICTIM + 13 OD_BRITTLE`) | Su **13 repository** (`10` Playwright + `3` Cypress), `0,99%` tot / **`1,14%` analizzabili** |
| **OD confermati (Fase 2 `ddmin` a `parallel=1`)** | **12 `CONFIRMED_VICTIM`** *(+ verifica `n8n` in corso)* | Su **3 repository distinte**: `gladys` (`9`), `n8n` (`2` già salvati, container live su `18` candidati), `opensumi` (`1`, **1° Playwright confermato!**) |
| **Falsi positivi smascherati (Fase 2)** | **5 `FALSE_POSITIVE_NOD`** | `eclipse-theia` (`3`), `graphweaver` (`1`), `slate` (`1`) — tutti non riproducibili a `parallel=1` |
| **Immagini Docker locali pronte (`e2e-*`)** | **10** | Incluse `e2e-n8n` *(in esecuzione)*, `e2e-flipt`, `e2e-openmct`, `e2e-shieldbattery` |

### Sintesi dello stato per fasi
- **Fase 1 (Detection inter-file):** praticamente conclusa (`61` repo; restano opzionali `openmct` e `shieldbattery` già buildate).
- **Fase 2 (`verifica_od.py` / `ddmin`):** **6 repo su 13 avviate/completate** (`gladys`, `theia`, `graphweaver`, `slate`, `opensumi` completate; `n8n` attualmente in esecuzione nel container `e2e-n8n-ddmin-r40_pref1_1`).
- **Fase 3 (Bisezione storica Git — RQ3):** **da iniziare** (ora abbiamo coppie reali solide su cui applicarla: `gladys`, `opensumi`, `n8n`).
- **Fase 4 (Grafo, fix pilota, validazione — RQ4):** **da iniziare** (cause radice già individuate nel codice per `n8n`, `gladys`, `opensumi`).
- **Nuove direzioni (per aumentare gli OD reali):** individuate e formalizzate `SELF_REPEAT` (`NIO`, `<F, F>`), isolamento singolo test `-g` (Livello 2A Intra-file), Analisi Statica + Livello 2B (Intra-file Reordering) e Concurrency-Dependence (`CD`).

---

## 2. Origine, Evoluzione Storica e Scelte Strategiche

### 2.1 Origine e dati di partenza
Il tirocinio parte dai dataset di ricerca del gruppo (SQuIDS Lab / UniNA):
- **`E2EGit` (MSR 2025, `E2EGit_MSR2025_C4.pdf`):** dataset di **472 repository** reali con test End-to-End Web (`data/IST2025_Zenodo/E2EGit_e2e.db`).
- **`IST 2025` (`WebGUITesting_Maintenance_IST2025_J8.pdf`, `data/IST2025_Zenodo/RQ3/`):** studio sul ciclo di vita e manutenzione dei test E2E su finestre storiche di commit non-merge (`Commit Ca -> Commit Cb`).

### 2.2 Evoluzione delle scelte durante i Ricevimenti (1 → 4 → Strada B)
1. **Ricevimento 1–2 (impostazione iniziale):** scelta della **Traccia 2** (*Analisi automatica di test E2E web in repository software*): capire se/quando i vecchi test reggono nel tempo, con eventuale esecuzione riproducibile in Docker.
2. **Censimento Playwright & calcolo finestre (`17/11/2026`):**
   - Estratte **154 repository Node.js** con Playwright (`130` TS, `24` JS), di cui **140 esclusivamente Playwright** e **82 mature** (`TotTest > 10` e `Versioni > 5`).
   - Con [calcola_intervalli_playwright.py](../02-E2EGit-TestE2E/scripts/analisi_rq3/calcola_intervalli_playwright.py) calcolati **482 intervalli disgiunti** con $\ge 70\%$ di test invariati su **137 repository valide**: lunghezza mediana dell'intervallo principale `#1` = **453 commit** (media **921,3**, min `6`, max `20.806`). Questo ha dimostrato la necessità della **ricerca binaria (bisezione)** invece della scansione lineare commit-per-commit.
3. **Ricevimento 4 — Cambio di paradigma tecnico:**
   - Passaggio da *1 Dockerfile per ogni tag di release* (lento e ridondante) a **1 singolo Dockerfile per repository al commit base $t_0$** + **script di interfaccia uniformi** (`start`, `restart`, `reset_t0`, `checkout`, `run_tests`, `get_results`) + bisezione binaria.
4. **Formalizzazione Strada B (`04/12/2026`) — Focus su Order-Dependence (OD):**
   - Anziché limitarsi a verificare se un test passa a $t_0$, il progetto si concentra sistematicamente sulle **dipendenze d'ordine nei test E2E Web** in 4 fasi: **Rilevamento (Fase 1) → Identificazione minima `ddmin` (Fase 2) → Bisezione storica sul commit introduttore (Fase 3) → Raggruppamento, separazione/fix e validazione (Fase 4)**.

### 2.3 Scelte metodologiche e hardware chiave
- **Solo Node.js + Playwright & Cypress:** rappresentano l'85% del dataset Node.js; **esclusi** Puppeteer/Selenium (poche repo idonee, richiederebbero runner/reporter separati) e stack Python/Java.
- **Suddivisione su 2 macchine disgiunte (dal `14/12`):**
  - **PC Fisso** (AMD Ryzen 7 5800X 8C/16T, **16 GB RAM** + 15 GB swap): repo pesanti/full-stack/stateful con DB/Redis/monorepo.
  - **Laptop** (Intel Core i5 11ª gen, **8 GB RAM**): repo leggere single-container / frontend pure, 1 container alla volta, `docker system prune -af` periodico.
- **Stop a nuove repo UI stateless (decisione critica `15/12`):** dopo 61 repo è emerso che tutte le librerie UI pure senza stato persistente danno `0 OD` inter-file; le nuove risorse vanno concentrate su **Fase 2 (`ddmin`)**, **repo stateful**, **Self-Polluter (`SELF_REPEAT`)**, **Livello 2 (Intra-file)**, **Fase 3** e **Fase 4**.

---

## 3. Tassonomia e Classificazioni (Letteratura + Operative)

### 3.1 Tassonomia di riferimento dalla letteratura
Adottata fedelmente da **Luo et al. (FSE 2014)**, **DTDetector (Zhang et al., ISSTA 2014)**, **iDFlakies (Lam et al., ICST 2019)**, **iFixFlakies (Shi et al., OOPSLA 2019)**, **Parry et al. (ACM TOSEM 2021)** e **Zeller & Hildebrandt (IEEE TSE 2002)**, estesa per il dominio E2E:

| Termine | Significato | Comportamento in `<T>` | Partner / Relazione | Fix tipico |
|---|---|---|---|---|
| **OD** *(Order-Dependent)* | Esito (`PASS`/`FAIL`) dipende dall'ordine della suite | Deterministico in isolamento | Dipende da *Polluter* o *State-Setter* | Isolamento stato / refactoring hook |
| **NOD** *(Non-Order-Dependent)* | Cambia esito ripetendo lo **stesso** ordine | Instabile anche a parità d'ordine | Nessuno (timing, rete, animazioni, contesa) | Attese esplicite / mock / risorse |
| **Victim** (`OD_VICTIM`) | Passa da solo, fallisce dopo uno o più test | **`PASS`** | Rotto da **Polluter** $P$ (`<P, V> = FAIL`) | Teardown / reset stato dopo $P$ |
| **Brittle** (`OD_BRITTLE`) | Fallisce da solo, passa solo dopo uno o più test | **`FAIL`** | Abilitato da **State-Setter** $S$ (`<S, B> = PASS`) | Setup autonomo in `beforeEach` |
| **Cleaner** ($C$) | Test intermedio che ripulisce lo stato lasciato da $P$ | — | `<P, C, V> = PASS` pur essendo `<P, V> = FAIL` | Motivo per cui servono run `RANDOM` oltre a `REVERSE` |
| **NIO / Self-Polluter** *(estensione)* | Passa al 1° giro, fallisce al 2° sullo stesso server (`<F, F>`) | **`PASS`** al 1° giro | Auto-inquinamento $F \to F$ (Wei et al., **ICST 2021**) | Cleanup idempotente a fine file/test |
| **Concurrency-Dependent (`CD`)** *(estensione)* | `CLEAN` con `--workers=1`, fallisce con `--workers=N` | `PASS` in sequenziale | Contesa parallela su DB/utente/porta | Isolamento risorse per worker |

### 3.2 Le 8 classi operative di `analyzer.py` (Fase 1)
Implementate in [analyzer.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/analyzer.py) confrontando `NORMAL` (`norm`), `REVERSE+RANDOM` (`non_iso` = `norm + reord`) e `ISOLATED` (`iso`):

1. **`NOD_FLAKY`:** se `NORMAL` ha almeno un `PASS` e un `FAIL`, oppure se `ISOLATED` ha esiti misti `PASS`/`FAIL`, oppure se **scatta il filtro `rank=1`** (test fallito a `rank=1` che passa in `ISOLATED`, o test passato a `rank=1` che fallisce in `ISOLATED`).
2. **`SKIPPED`:** tutti gli esiti osservati in tutte le run sono `skipped`.
3. **`ALWAYS_FAIL`:** tutti gli esiti osservati in tutte le run sono in `{"failed", "timedOut", "interrupted", "unexpected"}`.
4. **`CLEAN`:** tutti gli esiti osservati in tutte le run sono in `{"passed", "expected"}`.
5. **`OD_VICTIM`:**
   - classico: varia in `NORMAL+REVERSE+RANDOM`, è sempre `PASS` in `ISOLATED`, e non ha `rank1_fail`;
   - *Universal Victim*: sempre `FAIL` in `NORMAL+REVERSE+RANDOM`, sempre `PASS` in `ISOLATED`, e non ha `rank1_fail`.
6. **`OD_BRITTLE`:**
   - classico: varia in `NORMAL+REVERSE+RANDOM`, è sempre `FAIL` in `ISOLATED`, e non ha `rank1_pass`;
   - *Universal Brittle*: sempre `PASS` in `NORMAL+REVERSE+RANDOM`, sempre `FAIL` in `ISOLATED`, e non ha `rank1_pass`.
7. **`OD_CANDIDATE`:** varia in `NORMAL+REVERSE+RANDOM` ma non ha ancora alcuna run `ISOLATED`.
8. **`OTHER`:** casi residui (es. mix di `skipped` e `passed`/`failed` tra run diverse, oppure test assenti in alcune run per crash/timeout di file).

### 3.3 Stati di verifica di `verifica_od.py` (Fase 2)
Implementati in [verifica_od.py](../02-E2EGit-TestE2E/scripts/interfaccia/verifica_od.py) a `parallel=1`:
- **`CONFIRMED_VICTIM`:** `3/3 PASS` in `ISOLATED`, `3/3 FAIL` su almeno un prefisso completo, `ddmin` converge a un sottoinsieme 1-minimale `[Partner..., Target]` con **`3/3 FAIL`**.
- **`CONFIRMED_BRITTLE`:** `3/3 FAIL` in `ISOLATED`, `3/3 PASS` su almeno un prefisso completo, `ddmin` converge a un sottoinsieme 1-minimale con **`3/3 PASS`**.
- **`UNCONFIRMED_FLAKY`:** riproduce sul prefisso ma la sequenza minimale di `ddmin` non supera la conferma finale `3/3` in Step C.
- **`FALSE_POSITIVE_NOD`:** scartato prima di `ddmin` o senza prefisso riproducibile, con 4 `reason` distinti:
  - `unstable_in_isolated` (instabile nei 3 `ISOLATED` in Step A1);
  - `no_matching_prefix_for_effective_class` (es. *Universal Brittle* riclassificato `OD_VICTIM` ma senza nessuna run non isolata fallita);
  - `empty_prefix_rank1` (solo prefissi vuoti a `rank=1`);
  - `prefix_not_reproducible` (nessuno dei prefissi unici osservati in Fase 1 riproduce `3/3` l'esito anomalo a `parallel=1`).

---

## 4. Metodologia Sperimentale Completa (Fasi 1–4 & RQ1–RQ4)

### 4.1 I 4 vincoli sperimentali rigidi
1. **Serialità interna (`--workers=1`):** separa dipendenze d'ordine (`OD`) da contesa parallela (`CD`).
2. **Zero retry (`--retries=0`):** impedisce a Playwright/Cypress di mascherare i fallimenti al primo tentativo.
3. **Baseline ripetuta (`NORMAL ×3`):** filtra prima della fase di riordinamento la flakiness non deterministica frequente.
4. **Seed deterministici (`101, 102, 103`) + tracciamento ordine:** usa `random.Random(seed)` e registra `requested_rank` e `start_time`.

### 4.2 Granularità: Livello 1 (attuato) vs Livello 2 (progettato)
- **Livello 1 — Inter-file:** permuta i file di test (`.spec.ts` / `.cy.ts`) mantenendo un server applicativo persistente (`AppServer`), ma lanciando un processo Playwright/Cypress per ogni file (per aggirare il riordinamento alfabetico CLI di Playwright).
- **Livello 2 — Intra-file (progettato, prossimo step):** agisce sui singoli `test(...)` / `it(...)` *dentro* lo stesso file via isolamento mirato `-g` (Livello 2A) e riordinamento tramite shim/AST (Livello 2B).

### 4.3 Protocollo delle 4 Fasi
1. **Fase 1 (Detection):** `3× NORMAL` + `1× REVERSE` + `3× RANDOM(101..103)` + `ISOLATED` (`3×` sui file candidati, oppure `--full-isolated` con `1×` su tutti + `3×` sui nuovi candidati).
2. **Fase 2 (Verifica & Delta Debugging):** `verifica_od.py` esegue **sempre 1 container Docker alla volta (`parallel=1`)**:
   - *Step A1:* fino a `3× ISOLATED` (con *early-exit* se instabile) → determina `effective_class`;
   - *Step A2:* prova tutti i prefissi unici estratti da Fase 1 (dal più corto al più lungo, con *early-exit*) finché uno riproduce `3/3` l'esito target;
   - *Step B:* esegue **`ddmin`** ([ddmin.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/ddmin.py), Zeller & Hildebrandt 2002) sul prefisso vincente per trovare il sottoinsieme 1-minimale di partner;
   - *Step C:* conferma finale `3×` (con *early-exit*) sulla sequenza minima `[minimal_partners..., target_file]`.
3. **Fase 3 (Bisezione storica sui commit — RQ3):** per le coppie confermate `[P, V]` o `[S, B]`, ricerca binaria sui commit tra $t_0$ e il commit target eseguendo **solo i 2 file della coppia** per trovare il *Dependency-Introducing Commit* $c^*$ e ispezionarne il `git diff`.
4. **Fase 4 (Grafo, separazione e validazione — RQ4):** costruzione del grafo $G=(V, E)$, refactoring mirato (teardown in $P$, setup in $B$, reset backend) su 2–3 repo pilota e riesecuzione completa fino a `0 OD` (`100% CLEAN`).

### 4.4 Domande di ricerca e definizioni delle metriche
- **RQ1 (Prevalenza):** oltre a `od_rate_pct = od_total / total_tests`, dal `15/12` è calcolato il denominatore pulito **`analyzable_tests = clean + nod_flaky + od_total`** (`od_rate_analyzable_pct`) e il flag **`is_multi_file = (test_files_count > 1)`**.
- **RQ2 (Efficacia strategie):** ogni test OD appartiene esattamente a una di 4 categorie disgiunte (`100%` esatto): `Entrambi (REV + RND)`, `Solo REVERSE`, `Solo RANDOM`, `Solo ISOLATED` (Universal OD).
- **RQ3 (Origine e finestre di commit):** età della dipendenza e analisi delle finestre di stabilità (`calcola_intervalli_playwright.py`).
- **RQ4 (Separazione e indipendenza):** percentuale di dipendenze eliminabili e impatto su indipendenza/parallelismo.

---

## 5. Architettura, Processi e Mappa Completa degli Script

### 5.1 Flusso end-to-end della pipeline attuale

```
[E2EGit_e2e.db + RQ3]
   ├── classifica_repo_db.py / calcola_intervalli_playwright.py  ──► elenco repo & intervalli commit
   └── clona_repository.sh / trova_intervallo_sha_commit.sh      ──► repo a T0 + Dockerfile + docker/config.json
          │
          ▼  (Fase 1: run_battery_docker.py -> container Docker -> ordine.runner)
   [order_runs.csv + order_test_results.csv]
          │
          ▼  (ordine.analyzer.analyze_dir)
   [order_matrix.csv + order_summary.txt + lista file candidati]
          │
          ├──► (Fase 2: verifica_od.py a parallel=1 -> ordine.ddmin) ──► [dependencies.json]
          │
          ▼  (aggrega_risultati.py [--reanalyze])
   [risultati_globali.csv | risultati_globali_runs.csv | risultati_globali_od_tests.csv]
```

### 5.2 Inventario completo dei 15 file in `02-E2EGit-TestE2E/scripts/`

| Cartella | File | Ruolo esatto |
|---|---|---|
| `analisi_rq3/` | [calcola_intervalli_playwright.py](../02-E2EGit-TestE2E/scripts/analisi_rq3/calcola_intervalli_playwright.py) | Elabora i file `*_only_gui.xlsx/.csv` e calcola gli intervalli disgiunti con $\ge 70\%$ di test invariati. |
| `classificazione/` | [classifica_repo_db.py](../02-E2EGit-TestE2E/scripts/classificazione/classifica_repo_db.py) | Interroga `E2EGit_e2e.db` per classificare/filtrare le repository per linguaggio, framework e dimensione. |
| `git_versioni/` | [clona_repository.sh](../02-E2EGit-TestE2E/scripts/git_versioni/clona_repository.sh) | Clona le repository target dal dataset in locale. |
| `git_versioni/` | [trova_intervallo_sha_commit.sh](../02-E2EGit-TestE2E/scripts/git_versioni/trova_intervallo_sha_commit.sh) | Risolve gli indici di commit non-merge di RQ3 negli SHA Git reali (`t0`..`tend`). |
| `interfaccia/` | [menu.py](../02-E2EGit-TestE2E/scripts/interfaccia/menu.py) | Menu interattivo CLI per operazioni sui container e analisi. |
| `interfaccia/` | [preflight_check.py](../02-E2EGit-TestE2E/scripts/interfaccia/preflight_check.py) | Controlli preliminari su immagini Docker, `config.json` e ambiente prima delle batterie. |
| `interfaccia/` | [run_battery_docker.py](../02-E2EGit-TestE2E/scripts/interfaccia/run_battery_docker.py) | Orchestratore host della batteria Fase 1 (`3× NORMAL`, `REVERSE`, `3× RANDOM`, `ISOLATED ×3` e `--full-isolated` con conferma `3×`). |
| `interfaccia/` | [verifica_od.py](../02-E2EGit-TestE2E/scripts/interfaccia/verifica_od.py) | Orchestratore Fase 2 (`parallel=1`): 3× `ISOLATED`, verifica multi-prefisso con early-exit, `ddmin` e conferma `3×` in `dependencies.json`. |
| `interfaccia/` | [analizza_risultati.py](../02-E2EGit-TestE2E/scripts/interfaccia/analizza_risultati.py) | Helper precedente di ispezione risultati. |
| `interfaccia/ordine/` | [runner.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/runner.py) | Runner universale in-container per Playwright e Cypress (`AppServer`, `reset_cmd`, `NORMAL`/`REVERSE`/`RANDOM`/`ISOLATED`/`CUSTOM`, `--workers=1`, `--retries=0`). |
| `interfaccia/ordine/` | [cypress_json_reporter.js](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/cypress_json_reporter.js) | Reporter Mocha/Cypress custom che emette JSON strutturato compatibile con `runner.py`. |
| `interfaccia/ordine/` | [analyzer.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/analyzer.py) | Classifica i test nelle 8 categorie e genera `order_matrix.csv` e `order_summary.txt`. |
| `interfaccia/ordine/` | [ddmin.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/ddmin.py) | Implementazione canonica di Delta Debugging (`ddmin`, Zeller 2002) con cache e supporto `UNRESOLVED`. |
| `interfaccia/ordine/` | [aggrega_risultati.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/aggrega_risultati.py) | Aggrega tutte le repo completate in `risultati_globali*.csv` (supporta `--reanalyze`, metriche analizzabili e partizione RQ2 100%). |
| `interfaccia/ordine/` | [`__init__.py`](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/__init__.py) | Marker package Python `ordine`. |

---

## 6. Inventario Completo del Dataset e Stato Live dell'Ambiente

### 6.1 Tabella riassuntiva dai CSV globali (61 repository)
Fonte: [risultati_globali.csv](../02-E2EGit-TestE2E/results/risultati_globali.csv) e [risultati_globali_od_tests.csv](../02-E2EGit-TestE2E/results/risultati_globali_od_tests.csv) (rigenerati il `15/12` con `aggrega_risultati.py --reanalyze`).

| Framework | Repo tot | Multi-file | Repo con OD (% multi) | Test tot | Analizzabili | `CLEAN` | `ALWAYS_FAIL` | `SKIPPED` | `OTHER` | `NOD_FLAKY` | **OD (`V+B`)** | **OD % tot / ana** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | 38 | 34 | 10 (`29,4%`) | 4.667 | 3.801 | 3.721 | 405 | 455 | 6 | 33 | **47** (`39+8`) | `1,01%` / `1,24%` |
| **Cypress** | 23 | 23 | 3 (`13,0%`) | 2.905 | 2.788 | 2.752 | 51 | 66 | 0 | 8 | **28** (`23+5`) | `0,96%` / `1,00%` |
| **Totale** | **61** | **57** | **13 (`22,8%`)** | **7.572** | **6.589** | **6.473** | **456** | **521** | **6** | **41** | **75 (`62+13`)** | **`0,99%` / `1,14%`** |

**Partizione RQ2 (75 candidati Fase 1):** `Entrambi (REV+RND)` = **36 (`48,0%`)** | `Solo RANDOM` = **30 (`40,0%`)** | `Solo REVERSE` = **7 (`9,3%`)** | `Solo ISOLATED (Universal)` = **2 (`2,7%`)**.

### 6.2 Suddivisione di tutte le directory nel workspace (`repositories/nodejs/`)
- **61 repository completate:**
  - **13 con candidati OD (Fase 1):**
    - *Cypress (3):* `n8n-io_n8n` (`18`), `gladysassistant_gladys` (`9`), `bcakmakoglu_vue-flow` (`1`).
    - *Playwright (10):* `nocodb_nocodb` (`26`), `jupyterlab_jupyterlab` (`5`), `eclipse-theia_theia` (`3`), `mui_material-ui` (`3`), `strapi_strapi` (`3`), `workadventure_workadventure` (`3`), `exogee-technology_graphweaver` (`1`), `fabricjs_fabric.js` (`1`), `ianstormtaylor_slate` (`1`), `opensumi_core` (`1`).
  - **48 con `0 OD` inter-file:**
    - *Stateful / backend / IDE a `0 OD` (11):* `bpatrik_pigallery2`, `fallenbagel_jellyseerr`, `owncast_owncast`, `tooljet_tooljet`, `verdaccio_verdaccio` *(CY)*; `baptistearno_typebot.io`, `documenso_documenso`, `dxos_dxos`, `flipt-io_flipt`, `jupyterlite_jupyterlite`, `oasisprotocol_oasis-wallet-web`, `osrd-project_osrd`, `pulsejet_memories` *(PW — 8 stateful + 5 CY = 13 totali a 0 OD, incluse estensioni/stack)*.
    - *4 repo mono-file (`1` solo file, `is_multi_file=0`):* `klembot_twinejs` (`6` test), `modernweb-dev_web` (`11` test), `relative-ci_bundle-stats` (`5` test), `vercel_turbo` (`1` test).
    - *Librerie UI / editor / docs stateless a `0 OD` (31):* tra le più grandi `floating-ui` (`854` test), `angular-slickgrid` (`696`), `tryghost_koenig` (`574`), `swagger-ui` (`474`), `xterm.js` (`463`), `primer_react` (`415`), `svg-edit` (`236`), `ng-bootstrap` (`186`), `tui.calendar` (`185`), `allegro_turnilo` (`183`), `tldraw` (`175`), `arnog_mathlive` (`111`), `react-admin` (`95`), `milkdown` (`89`), `react-hook-form` (`88`), `ngx-bootstrap` (`84`), `owasp_threat-dragon` (`79`), `duckduckgo-privacy-extension` (`66`), `rx-angular` (`64`), `carbon` (`61`), `graphiql` (`58`), `xyflow` (`40`), `vue-styleguidist` (`39`), `shepherd` (`35`), `adapt_framework` (`29`), `quill` (`28`), `webpack.js.org` (`17`), `react-typescript-todomvc-2022` (`16`), `react-parallax-tilt` (`9`), `master-co_css` (`7`), `react-navigation` (`6`).
- **3 repository configurate con `Dockerfile` ma non ancora eseguite:** `playwright/altair-graphql_altair`, `playwright/nasa_openmct` *(64 file, immagine pronta)*, `playwright/shieldbattery_shieldbattery` *(PostgreSQL+Redis, immagine pronta)*.
- **5 `NonFunz`:** `microsoftgraph_microsoft-graph-explorer-v4_NonFunz`, `patternfly_patternfly-elementsNonFunz`, `payloadcms_payloadNonFunz`, `tryghost_ghostNonFunz`, `xdan_joditNonFunz`.
- **2 cartelle Cypress skeleton (senza `Dockerfile`):** `cypress/huridocs_uwazi`, `cypress/lightdash_lightdash`.

### 6.3 Top 8 suite più lente e stato Docker live
- **Più lente (media per singola run completa):** `jupyterlab` (`60,0 min`), `nocodb` (`57,9 min`), `typebot.io` (`49,3 min`), `n8n` (`31,4 min`), `jupyterlite` (`20,3 min`), `opensumi_core` (`14,8 min`), `swagger-ui` (`14,7 min`), `strapi` (`12,6 min`).
- **10 immagini Docker pronte in locale:** `e2e-bundle-stats`, `e2e-duckduckgo`, `e2e-flipt`, `e2e-memories`, `e2e-modernweb`, `e2e-n8n`, `e2e-openmct`, `e2e-react-navigation`, `e2e-shieldbattery`, `e2e-turbo`.
- **Container attualmente attivo (`16/12` ore 00:15):** `e2e-n8n-ddmin-r40_pref1_1` (`verifica_od.py` in corso su `n8n-io_n8n`).

---

## 7. Risultati Fase 1, Fase 2 (`ddmin`) e Cause Radice Confermate

### 7.1 Stato di tutte le 6 repo con `dependencies.json` (aggiornato al 16/12)

| Repo | Stato Fase 2 | Esiti | Partner minimi / Causa radice dimostrata |
|---|---|---|---|
| **cypress/`gladysassistant_gladys`** | **COMPLETA** | **9 / 9 `CONFIRMED_VICTIM`** | `[BluetoothCreateDevice.cy.js]` $\to$ `0-signup/SignUp.cy.js`. `SignUp` passa solo a `rank=1` (DB vuoto); qualsiasi spec precedente popola il DB e fa redirezionare `/signup` su `/login`. |
| **playwright/`opensumi_core`** | **COMPLETA** *(20:27)* | **1 / 1 `CONFIRMED_VICTIM`** *(1° Playwright confermato!)* | `[../../src/tests/keymaps.test.ts]` $\to$ `../../src/tests/editor/undoRedo.test.ts` (`PASS×3` isolato, `FAIL×3` prefisso e coppia minima, `ddmin_evals=13`). Il test dei keymap sporca le scorciatoie dell'IDE e rompe undo/redo. |
| **cypress/`n8n-io_n8n`** | **IN CORSO** *(23:52)* | **2 `CONFIRMED_VICTIM` già salvati** *(su 18 candidati)* | `[32-worker-view.cy.ts]` $\to$ `10-settings-log-streaming.cy.ts` (`ddmin_evals=18`) e `[32-worker-view.cy.ts]` $\to$ `12-canvas.cy.ts` (`ddmin_evals=18`). Nel codice: `cy.enableQueueMode()` imposta in memoria `executions.mode = 'queue'` senza mai ripristinarlo in `after()`, e `POST /rest/e2e/reset` (`e2e.controller.ts`) dimentica di resettarlo a `'regular'`. **Nota:** `12-canvas.cy.ts` è stato salvato proprio dal nuovo **fallback multi-prefisso + early-exit**: il 1° prefisso (`RANDOM_2`, 22 file) ha dato `PASS` al 1° giro (timeout spurio in Fase 1), mentre il 2° prefisso (`RANDOM_1`, 29 file) ha riprodotto `FAIL×3` ed isolato `32-worker-view.cy.ts`! |
| **playwright/`eclipse-theia_theia`** | **COMPLETA** | **3 / 3 `FALSE_POSITIVE_NOD`** | Non riproducibili sul prefisso a `parallel=1` (`prefix_not_reproducible`). |
| **playwright/`exogee-technology_graphweaver`** | **COMPLETA** | **1 / 1 `FALSE_POSITIVE_NOD`** | Non riproducibile sul prefisso a `parallel=1` (`prefix_not_reproducible`). |
| **playwright/`ianstormtaylor_slate`** | **COMPLETA** | **1 / 1 `FALSE_POSITIVE_NOD`** | Non riproducibile sul prefisso a `parallel=1` (`prefix_not_reproducible`). |

### 7.2 Le altre 7 repo Fase 1 ancora `PENDING` in Fase 2
- **Da verificare subito (`2` rapide):** `fabricjs_fabric.js` (`1B`), `bcakmakoglu_vue-flow` (`1V`).
- **Controllo FP opzionale (`3` rapide):** `mui_material-ui` (`3`), `strapi_strapi` (`3`), `workadventure_workadventure` (`3`) — quasi tutti timeout singoli in Fase 1.
- **Escluse / da rilanciare pulite (`2` pesanti del `14/12`):** `nocodb_nocodb` (`26`), `jupyterlab_jupyterlab` (`5`) — log di Fase 1 falsati da contesa estrema (7–10 container paralleli su 16 GB RAM) + bug di boot su `nocodb`.

> **Nota di sincronizzazione CSV:** poiché `opensumi_core` ha completato `verifica_od.py` alle 20:27 e `n8n` sta ancora girando, [risultati_globali.csv](../02-E2EGit-TestE2E/results/risultati_globali.csv) riflette ancora `4` repo verificate (`9` confermati); basterà rilanciare `aggrega_risultati.py` appena termina `n8n` per includere tutti i nuovi `CONFIRMED_VICTIM`.

---

## 8. Registro Completo degli Errori, Bug, Trappole Tecniche e Limiti

| # | Problema / Errore / Trappola | Causa tecnica | Impatto osservato | Stato attuale |
|---:|---|---|---|---|
| 1 | **Trappola CLI di Playwright** | `npx playwright test z.spec.ts a.spec.ts` riordina comunque alfabeticamente i file (`a` prima di `z`). | Invaliderebbe ogni test su `REVERSE`/`RANDOM`. | **RISOLTO** (`runner.py` invoca 1 file alla volta nell'ordine esatto). |
| 2 | **Contesa CPU/RAM/swap in Fase 1 (`14/12`)** | `7–10` container full-stack paralleli su 16 GB RAM (`nocodb×3 + jupyterlab×2 + typebot×2 + tooljet×3`). | `nocodb` raddoppiata da `34` a `72 min`, decine di timeout `100s` e falsi OD su `nocodb`/`jupyterlab`. | **MITIGATO** (`verifica_od.py` forza sempre `parallel=1`; vecchi log di `nocodb`/`jupyterlab` da non usare per `ddmin`). |
| 3 | **Race condition al boot in `nocodb`** | `docker/config.json` controlla `/api/v1/health`, ma `testDocker.ts` crea `user-0..3@nocodb.com` *dopo* che `/health` risponde `200`. | `columnAttachments.spec.ts` fallisce `3/3` al `rank=1` in `NORMAL` e `erd.spec.ts` fallisce nei primi 2s di `ISOLATED` (`Failed to reset test data`). | **APERTO** (documentato in `05_audit`; fix noto se si rilancia `nocodb`). |
| 4 | **`env.pop("CI")` in `runner.py` abbassa timeout nativi** | Con `AppServer` attivo, `runner.py` toglie `CI` per abilitare `reuseExistingServer`. | In `nocodb`, `playwright.config.ts` riduce il timeout da `140s` a `100s`. | **MITIGATO** (impostare `test_timeout_ms` esplicito in `config.json` per repo sensibili). |
| 5 | **Rischio default `test_timeout_ms = 20000`** | Introdotto in un commit del `14/12` e poi corretto. | Avrebbe tagliato a 20s test leciti da 30–80s (`strapi`, `nocodb`, `jupyterlab`). | **RISOLTO** (in [runner.py](../02-E2EGit-TestE2E/scripts/interfaccia/ordine/runner.py#L320-L321) oggi è `None` se assente in `config.json`). |
| 6 | **`ISOLATED` eseguito 1 sola volta nelle vecchie batterie** | Un singolo glitch di avvio in `ISOLATED` classificava un test come `OD_BRITTLE`. | Falsi `OD_BRITTLE` su `n8n/28-debug.cy.ts` e `nocodb/erd.spec.ts`. | **RISOLTO** (`ISOLATED_REPS = 3` in `run_battery_docker.py` + `3x` obbligatorio in Step A1 di `verifica_od.py`). |
| 7 | **Universal Brittle/Victim invisibili & ignorati** | `ISOLATED` girava solo sui candidati già flippati + `analyzer.py` non aveva i rami "tutti `PASS`/`FAIL` non-iso vs opposto `ISOLATED`". | Un *Universal Brittle* (`rank=1` nel ~7% dei casi) risultava `CLEAN` o finiva in `OTHER`. | **RISOLTO nel codice** (`analyzer.py` + `--full-isolated` con conferma `3x` in `run_battery_docker.py`; sulle 61 repo passate non ci sono `ISOLATED` sui non-candidati). |
| 8 | **Mancava filtro `rank=1` per `OD_BRITTLE` (`rank1_pass`)** | `analyzer.py` filtrava `rank1_fail` (`OD_VICTIM`), ma non `rank1_pass` (`OD_BRITTLE` che passa da solo a `rank=1`). | 2 falsi `OD_BRITTLE`: `workadventure/api_players.spec.ts` (`3/3` pass a `rank=1`) e `nocodb/toolbarOperations.spec.ts`. | **RISOLTO** (`15/12`, filtro simmetrico `rank1_pass` in `analyzer.py` + `12/12` unit test). |
| 9 | **`verifica_od.py` testava solo il prefisso più corto & senza early-exit** | Se il prefisso più corto era un timeout casuale, scartava tutto subito come FP; sprecava `3×` run anche su `1°=FAIL`. | Avrebbe perso `n8n/12-canvas.cy.ts`! | **RISOLTO** (`15/12`, fallback multi-prefisso + early-exit + `no_matching_prefix_for_effective_class`). |
| 10 | **`SKIPPED` mescolati in `OTHER` + RQ2 incompleto** | `521` test skippati gonfiavano `OTHER` (`530`); `Solo ISOLATED` non era contato in RQ2. | Denominatore `total_tests` diluito (~13% non analizzabile) e somme RQ2 < 100%. | **RISOLTO** (`15/12`, in `analyzer.py` e `aggrega_risultati.py`: `analyzable_tests`, `is_multi_file`, `SKIPPED`, partizione RQ2 al 100%). |
| 11 | **`webServer` interno sulle 5 repo senza `app_start_cmd`** | Su 14 repo senza `app_start_cmd`, 9 non hanno problema (`2` compose, `4` mono-file, `3` component/ext), ma **5** (`verdaccio`, `jupyterlite`, `fabricjs`, `master-co_css`, `react-navigation`) riavviano il server a ogni spec. | Azzera lo stato in memoria tra file diversi su quelle 5 repo. | **APERTO** (audit completato; per risolverlo va spostato il server in `app_start_cmd` + riesecuzione). |
| 12 | **Bias dataset & solo Livello 1 (Inter-file)** | 4 repo mono-file, 16 `<=5` file, >50% UI stateless; inoltre `runner.py` isola i processi tra file e non permuta *dentro* i file (Livello 2). | Pochi OD inter-file confermati (`~0,2–0,4%`) pur avendo molte suite dense (`xterm.js`, `floating-ui`, `koenig`). | **APERTO / PROSSIMA FASE** (stop stateless + introduzione `SELF_REPEAT` + Livello 2 Intra-file). |
| 13 | **HTML/PDF presentazione non rigenerati al `15/12`** | Aggiornato solo `.pptx` a 10 slide; `.html` e `.pdf` in `docs/` sono ancora del `14/12` (34 repo). | Disallineamento tra `.pptx` e `.pdf` in `docs/`. | **APERTO** (esportare PDF dal `.pptx` aggiornato quando finalizzato). |

---

## 9. Conclusioni Scientifiche Raggiunte Finora

1. **Prevalenza reale vs prevalenza grezza:** nel dominio E2E Web, la prevalenza grezza di Fase 1 (`1,14%` sui test analizzabili) è fortemente sovrastimata; la verifica causale a `parallel=1` riduce i candidati di ~70–85% portando il tasso reale inter-file intorno a **`~0,2%–0,4%`**.
2. **Il profilo architetturale guida gli OD (`Stateful` vs `Stateless`):** tutte le librerie UI/componenti/documentazione pure risultano **100% `CLEAN` (`0 OD`)**. Gli OD inter-file confermati emergono esclusivamente in **applicazioni stateful con DB, configurazione server in memoria o stato workspace IDE persistente** (`gladys`, `n8n`, `opensumi`).
3. **Necessità di una pipeline a 2 fasi negli E2E (contributo metodologico centrale):** i protocolli nati per unit test (`iDFlakies`, `DTDetector`) generano falsi positivi massicci sugli E2E a causa di timeout lunghi, race condition di boot e contesa di container paralleli; servono isolamento risorse (`parallel=1`), filtro simmetrico `rank=1`, `ISOLATED ×3` e minimizzazione causale `[Partner, Target]` via `ddmin`.
4. **Insufficienza del solo `REVERSE` (RQ2):** sui 75 candidati di Fase 1, `REVERSE` ne scopre il `57,3%`, mentre **`RANDOM` ne scopre l'`88,0%`** (`40,0%` scoperti *solo* da `RANDOM` grazie alla rottura dei *Cleaner* o a specifici ordinamenti parziali).
5. **Prove forensi su entrambi i framework (Cypress + Playwright):** con `gladys` (DB), `n8n` (flag `executions.mode` in RAM) e `opensumi` (keymap IDE in Playwright) il fenomeno è dimostrato su cause reali eterogenee e non banali.

---

## 10. Idee di Estensione e Nuovi Approcci (Senza Nuovi Dockerfile)

Poiché aumentare ancora il numero di `RANDOM` inter-file (testato fino a `5` su 7 repo senza nuovi OD) o aggiungere repo frontend stateless ha rendimento quasi nullo, il progetto prevede 4 estensioni ad alto impatto sulle **immagini Docker già pronte**:

1. **`SELF_REPEAT` / `REPEAT2` (`<F, F>`) — Self-Polluters / Non-Idempotency (`NIO`):**
   - Eseguire ogni file 2 volte consecutive sullo stesso server senza reset (`[f1, f1, f2, f2, ...]`).
   - Cattura test che creano record/utenti con nomi fissi senza cleanup (categoria **NIO**, Wei et al., *ICST 2021*) — fenomeno **reale** in CI con `--retries > 0`, `--repeat-each` e sviluppo locale `--watch`.
   - Sforzo: ~15 righe in `runner.py`. Va tenuto in categoria separata (`NIO`) rispetto agli OD inter-file classici ($P \to V$).
2. **Livello 2A — Esecuzione singola in `ISOLATED` (`-g` / `--grep`) + `--full-isolated`:**
   - Lanciare singolarmente ogni `test(...)` di file lunghi/stateful (`playwright test <file> -g "^<titolo>$"`): zero modifiche alle repo, cattura subito tutti gli **Intra-file `OD_BRITTLE`** (flussi CRUD *crea → modifica → elimina*, `beforeAll`, `let` condivisi).
3. **Analisi Statica + Livello 2B (Intra-file Reordering):**
   - Scansione statica automatica sulle 61 repo per quantificare dipendenze *dichiarate/sospette* (`test.describe.serial`, `testIsolation: false`, `beforeAll`/`before()`, prefissi numerici `0-`, `1-`, `32-`) vs dipendenze *nascoste*.
   - Riordinamento intra-file (`REVERSE`/`RANDOM` dei `test(...)` via shim JS/TS temporaneo e rimozione sperimentale di `.serial`) per catturare anche gli **Intra-file `OD_VICTIM`**.
4. **Concurrency-Dependence (`CD`, `--workers=4` vs `--workers=1`):**
   - Confronto diretto su 4–5 app stateful per verificare quanti test `CLEAN` in ogni ordine sequenziale falliscono invece in parallelo accedendo simultaneamente allo stesso stato.

---

## 11. Stato di Avanzamento Fasi, RQ e Artefatti Documentali

### Stato di Fasi e RQ
| Dimensione | Stato | Avanzamento concreto |
|---|---|---|
| **Fase 1 (Detection inter-file)** | **~97% Fatto** | `61` repo completate (`57` multi-file); restano opzionali `openmct` e `shieldbattery` (già buildate). |
| **Fase 2 (`verifica_od.py` / `ddmin`)** | **~50% Fatto** | `5` repo chiuse (`gladys` 9V, `opensumi` 1V, `theia`/`graphweaver`/`slate` 5 FP), `n8n` in corso (`2V` già salvati); mancano `fabricjs`, `vue-flow` (+ eventuale controllo `strapi`/`mui`/`workadventure`). |
| **Fase 3 (Bisezione Git — RQ3)** | **0% (Da fare)** | Script storici `intervalli_playwright_70` già pronti; mancano bisezione sui commit per `[P, V]` su `gladys`, `n8n`, `opensumi` e analisi `git diff` di $c^*$. |
| **Fase 4 (Grafo, Fix, Validazione — RQ4)** | **0% (Da fare)** | Cause radice già note per `gladys`, `n8n`, `opensumi`; da implementare grafo $G=(V, E)$, patch pilota e validazione post-fix a `0 OD`. |
| **Estensioni (`SELF_REPEAT` / Intra-file / Statica)** | **Progettate** | Definite nel dettaglio; da implementare dopo chiusura Fase 2 `n8n`. |

### Stato dei documenti e della presentazione
- Cartella `documentazione_order_dependence/`: documenti `00`–`10` completi e allineati (questo file `10` è il riferimento master aggiornato al `16/12`).
- Presentazione [presentazione_stato_tirocinio_aggiornata.pptx](../docs/presentazione_stato_tirocinio_aggiornata.pptx): aggiornata a **10 slide** il `15/12` (nota: `presentazione_stato_tirocinio_aggiornata.html` e `.pdf` in `docs/` sono ancora del `14/12` e vanno riesportati al prossimo aggiornamento).

---

## 12. Checklist Operativa Immediata (Cosa Fare Adesso)

1. **Attendere il completamento di `e2e-n8n-ddmin` (attualmente in esecuzione) e aggiornare i CSV globali:**
   ```bash
   python3 02-E2EGit-TestE2E/scripts/interfaccia/ordine/aggrega_risultati.py
   ```
   *(Registra ufficialmente in `risultati_globali.csv` anche `opensumi_core` e `n8n-io_n8n` confermati).*
2. **Salvare e sincronizzare su Git:**
   ```bash
   git status
   git add 02-E2EGit-TestE2E/ scripts/ documentazione_order_dependence/ docs/presentazione_stato_tirocinio_aggiornata.pptx
   git commit -m "Aggiorna pipeline OD, risultati Fase 2 (opensumi, n8n), PPTX 10 slide e stato completo"
   git push
   ```
3. **Chiudere le ultime verifiche Fase 2 inter-file rapide:** `fabricjs_fabric.js`, `bcakmakoglu_vue-flow` (e opzionalmente `strapi`, `mui`, `workadventure` per statistica FP; più batterie finali su `e2e-openmct` e `e2e-shieldbattery` se desiderate).
4. **Espandere gli OD sui container già pronti:**
   - eseguire l'**analisi statica** sulle 61 repo (`serial`, `beforeAll`, `testIsolation: false`, file numerati, classificazione `Stateful`/`Stateless`);
   - aggiungere **`SELF_REPEAT` (`<F, F>`)** in `runner.py` ed eseguirlo sulle ~15 repo stateful;
   - prototipare **Livello 2A (isolamento singolo test `-g`)** su 8–10 repo pilota (stateful + suite dense).
5. **Eseguire Fase 3 (Bisezione Git — RQ3)** sulle coppie confermate (`gladys`, `n8n`, `opensumi` + nuove da `SELF_REPEAT`/Intra-file) per trovare $c^*$.
6. **Eseguire Fase 4 (Grafo + Fix pilota + Validazione — RQ4)** su `gladys`, `n8n` e `opensumi` (verificando passaggio a `0 OD`), poi esportare il PDF finale della presentazione e scrivere la relazione/tesi.

