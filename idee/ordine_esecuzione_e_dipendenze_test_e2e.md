# Studio sull'Ordine di Esecuzione e sulle Dipendenze nei Test E2E (Playwright)

> **Documento di formalizzazione — Strada B (Focus: Ordine di Esecuzione e Indipendenza dei Test)**
> Riferimenti: [ricevimento 4](../ricevimenti/ricevimento%204%20), [ricevimenti.md](../ricevimenti/ricevimenti.md), [roadmap.md](../roadmap/roadmap.md).

---

## 1. Obiettivo e Inquadramento

Le suite di test End-to-End (E2E) web vengono quasi sempre eseguite in un unico ordine fisso (tipicamente alfabetico per file e top-to-bottom dentro ciascun file). Questo nasconde un problema strutturale noto come **Order-Dependence (OD)**: test che passano solo perché eseguiti in una certa sequenza, ma che falliscono se riordinati o isolati.

Questo filone di tirocinio si pone quattro obiettivi progressivi su repository Node.js + Playwright estratti da `E2EGit` / `IST2025`:

1. **Rilevare** le dipendenze d'ordine eseguendo le suite in ordini controllati (normale, inverso, casuale, isolato, shift, guidati da durata/modulo).
2. **Identificare** le coppie o i gruppi minimi di test dipendenti (*Polluter → Victim* e *State-Setter → Brittle*) e costruire il **grafo delle dipendenze**.
3. **Localizzare nel tempo** (*bisezione sui commit*) il commit esatto in cui ciascuna dipendenza viene introdotta, collegando l'analisi allo studio delle finestre di commit e alla correlazione **lunghezza finestra ↔ probabilità di fallimento**.
4. **Raggruppare e separare** i test dipendenti per trasformare la suite in un insieme di test il più possibile **indipendenti** (e quindi anche sicuri da parallelizzare).

---

## 2. Modello Formale delle Dipendenze tra Test

Sia $S = \{t_1, t_2, \dots, t_n\}$ l'insieme dei test (o file di test) di una suite al commit $c$, e sia $\pi = \langle t_{\pi(1)}, \dots, t_{\pi(n)} \rangle$ una permutazione (ordine di esecuzione) eseguita in modo sequenziale (`--workers=1`) e senza retry (`--retries=0`). Indichiamo con $\text{out}(t, \pi) \in \{\text{PASS}, \text{FAIL}, \text{SKIP}\}$ l'esito del test $t$ nell'ordine $\pi$, e con $\text{out}(t, \langle t \rangle)$ l'esito del test eseguito in **isolamento totale**.

### Classificazione formale dei test

