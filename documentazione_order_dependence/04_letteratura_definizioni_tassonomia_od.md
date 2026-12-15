# Tassonomia dei Flaky Test e delle Dipendenze d'Ordine (Riferimenti di Letteratura)

> Documento di riferimento bibliografico e terminologico per la relazione di tirocinio / tesi.
> Tutti i termini adottati nel progetto (`OD`, `NOD`, `Victim`, `Brittle`, `Polluter`, `State-Setter`, `Cleaner`, `ddmin`) corrispondono alla **nomenclatura standard internazionale** dell'Ingegneria del Software sui *flaky test* (pubblicata in conferenze e riviste di riferimento come **FSE, ISSTA, ICST, OOPSLA, IEEE TSE, ACM TOSEM**).

---

## 1. Tabella Sintetica della Tassonomia

| Termine | Significato operativo | Comportamento in isolamento (`<T>`) | Partner / Ruolo | Azione di fix |
|---|---|---|---|---|
| **OD** *(Order-Dependent)* | Test il cui esito (`PASS`/`FAIL`) dipende dall'ordine di esecuzione della suite | Deterministico in isolamento (`PASS` o `FAIL`), ma varia tra ordini diversi | Dipende da almeno un *Polluter* o *State-Setter* | Isolare stato / teardown o setup autonomo |
| **NOD** *(Non-Order-Dependent)* | Test flaky che cambia esito ripetendo lo **stesso** ordine | Instabile anche a parità di ordine (timing, animazioni, rete, concorrenza) | Nessun test partner deterministico | Stabilizzare attese/timing/mock |
| **Victim** (`OD_VICTIM`) | Test sano che fallisce perché un test precedente ha sporcato lo stato condiviso | **PASS** | Rotto da un **Polluter** $P$ (`<P, V> = FAIL`) | Ripulire lo stato dopo $P$ (`afterEach` / teardown) |
| **Brittle** (`OD_BRITTLE`) | Test fragile che fallisce da solo perché richiede stato preparato da un test precedente | **FAIL** | Abilitato da uno **State-Setter** $S$ (`<S, B> = PASS`) | Rendere autonomo il setup di $B$ (`beforeEach` / fixture) |
| **Polluter** ($P$) | Test che lascia stato sporco (DB, filesystem, sessione, memoria) facendo fallire un *Victim* | — | Causa il fallimento di $V$ ($P \xrightarrow{\text{pollutes}} V$) | Aggiungere pulizia a fine test |
| **State-Setter** ($S$) | Test che crea/imposta uno stato da cui dipende un *Brittle* | — | Consente il successo di $B$ ($S \xrightarrow{\text{enables}} B$) | Estrarre il setup in una fixture condivisa/dedicata |
| **Cleaner** ($C$) | Test intermedio che involontariamente ripulisce lo stato sporcato da $P$ | — | Maschera la dipendenza (`<P, C, V> = PASS`, ma `<P, V> = FAIL`) | Motivo per cui servono anche ordini `RANDOM` oltre a `REVERSE` |

---

## 2. Origine Bibliografica dei Termini

### Test Order Dependency (OD)
- **Luo, Q., Hariri, F., Eloussi, L., & Marinov, D. (FSE 2014)** — *"An Empirical Analysis of Flaky Tests"*.
  - Primo grande studio empirico sistematico sulle cause dei flaky test in progetti open-source; individua e classifica la categoria **Test Order Dependency** come una delle cause principali di flakiness.

### `OD` vs `NOD`, `Victim` e `Brittle`
- **Lam, W., Oei, R., Shi, A., Marinov, D., & Xie, T. (ICST 2019)** — **iDFlakies**: *"iDFlakies: A Framework for Detecting and Partially Classifying Flaky Tests"*.
  - Introduce e standardizza la distinzione tra test **OD** (*Order-Dependent*) e **NOD** (*Non-Order-Dependent*), nonché la classificazione dei test OD in **Victim** (passa in isolamento, fallisce dopo altri test) e **Brittle** (fallisce in isolamento, passa solo dopo altri test).

### `Polluter`, `State-Setter` e `Cleaner`
- **Shi, A., Lam, W., Oei, R., Xie, T., & Marinov, D. (OOPSLA 2019)** — **iFixFlakies**: *"iFixFlakies: A Framework for Automatically Fixing Order-Dependent Flaky Tests"*.
  - Formalizza i ruoli dei test "partner" coinvolti in una dipendenza d'ordine (**Polluter**, **State-Setter** e **Cleaner**) e propone tecniche per individuarli e riparare automaticamente i test OD.

### Delta Debugging (`ddmin`) applicato alle dipendenze tra test
- **Zeller, A., & Hildebrandt, R. (IEEE TSE 2002)** — *"Simplifying and Isolating Failure-Inducing Input"*.
  - Introduce l'algoritmo classico di **Delta Debugging (`ddmin`)** per ridurre in modo logaritmico un input/sequenza al sottoinsieme minimo (1-minimale) che riproduce un comportamento.
- **Zhang, S., Jalali, D., Wuttke, J., Muşlu, K., Lam, W., Ernst, M. D., & Notkin, D. (ISSTA 2014)** — **DTDetector**: *"Empirically Revisiting the Test Independence Assumption"*.
  - Uno dei lavori fondativi sul rilevamento sistematico dei test dipendenti dall'ordine mediante permutazioni e ricerca del sottoinsieme minimo di dipendenze.

### Survey di riferimento (da citare nella tesi)
- **Parry, O., Kapfhammer, G. M., Hilton, M., & McMinn, P. (ACM TOSEM 2021)** — *"A Survey of Flaky Tests"*.
  - Survey completa sullo stato dell'arte dei flaky test che raccoglie e unifica l'intera tassonomia (`OD`, `NOD`, `Victim`, `Brittle`, `Polluter`, `State-Setter`, `Cleaner`), le tecniche di detection e le strategie di mitigazione/riparazione.

---

## 3. Posizionamento e Contributo del Tirocinio

Quasi tutti gli studi classici sopra citati (`DTDetector`, `iDFlakies`, `iFixFlakies`) sono stati progettati e valutati su **unit test** (prevalentemente **Java / JUnit** o **Python / pytest**), dove lo stato condiviso è in gran parte limitato a campi statici, memoria della JVM o file locali.

Questo tirocinio adotta la medesima tassonomia consolidata e la applica — a partire dai dataset `E2EGit` (MSR 2025) e `IST 2025` presenti in questa cartella — al dominio dei **test End-to-End (E2E) Web in Node.js (Playwright e Cypress)**, in cui lo stato condiviso coinvolge l'intero stack applicativo (browser, DOM, sessioni, server web, database e container Docker).
