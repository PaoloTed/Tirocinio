# Indice della Documentazione — Studio sulle Dipendenze d'Ordine (OD) nei Test E2E

Questa cartella raccoglie in un unico posto, con nomi parlanti e ordinati logicamente, tutta la documentazione di progetto, pianificazione, letteratura, audit e selezione repository relativa allo studio sui test E2E **Order-Dependent (OD)** su **Playwright** e **Cypress**.

> **Nota:** i file `01`–`05`, `07` e `08` sono copie organizzate dei rispettivi documenti originali in `idee/`, `roadmap/`, `docs/` e `ricevimenti/` (lasciati intatti per non rompere i link relativi esistenti). I file `06`, `09` e `10` sono documenti creati direttamente in questa cartella (`10` è il documento master completo al 100% aggiornato al 16/12/2026).

---

## Elenco dei Documenti

| # | File | Contenuto |
|---|---|---|
| **01** | [01_idea_progetto_dipendenze_ordine_e2e.md](./01_idea_progetto_dipendenze_ordine_e2e.md) | Idea progettuale, motivazione, domande di ricerca (**RQ1–RQ4**) e architettura della pipeline sperimentale |
| **02** | [02_roadmap_generale_tirocinio.md](./02_roadmap_generale_tirocinio.md) | Roadmap generale del tirocinio, fasi del lavoro e milestone |
| **03** | [03_piano_operativo_cose_da_fare.md](./03_piano_operativo_cose_da_fare.md) | Piano operativo TODO: stato batterie, divisione **PC Fisso vs Laptop**, lista attività rimanenti (Fasi 1–4) |
| **04** | [04_letteratura_definizioni_tassonomia_od.md](./04_letteratura_definizioni_tassonomia_od.md) | Definizioni e riferimenti bibliografici di letteratura (**OD**, **NOD**, **Victim**, **Brittle**, **Polluter**, **State-Setter**, **Cleaner**, **ddmin**) |
| **05** | [05_audit_od_tempi_e_falsi_positivi.md](./05_audit_od_tempi_e_falsi_positivi.md) | Audit critico sui tempi di esecuzione, falsi positivi di Fase 1 (contesa risorse/timeout) e selezione repo per la Fase 2 (`ddmin`) |
| **06** | [06_candidate_repo_cypress_playwright_od.md](./06_candidate_repo_cypress_playwright_od.md) | Ricerca di nuove repository **Cypress** e **Playwright** non ancora eseguite ad alto potenziale OD (già clonate, `nodejs.csv` e bonus non-Node da `E2EGit_e2e.db`) |
| **07** | [07_guida_esecuzione_portatile_8gb.md](./07_guida_esecuzione_portatile_8gb.md) | Guida pratica per eseguire batterie Docker leggere su portatile (i5 / 8 GB RAM) |
| **08** | [08_appunti_ricevimenti.md](./08_appunti_ricevimenti.md) | Storico degli appunti e delle decisioni prese nei ricevimenti con i relatori |
| **09** | [09_analisi_critica_miglioramenti_e_prossimi_passi.md](./09_analisi_critica_miglioramenti_e_prossimi_passi.md) | Stato aggiornato a 61 repo, diagnosi critica (perché pochi OD, audit 14 repo senza `app_start_cmd`), miglioramenti implementati nella pipeline, nuovi approcci (`SELF_REPEAT`, Intra-file, CD) e piano operativo dettagliato (Step 0 → Step 5) |
| **10** | [10_stato_completo_progetto_100pct.md](./10_stato_completo_progetto_100pct.md) | **Documento Master Completo al 100% (16/12/2026):** storia, scelte strategiche, tassonomia (letteratura + 8 classi operative), metodologia Fasi 1–4 & RQ1–RQ4, architettura e mappa dei 15 script, inventario 61 repo + Docker live, risultati `ddmin` (`gladys`, `opensumi`, `n8n` in corso), registro completo di 13 bug/errori risolti e aperti, conclusioni scientifiche, estensioni e checklist operativa |