| Classe | Definizione operativa | Significato | Azione di separazione |
|---|---|---|---|
| **Clean (Indipendente)** | $\text{out}(t, \pi) = \text{PASS}$ per ogni $\pi$ testato e in $\langle t \rangle$ | Non dipende dall'ordine né inquina/dipende da altri | Nessuna (pronto per esecuzione in qualsiasi ordine) |
| **Always-Fail** | $\text{out}(t, \pi) = \text{FAIL}$ per ogni $\pi$ e in $\langle t \rangle$ | Test già rotto al commit $c$ (bug o ambiente) | Escluso dall'analisi OD a $c$ (tracciato a parte) |
| **NOD Flaky** *(Non-Order-Dependent)* | Esito variabile ripetendo la **stessa** permutazione $\pi_{\text{norm}}$ più volte con `--workers=1` | Instabilità non deterministica (timing, animazioni, rete) | Filtrato nella baseline per non falsare il rilevamento OD |
| **OD-Victim** | $\text{out}(t, \langle t \rangle) = \text{PASS}$, ma $\exists \pi$ tale che $\text{out}(t, \pi) = \text{FAIL}$ | Un test precedente (**Polluter** $P$) sporca uno stato condiviso che fa fallire $V$ | Aggiungere pulizia/reset (*teardown*) dopo $P$ o isolare lo stato prima di $V$ |
| **OD-Brittle** | $\text{out}(t, \langle t \rangle) = \text{FAIL}$, ma $\exists \pi$ tale che $\text{out}(t, \pi) = \text{PASS}$ | Ha bisogno che un test precedente (**State-Setter** $S$) prepari uno stato/dato | Rendere autonomo il setup di $B$ (`beforeEach` / fixture dedicata) |
| **Concurrency-Dependent** *(estensione)* | Indipendente in tutti gli ordini con `--workers=1`, ma fallisce con `--workers=N` o `--fully-parallel` | Contesa su risorse/stato in esecuzione parallela | Isolamento risorse per worker (fase successiva al focus sull'ordine) |

### Ruoli di supporto nella catena di dipendenza
* **Polluter ($P \xrightarrow{\text{pollutes}} V$):** test minimo tale che $\text{out}(V, \langle V \rangle) = \text{PASS}$ ma $\text{out}(V, \langle P, V \rangle) = \text{FAIL}$.
* **State-Setter ($S \xrightarrow{\text{enables}} B$):** test minimo tale che $\text{out}(B, \langle B \rangle) = \text{FAIL}$ ma $\text{out}(B, \langle S, B \rangle) = \text{PASS}$.
* **Cleaner ($C$):** test intermedio che involontariamente ripulisce lo stato sporcato da $P$, rendendo $\langle P, C, V \rangle = \text{PASS}$ pur essendo $\langle P, V \rangle = \text{FAIL}$. È il motivo per cui il solo ordine inverso non basta e servono anche ordini casuali.

---

## 3. Regole Metodologiche di Base (Fondamenta Sperimentali)

Per garantire validità scientifica e riproducibilità, ogni esperimento sull'ordine rispetta **4 vincoli rigidi**:

1. **Isolamento del parallelismo (`--workers=1`):**
   Quando si studia l'ordine, il numero di worker deve essere fissato a `1`. Mescolare multi-worker e riordinamento rende impossibile distinguere dipendenze d'ordine (OD) da problemi di concorrenza (CD).
2. **Disattivazione dei retry (`--retries=0`):**
   I retry automatici (es. `retries: 2` in `tryghost_koenig`) mascherano i fallimenti del primo tentativo. Con `--retries=0` ogni esito riflette fedelmente il comportamento nella sequenza testata.
3. **Filtro preliminare dei NOD Flaky (Baseline ripetuta):**
   Prima di variare l'ordine, si esegue `NORMAL` per $R$ ripetizioni identiche (es. $R = 3\text{–}5$). Qualsiasi test che cambia esito a parità di ordine viene etichettato come `NOD_FLAKY` e analizzato separatamente.
4. **Riproducibilità e Verifica dell'Ordine Effettivo:**
   * Ogni ordine casuale usa un `seed` deterministico salvato nei metadati (`random.Random(seed)`).
   * L'ordine **reale** di esecuzione viene sempre verificato *a posteriori* ordinando i test del report JSON di Playwright per `results[0].startTime`. Un esperimento è valido solo se la sequenza osservata coincide con quella richiesta.

---

## 4. Granularità e Aspetti Tecnici in Playwright

### 4.1 Due livelli di granularità

1. **Livello 1 — Inter-file (tra file `.test.js` / `.spec.ts`):**
   * Rileva stato condiviso tra suite diverse: database, stato in memoria del server applicativo, filesystem, cache del dev server, file temporanei, variabili d'ambiente.
   * Esempio: in `tryghost_koenig` sono presenti **46 file** di test di primo livello.
2. **Livello 2 — Intra-file (tra singoli `test(...)` dentro lo stesso file):**
   * Rileva stato condiviso locale al file: variabili `let` dichiarate a livello di modulo/`describe`, hook `beforeAll` mutati dai test successivi, `page` o `context` condivisi tra test consecutivi.
   * Esempio: in `tryghost_koenig` il singolo file `card-behaviour.test.js` contiene **57 test**.

### 4.2 La "trappola CLI" di Playwright e come risolverla

In Playwright, passare più file sulla riga di comando:
```bash
npx playwright test z.test.js a.test.js
```
**non impone l'ordine di esecuzione**: gli argomenti CLI sono trattati come *filtri* e Playwright riordina comunque i file alfabeticamente (`a.test.js` gira sempre prima di `z.test.js`).

Per **forzare realmente** l'ordine si adottano meccanismi dedicati:

* **Per il Livello 1 (Inter-file):**
  * **Meccanismo 1A — Runner sequenziale con server applicativo persistente:** l'app viene avviata una volta sola (o riutilizzata tramite `reuseExistingServer`), e uno script Python invoca `npx playwright test --workers=1 --retries=0 <file_k>` scorrendo la lista ordinata. *Pro:* universale, nessuna modifica ai file della repository. *Limite:* ogni invocazione avvia un processo Node Playwright nuovo (cattura stato persistente su app/server/DB/filesystem, non variabili globali condivise in Node tra file).
  * **Meccanismo 1B — Unica esecuzione Playwright con ordine forzato:** generazione di un file orchestratore/wrapper temporaneo (o configurazione dedicata) che importa/registra i file di test nella sequenza esatta $\pi$, producendo un unico processo worker e un unico report JSON con `startTime` strettamente monotoni secondo $\pi$.
* **Per il Livello 2 (Intra-file):**
  * **Meccanismo 2A — Isolamento mirato:** esecuzione del singolo test con `npx playwright test --workers=1 --retries=0 <file> -g "<titolo esatto>"` (zero modifiche al codice, ideale per verificare i `Brittle`).
  * **Meccanismo 2B — Riordinamento controllato dei `test(...)`:** shim/wrapper leggero o trasformazione AST temporanea che raccoglie le definizioni `test(title, fn)` nel file e le registra nell'ordine `REVERSE` o `RANDOM(seed)` prima dell'esecuzione.

---

## 5. Catalogo delle Strategie di Ordinamento

| Codice | Strategia | Definizione | Costo | Cosa mira a scoprire |
|---|---|---|---|---|
| `NORMAL` | Ordine default (baseline) | Ordine standard di Playwright, ripetuto $R$ volte ($R=3\text{–}5$) | $R$ run | Baseline di riferimento, `Always-Fail` e filtro `NOD Flaky` |
| `REVERSE` | Ordine inverso | $\langle t_n, t_{n-1}, \dots, t_1 \rangle$ | $1$ run | Massimizza le inversioni di coppia in 1 solo run: scopre subito la maggior parte di `Brittle` e `Victim` |
| `RANDOM_k` | Permutazioni casuali | $K$ shuffle con seed noti ($K=5\text{–}10$) | $K$ run | Spezza eventuali **Cleaner** $C$ interposti tra $P$ e $V$ che mascheravano la dipendenza sia in `NORMAL` sia in `REVERSE` |
| `ISOLATED` | Isolamento totale | $\langle t_i \rangle$ eseguito singolarmente (su tutta la suite o sui candidati che hanno cambiato esito) | $\le n$ mini-run | Diagnosi certa tra **Victim** (passa da solo) e **Brittle** (fallisce da solo) |
| `SHIFT` | Rotazione ciclica | $\langle t_{\lfloor n/2 \rfloor + 1}, \dots, t_n, t_1, \dots, t_{\lfloor n/2 \rfloor} \rangle$ | $1$ run | Preserva l'ordine locale tra test vicini cambiando il contesto globale precedente |
| `DUR_DESC` / `DUR_ASC` | Guidato da durata | Ordinato per `duration_ms` decrescente o crescente (dalla baseline) | $1\text{–}2$ run | Degradazione progressiva dello stato, memory leak o accumulo dati del server |
| `INTERLEAVED` | Alternato per modulo | Alterna test appartenenti a cartelle/feature diverse (es. `image` → `audio` → `video` → ...) | $1$ run | Dipendenze da stato condiviso dell'interfaccia/route tra feature differenti |

---

## 6. Protocollo Sperimentale in 4 Fasi

### Fase 1 — Rilevamento (*Detection*) e Diagnosi
Su un commit di riferimento ($t_0$ o $t_{\text{end}}$):
1. Eseguire `NORMAL` × $R$ volte → identificare `Always-Fail` e `NOD_FLAKY`.
2. Eseguire `REVERSE` e `RANDOM_1 ... RANDOM_K` (più opzionalmente `SHIFT`, `DUR_DESC`, `INTERLEAVED`).
3. Costruire la **Matrice Test × Ordine** e selezionare l'insieme dei candidati $D = \{t \in S \mid t \notin \text{NOD\_FLAKY} \land \text{esito}(t) \text{ varia tra gli ordini}\}$.
4. Eseguire `ISOLATED` su ciascun $t \in D$:
   * $\text{out}(t, \langle t \rangle) = \text{PASS} \implies t$ è **Victim**;
   * $\text{out}(t, \langle t \rangle) = \text{FAIL} \implies t$ è **Brittle**.

### Fase 2 — Identificazione del Partner (*Delta Debugging* sull'Ordine)
Per ogni test $t \in D$ di cui si conosce una sequenza prefisso $\langle p_1, \dots, p_m, t \rangle$ che induce il comportamento anomalo (fallimento per `Victim`, successo per `Brittle`):
1. Applicare **ricerca binaria / Delta Debugging (`ddmin`)** sul prefisso $\langle p_1, \dots, p_m \rangle$:
   * dividere in due metà $A$ e $B$ e testare $\langle A, t \rangle$ e $\langle B, t \rangle$;
   * restringere ricorsivamente fino al sottoinsieme minimo (spesso 1 solo test $P$ o $S$) in $\approx \log_2(m)$ esecuzioni.
2. Costruire il **Grafo delle Dipendenze** $G = (V, E)$, con archi orientati etichettati `pollutes` ($P \to V$) o `enables` ($S \to B$).

### Fase 3 — Localizzazione Temporale (*Bisezione sui Commit*)
Per ogni arco $(u, v) \in E$ trovato al commit $t_{\text{end}}$:
1. Applicare la **ricerca binaria** sulla finestra storica $[t_0, t_{\text{end}}]$ eseguendo **solo i 2 test** $(u, v)$:
   * per `pollutes` ($P \to V$): verificare $\langle V \rangle = \text{PASS}$ e $\langle P, V \rangle = \text{FAIL}$;
   * per `enables` ($S \to B$): verificare $\langle B \rangle = \text{FAIL}$ e $\langle S, B \rangle = \text{PASS}$.
2. Individuare il **Dependency-Introducing Commit** $c^*$ in $\approx \log_2(N)$ passi (velocissimo, perché gira solo una coppia di test invece dell'intera suite).
3. Ispezionare `git diff` a $c^*$ per classificare l'origine della dipendenza (nuovo test, modifica a `beforeAll`/`afterEach`, o introduzione di stato condiviso nell'app).

### Fase 4 — Raggruppamento, Separazione e Validazione
1. **Raggruppamento (Clustering):** estrarre le componenti connesse del grafo $G$:
   * **Insieme Indipendente $I$:** nodi con grado $0$ (eseguibili in qualsiasi ordine e parallelizzabili).
   * **Cluster Dipendenti $C_1, C_2, \dots$:** gruppi di test legati tra loro, che nell'immediato vanno isolati/serializzati come unità atomiche.
2. **Separazione (Refactoring mirato):**
   * per ogni arco `pollutes` ($P \to V$): introdurre pulizia/reset dello stato condiviso (teardown di $P$ o reset in `beforeEach` di $V$);
   * per ogni arco `enables` ($S \to B$): spostare il setup minimo necessario dentro $B$.
3. **Validazione:** rieseguire la batteria della Fase 1 (`REVERSE` + `RANDOM_1..K` + `ISOLATED`, e successivamente `--fully-parallel`) per certificare che gli archi siano stati eliminati e misurare l'incremento di indipendenza e velocità.

---

## 7. Schema Dati da Adottare fin dal Giorno 1

Per mantenere tracciabilità completa tra script di esecuzione e analisi statistica, ogni esecuzione salva i dati secondo uno schema uniforme:

### A. Indice delle esecuzioni (`order_runs.csv`)
`run_id, repo, commit_sha, granularity, strategy, seed, workers, retries, total_tests, passed, failed, skipped, duration_ms, order_verified`

### B. Esiti per singolo test (`order_test_results.csv`)
`run_id, test_id, file, project, requested_rank, actual_rank, start_time, status, duration_ms, error_summary`

### C. Catalogo dipendenze trovate (`dependencies.json`)
```json
{
  "repo": "tryghost_koenig",
  "commit_detected": "25bc8a51...",
  "granularity": "inter_file",
  "type": "polluter_victim",
  "source_test": "cards/image-card.test.js",
  "target_test": "card-behaviour.test.js",
  "minimal_repro_order": ["cards/image-card.test.js", "card-behaviour.test.js"],
  "introducing_commit": "a1b2c3d4...",
  "cause_category": "shared_app_state | missing_teardown | missing_setup",
  "resolved": false
}
```

---

## 8. Domande di Ricerca (RQ) e Metriche

* **RQ1 (Prevalenza):** Quanti test e quante suite Playwright di progetti reali (`E2EGit`) presentano dipendenze d'ordine a livello inter-file e intra-file?
  * *Metriche:* **Flip Rate** (% di test che cambiano esito tra ordini), **OD Rate** (% di test `Victim` + `Brittle`), distribuzione `Victim` vs `Brittle` vs `NOD Flaky`.
* **RQ2 (Efficacia delle strategie):** Quali strategie di ordinamento (`REVERSE`, `RANDOM_K`, `SHIFT`, `DUR_DESC`, `INTERLEAVED`) scoprono più dipendenze a parità di budget di esecuzioni?
  * *Metriche:* numero cumulativo di test OD scoperti per strategia e per numero di run.
* **RQ3 (Origine e Finestre di Commit):** Quando vengono introdotte le dipendenze nella storia del repository, e quale correlazione esiste tra lunghezza delle finestre di commit e probabilità di fallimento (distinguendo fallimenti reali, OD e infrastrutturali)?
  * *Metriche:* età della dipendenza (in commit e giorni), correlazione di **Spearman ($\rho$)** e **Mann–Whitney U** sulla lunghezza delle finestre.
* **RQ4 (Separazione e Indipendenza):** Quante dipendenze rilevate sono eliminabili tramite separazione mirata, e qual è l'effetto sull'**Independence Rate** e sui tempi di esecuzione in parallelo?

---

## 9. Minacce alla Validità (da tenere presenti)

* **Falsi positivi da NOD Flakiness:** un test flaky potrebbe fallire in `REVERSE` per puro caso. *Mitigazione:* baseline ripetuta ($R \ge 3\text{–}5$) + verifica di riproducibilità (un fallimento OD è confermato solo se si ripete almeno 2–3 volte nella stessa sequenza minima).
* **Falsa percezione dell'ordine in Playwright:** confidare nei parametri CLI senza controllare `startTime`. *Mitigazione:* colonna `order_verified` obbligatoria calcolata dal JSON.
* **Stato residuo tra run diverse nel container:** una run `REVERSE` potrebbe lasciare sporco il filesystem/DB per la run `RANDOM_1` successiva. *Mitigazione:* reset pulito dell'ambiente/app (`reset` / riavvio server) tra una run di ordinamento e la successiva.

---

## 10. Prossimi Passi Operativi (Pilota su `tryghost_koenig`)

1. **Verifica tecnica dell'ordine reale su `tryghost_koenig` (`t0`):**
   * Eseguire `NORMAL` con `--workers=1 --retries=0` e leggere i `startTime` dal JSON per verificare come Playwright ordina i 46 file e i 574 test.
2. **Prototipo del runner ordinato (Inter-file):**
   * Implementare uno script modulare collegato a [menu.py](../02-E2EGit-TestE2E/scripts/interfaccia/menu.py) capace di lanciare `NORMAL` (×3), `REVERSE`, `RANDOM(seed)` e `ISOLATED`, verificando automaticamente `actual_rank` dal JSON.
3. **Analizzatore della Matrice Test × Ordine:**
   * Estendere [analizza_risultati.py](../02-E2EGit-TestE2E/scripts/interfaccia/analizza_risultati.py) per generare `order_runs.csv`, `order_test_results.csv` e la lista automatica dei candidati `Victim` / `Brittle` / `NOD_FLAKY`.
4. **Estensione al Livello 2 (Intra-file) e Delta Debugging:**
   * Aggiungere isolamento singolo test (`-g`), riordinamento intra-file e bisezione automatica del prefisso per costruire il primo grafo delle dipendenze reale.
