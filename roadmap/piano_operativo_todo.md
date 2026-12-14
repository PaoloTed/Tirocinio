# Piano Operativo e Lista Cose da Fare (TODO) — Divisione PC Fisso vs Laptop

> Documento operativo aggiornato allo stato attuale del workspace (`29` repository completate con batteria d'ordine: `20` Playwright + `9` Cypress).
> Riferimenti: [roadmap.md](./roadmap.md), [ordine_esecuzione_e_dipendenze_test_e2e.md](../idee/ordine_esecuzione_e_dipendenze_test_e2e.md), [repo_avvio_rapido_nodejs.md](../02-E2EGit-TestE2E/repositories/nodejs/repo_avvio_rapido_nodejs.md), [guida_portatile_i5_8gb.md](../docs/guida_portatile_i5_8gb.md).

---

## 1. Riepilogo Stato Attuale

| Framework | Repo completate | Test unici | Clean | Always Fail | NOD Flaky | OD Victim | OD Brittle | **Totale OD** | **Repo con ≥ 1 OD** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | **20** | 3.177 | 2.694 | 97 | 10 | 12 | 2 | **14 (0,44%)** | **7 / 20 (35,0%)** |
| **Cypress** | **9** | 2.114 | 2.006 | 25 | 8 | 22 | 4 | **26 (1,23%)** | **2 / 9 (22,2%)** |
| **Totale** | **29** | **5.291** | **4.700** | **122** | **18** | **34** | **6** | **40 (0,76%)** | **9 / 29 (31,0%)** |

**Target consigliato per la Fase 1 (Detection):** arrivare a **30–35 repository complessive** (circa **22–26 Playwright** + **10–12 Cypress**), restando su **Playwright e Cypress** (85% del dataset Node.js; Puppeteer/Selenium hanno troppo poche repo idonee in `nodejs.csv` e richiederebbero nuovi runner/reporter dedicati).

---

## 2. Profilo Hardware e Criterio di Suddivisione

| Macchina | Specifiche | Cosa fa | Regole operative |
|---|---|---|---|
| **🖥️ PC Fisso** | AMD Ryzen 7 5800X (8C/16T), **16 GB RAM** + 15 GB swap | Batterie di test sulle repo **pesanti / full-stack / stateful** (DB PostgreSQL/Redis/SQLite, monorepo Turborepo/Nx, build > 4 GB RAM, suite lunghe). | Può usare `parallel=2..3` nei container Docker. |
| **💻 Laptop** | Intel Core i5 11ª gen, **8 GB RAM** | Batterie di test sulle repo **leggere / single-container / frontend puro** (Vite, esbuild, Storybook, zero DB esterni). | **1 repo alla volta**, `--workers=1`, chiudere browser/IDE pesanti, `docker system prune -af` ogni 2–3 repo. |

> **Regola d'oro per evitare conflitti Git:** le due liste qui sotto sono **disgiunte** (nessuna repo è assegnata a entrambe le macchine). Dopo ogni repo completata, fare `git pull --rebase && git add ... && git commit && git push`.

---

## 3. Lavoro assegnato al 🖥️ PC Fisso (Ryzen 7 5800X + 16 GB RAM)

### A. Chiudere le Playwright pesanti già configurate (4 repo)
- [ ] **`baptistearno_typebot.io`** *(Priorità alta — 4 GB Node + PostgreSQL + Turborepo, già 2 run `NORMAL`, 130 test)*
  - Completare `NORMAL` (se manca la 3ª) + `REVERSE` + `RANDOM` + eventuale `ISOLATED`.
- [ ] **`nocodb_nocodb`** *(Priorità alta — immagine `e2e-nocodb` già buildata, 55 file, ~3,5–4h, parallelismo 2)*
  - Ottimo candidato OD (SQLite condiviso). Vedi [NOTE.md](../02-E2EGit-TestE2E/repositories/nodejs/playwright/nocodb_nocodb/NOTE.md).
- [ ] **`jupyterlab_jupyterlab`** *(Priorità media — 4 GB Node + Python, già 3 run `NORMAL`, 435 test)*
  - Verificare il motivo degli `ALWAYS_FAIL` elevati e completare `REVERSE` + `RANDOM` + `ISOLATED`.
- [ ] **`shieldbattery_shieldbattery`** *(Priorità bassa/opzionale — PostgreSQL + Redis + pnpm)*
  - Lanciare smoke test e poi batteria completa solo se lo stack DB parte in modo pulito.

### B. Nuove Playwright pesanti / stateful (sceglierne 2–3)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Fisso |
|---|---|---:|---:|---|
| [ ] | **[novuhq/novu](https://github.com/novuhq/novu)** | 52 (4f) | 32.289 | Piattaforma full-stack con DB/queue, alto potenziale OD (già tra le 18 cartelle iniziali). |
| [ ] | **[sanity-io/sanity](https://github.com/sanity-io/sanity)** | 26 (14f) | 4.868 | Monorepo CMS headless (build pesante), 14 file di test Playwright. |
| [ ] | **[nhost/nhost](https://github.com/nhost/nhost)** | 47 (20f) | 7.468 | Backend-as-a-Service multi-servizio con 20 file Playwright. |
| [ ] | **[parabolinc/parabol](https://github.com/parabolinc/parabol)** | 24 (3f) | 1.829 | Web app collaborativa real-time con stato condiviso. |
| [ ] | **[oneuptime/oneuptime](https://github.com/oneuptime/oneuptime)** | 17 (9f) | 2.054 | Stack full-stack observability (pesante per 8 GB). |
| [ ] | **[primer/react](https://github.com/primer/react)** | 652 (58f) | 2.909 | Design system GitHub, suite molto ampia (58 file, lunga su portatile). |
| [ ] | **[epam/ketcher](https://github.com/epam/ketcher)** | 2.154 (169f) | 417 | Suite enorme (169 file): eventualmente eseguire su un subset stabile o in background. |

### C. Nuove Cypress pesanti / stateful (sceglierne 2–3 per bilanciare Cypress)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Fisso |
|---|---|---:|---:|---|
| [ ] | **[tooljet/tooljet](https://github.com/tooljet/tooljet)** | 210 (59f) | 26.304 | App low-code full-stack con DB (simile a `n8n`), altissimo potenziale OD. |
| [ ] | **[lightdash/lightdash](https://github.com/lightdash/lightdash)** | 267 (31f) | 3.341 | BI web app full-stack con PostgreSQL e 31 file Cypress. |
| [ ] | **[huridocs/uwazi](https://github.com/huridocs/uwazi)** | 288 (23f) | 206 | Web app documentale stateful con DB e 288 test Cypress. |
| [ ] | **[owncast/owncast](https://github.com/owncast/owncast)** | 58 (14f) | 8.829 | App self-hosted stateful con 14 file Cypress. |

---

## 4. Lavoro assegnato al 💻 Laptop (i5 11ª gen + 8 GB RAM)

### A. Chiudere la Playwright leggera già configurata (1 repo)
- [ ] **`nasa_openmct`** *(Priorità alta — immagine `e2e-openmct` già buildata, single-container senza DB, 64 file)*
  - Su laptop usare parallelismo `1` o `2` (invece di `3`) per restare comodi negli 8 GB RAM. Vedi [NOTE.md](../02-E2EGit-TestE2E/repositories/nodejs/playwright/nasa_openmct/NOTE.md).

### B. Nuove Playwright leggere / frontend (sceglierne 2–3)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [x] | **[xyflow/xyflow](https://github.com/xyflow/xyflow)** | 124 (15f) | 20.615 | **Completata** (`2c590b90`, React Playwright, 7 run, 40/40 `CLEAN`, 0 OD). |
| [ ] | **[valor-software/ngx-bootstrap](https://github.com/valor-software/ngx-bootstrap)** | 44 (6f) | 5.515 | Componenti Angular single-container (come `ng-bootstrap`), gestibile su 8 GB. |
| [ ] | **[carbon-design-system/carbon](https://github.com/carbon-design-system/carbon)** | 71 (18f) | 7.433 | Design system frontend puro, 18 file Playwright, zero DB. |
| [ ] | **[fabricjs/fabric.js](https://github.com/fabricjs/fabric.js)** | 11 (8f) | 27.279 | Libreria Canvas 2D leggera, 8 file di test, build rapida. |
| [ ] | **[klembot/twinejs](https://github.com/klembot/twinejs)** | 6 (1f) | 1.741 | Tier 1 (`webServer` Vite nativo, zero build, istantanea). |
| [ ] | **[mkosir/react-parallax-tilt](https://github.com/mkosir/react-parallax-tilt)** | 7 (2f) | 901 | Tier 1 (`webServer` Storybook/Vite, zero DB). |
| [ ] | **[microsoftgraph/microsoft-graph-explorer-v4](https://github.com/microsoftgraph/microsoft-graph-explorer-v4)** | 54 (7f) | 194 | Single-repo Node con `start-server-and-test` (verificare che non dipenda da API live). |

### C. Nuove Cypress leggere / frontend (sceglierne 3–4 — Priorità Alta)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [x] | **[ghiscoding/angular-slickgrid](https://github.com/ghiscoding/angular-slickgrid)** | 658 (35f) | — | **Completata** (`5d8d1156`, 7 run, 696 test: 694 `CLEAN`, 2 `OTHER`/skip, 0 OD). |
| [x] | **[allegro/turnilo](https://github.com/allegro/turnilo)** | 185 (16f) | 694 | **Completata** (`baf83840`, 7 run, 183/183 `CLEAN`, 0 OD). |
| [x] | **[swagger-api/swagger-ui](https://github.com/swagger-api/swagger-ui)** | 306 (85f) | 25.418 | **Completata** (`c0a1ca44`, 7 run, 474 test: 471 `CLEAN`, 3 `OTHER`/skip, 0 OD). |
| [x] | **[milkdown/milkdown](https://github.com/milkdown/milkdown)** | 89 (12f) | 8.243 | **Completata** (`a1262cfa`, 7 run, 89/89 `CLEAN`, 0 OD). |
| [ ] | **[bcakmakoglu/vue-flow](https://github.com/bcakmakoglu/vue-flow)** | 108 (37f) | 2.727 | Libreria UI Vue frontend pura, 37 file Cypress, zero DB. |
| [ ] | **[react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form)** | 89 (37f) | 39.234 | Frontend puro (verificare al commit `t0` se usa Cypress o Playwright). |
| [ ] | **[laststance/react-typescript-todomvc-2022](https://github.com/laststance/react-typescript-todomvc-2022)** | 16 (9f) | — | Piccola app Vite istantanea, ideale per test rapidissimi su 8 GB. |

---

## 5. Piano minimo consigliato per chiudere le batterie a 34 Repo

Per raggiungere rapidamente un dataset bilanciato (**22 Playwright + 12 Cypress = 34 repo**) lavorando in parallelo:

- **🖥️ PC Fisso (+5 repo):**
  1. `baptistearno_typebot.io` *(PW — già pronta)*
  2. `nocodb_nocodb` *(PW — già pronta)*
  3. `tooljet/tooljet` *(CY — stateful)*
  4. `lightdash/lightdash` *(CY — stateful)*
  5. `huridocs/uwazi` o `novuhq/novu` *(CY o PW — stateful)*
- **💻 Laptop (+5 repo):**
  1. `nasa_openmct` *(PW — già pronta)*
  2. ~~`ghiscoding/angular-slickgrid`~~ ✅ *(CY — 694/696 CLEAN, 2 skip)*
  3. ~~`allegro/turnilo`~~ ✅ *(CY — 183/183 CLEAN)*
  4. ~~`swagger-api/swagger-ui`~~ ✅ *(CY — 471/474 CLEAN, 3 skip)*
  5. ~~`milkdown/milkdown`~~ ✅ *(CY — 89/89 CLEAN)* + ~~`xyflow/xyflow`~~ ✅ *(PW — 40/40 CLEAN)*

---

## 6. Cose da fare DOPO aver completato tutte le batterie di test

Una volta concluse le batterie su tutte le 30–35 repository, questi sono i passi successivi da affrontare in blocco:

- [ ] **Aggregazione risultati globali (RQ1 & RQ2):** unire tutti gli `order_summary.txt` e `order_runs.csv` in un'unica tabella (`risultati_globali.csv`) per confrontare Playwright vs Cypress e l'efficacia delle strategie (`REVERSE`, `RANDOM`, `ISOLATED`).
- [ ] **Fase 2 — Delta Debugging (`ddmin`):** sui test OD trovati (es. `n8n`, `gladys`, `workadventure`, `strapi`, `theia`, ecc.), fare ricerca binaria sui test precedenti per identificare le coppie esatte **Polluter → Victim** e **State-Setter → Brittle** (`dependencies.json`).
- [ ] **Fase 3 — Bisezione sui commit (RQ3):** su un sottoinsieme delle coppie trovate, fare ricerca binaria nella storia Git eseguendo solo i 2 test della coppia per trovare il commit che ha introdotto la dipendenza e analizzare la correlazione con la lunghezza delle finestre di commit.
- [ ] **Fase 4 — Raggruppamento, separazione e report finale (RQ4):** raggruppare i test dipendenti, provare a separarli/fixarli su 2–3 repo pilota verificando che diventino `CLEAN`, e preparare tabelle, grafici e relazione finale.
