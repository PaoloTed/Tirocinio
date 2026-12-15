# Piano Operativo e Lista Cose da Fare (TODO) — Divisione PC Fisso vs Laptop

> Documento operativo aggiornato allo stato attuale del workspace (`54` repository completate con batteria d'ordine: `31` Playwright + `23` Cypress).
> Riferimenti: [roadmap.md](./roadmap.md), [ordine_esecuzione_e_dipendenze_test_e2e.md](../idee/ordine_esecuzione_e_dipendenze_test_e2e.md), [repo_avvio_rapido_nodejs.md](../02-E2EGit-TestE2E/repositories/nodejs/repo_avvio_rapido_nodejs.md), [guida_portatile_i5_8gb.md](../docs/guida_portatile_i5_8gb.md).

---

## 1. Riepilogo Stato Attuale

| Framework | Repo completate | Test unici | Clean | Always Fail | NOD Flaky | OD Victim | OD Brittle | **Totale OD** | **Repo con ≥ 1 OD** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | **31** | 4.525 | 3.588 | 397 | 27 | 43 | 8 | **51 (1,13%)** | **11 / 31 (35,5%)** |
| **Cypress** | **23** | 2.905 | 2.752 | 51 | 8 | 23 | 4 | **27 (0,93%)** | **3 / 23 (13,0%)** |
| **Totale** | **54** | **7.430** | **6.340** | **448** | **35** | **66** | **12** | **78 (1,05%)** | **14 / 54 (25,9%)** |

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
- [x] **`baptistearno_typebot.io`** *(✅ Completata — 7 run, 130 test: 49 CLEAN, 81 ALWAYS_FAIL, 0 NOD_FLAKY, 0 OD)*
- [x] **`nocodb_nocodb`** *(✅ Completata — 26 run incl. 19 `ISOLATED`, 158 test: 33 CLEAN, 1 ALWAYS_FAIL, 3 NOD_FLAKY, **25 OD_VICTIM + 2 OD_BRITTLE = 27 OD [17,09%]** — miglior risultato del dataset!)*
- [x] **`jupyterlab_jupyterlab`** *(✅ Completata — 13 run incl. 6 `ISOLATED`, 435 test: 198 CLEAN, 214 ALWAYS_FAIL [203 screenshot diff], 14 NOD_FLAKY, **4 OD_VICTIM + 2 OD_BRITTLE = 6 OD [1,38%]**)*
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
| [x] | **[primer/react](https://github.com/primer/react)** | 415 (60f) | 2.909 | **Completata** (`e421f320`, 60 file tema `light` `@aat`, 7 run, 413 `CLEAN`, 2 `OTHER`/skip, 0 OD). |
| [x] | **[mui/material-ui](https://github.com/mui/material-ui)** | 23 (6f) | 91.285 | **Completata** (`e1d94d5c`, `test/e2e-website` su `docs:dev`, 10 run incl. 3 `ISOLATED`, 23 test: 17 `CLEAN`, 3 `ALWAYS_FAIL`, **2 `OD_VICTIM` + 1 `OD_BRITTLE` = 3 OD [13,04%]**). |
| [x] | **[master-co/css](https://github.com/master-co/css)** | 7 (5f) | 1.725 | **Completata** (`4157fb2f`, `packages/runtime` chromium, 7 run, 7/7 `CLEAN`, 0 OD). |
| [ ] | **[epam/ketcher](https://github.com/epam/ketcher)** | 2.154 (169f) | 417 | Suite enorme (169 file): eventualmente eseguire su un subset stabile o in background. |

### C. Nuove Cypress pesanti / stateful (sceglierne 2–3 per bilanciare Cypress)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Fisso |
|---|---|---:|---:|---|
| [x] | **[tooljet/tooljet](https://github.com/tooljet/tooljet)** | 210 (59f) | 26.304 | ✅ Completata (7 run su 20 file `platform`, 31 test: 7 CLEAN, 24 ALWAYS_FAIL, 0 OD). |
| [ ] | **[lightdash/lightdash](https://github.com/lightdash/lightdash)** | 267 (31f) | 3.341 | BI web app full-stack con PostgreSQL e 31 file Cypress. |
| [ ] | **[huridocs/uwazi](https://github.com/huridocs/uwazi)** | 288 (23f) | 206 | Web app documentale stateful con DB e 288 test Cypress. |
| [x] | **[owncast/owncast](https://github.com/owncast/owncast)** | 58 (14f) | 8.829 | ✅ Completata (7 run, 23 test offline, 23 CLEAN, 0 OD). |

---

## 4. Lavoro assegnato al 💻 Laptop (i5 11ª gen + 8 GB RAM)

### A. Chiudere la Playwright leggera già configurata (1 repo)
- [ ] **`nasa_openmct`** *(Priorità alta — immagine `e2e-openmct` già buildata, single-container senza DB, 64 file)*
  - Su laptop usare parallelismo `1` o `2` (invece di `3`) per restare comodi negli 8 GB RAM. Vedi [NOTE.md](../02-E2EGit-TestE2E/repositories/nodejs/playwright/nasa_openmct/NOTE.md).

### B. Nuove Playwright leggere / frontend (sceglierne 2–3)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [x] | **[xyflow/xyflow](https://github.com/xyflow/xyflow)** | 124 (15f) | 20.615 | **Completata** (`2c590b90`, React Playwright, 7 run, 40/40 `CLEAN`, 0 OD). |
| [x] | **[valor-software/ngx-bootstrap](https://github.com/valor-software/ngx-bootstrap)** | 84 (6f) | 5.515 | **Completata** (`5b0fc2e5`, 7 run, 84/84 `CLEAN`, 0 OD). |
| [x] | **[carbon-design-system/carbon](https://github.com/carbon-design-system/carbon)** | 61 (17f) | 7.433 | **Completata** (`203c3b9f`, subset 17 componenti tema `white`, 7 run, 61/61 `CLEAN`, 0 OD). |
| [x] | **[fabricjs/fabric.js](https://github.com/fabricjs/fabric.js)** | 20 (11f) | 27.279 | **Completata** (`2953be4c`, 8 run incl. 1 `ISOLATED`, 20 test: 17 `CLEAN`, 1 `ALWAYS_FAIL`, **1 `OD_BRITTLE`** [5,00%], 1 `OTHER`). |
| [x] | **[klembot/twinejs](https://github.com/klembot/twinejs)** | 6 (1f) | 1.741 | **Completata** (`55ca65db`, 7 run, 6/6 `CLEAN`, 0 OD). |
| [x] | **[mkosir/react-parallax-tilt](https://github.com/mkosir/react-parallax-tilt)** | 9 (3f) | 901 | **Completata** (`0ec95fb9`, 7 run, 9/9 `CLEAN`, 0 OD). |
| [~] | **[microsoftgraph/microsoft-graph-explorer-v4](https://github.com/microsoftgraph/microsoft-graph-explorer-v4)** | 54 (7f) | 194 | **NonFunz** (`b99029eb`, 64 `toMatchSnapshot()` solo `-win32.png` + URL esterni live MS/GitHub). |

### C. Nuove Cypress leggere / frontend (sceglierne 3–4 — Priorità Alta)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [x] | **[ghiscoding/angular-slickgrid](https://github.com/ghiscoding/angular-slickgrid)** | 658 (35f) | — | **Completata** (`5d8d1156`, 7 run, 696 test: 694 `CLEAN`, 2 `OTHER`/skip, 0 OD). |
| [x] | **[allegro/turnilo](https://github.com/allegro/turnilo)** | 185 (16f) | 694 | **Completata** (`baf83840`, 7 run, 183/183 `CLEAN`, 0 OD). |
| [x] | **[swagger-api/swagger-ui](https://github.com/swagger-api/swagger-ui)** | 306 (85f) | 25.418 | **Completata** (`c0a1ca44`, 7 run, 474 test: 471 `CLEAN`, 3 `OTHER`/skip, 0 OD). |
| [x] | **[milkdown/milkdown](https://github.com/milkdown/milkdown)** | 89 (12f) | 8.243 | **Completata** (`a1262cfa`, 7 run, 89/89 `CLEAN`, 0 OD). |
| [x] | **[bcakmakoglu/vue-flow](https://github.com/bcakmakoglu/vue-flow)** | 108 (37f) | 2.727 | **Completata** (`a90010b5`, 8 run incl. 1 `ISOLATED`, 108 test: 105 `CLEAN`, 2 `ALWAYS_FAIL`, **1 `OD_VICTIM`** [0,93%]). |
| [x] | **[react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form)** | 89 (37f) | 39.234 | **Completata** (`79964dc6`, Cypress a $t_0$, 7 run, 88/88 `CLEAN`, 0 OD). |
| [x] | **[laststance/react-typescript-todomvc-2022](https://github.com/laststance/react-typescript-todomvc-2022)** | 16 (9f) | — | **Completata** (`171ce174`, 7 run, 16/16 `CLEAN`, 0 OD). |
| [x] | **[svg-edit/svgedit](https://github.com/svg-edit/svgedit)** | 236 (36f) | — | **Completata** (`29216f4f`, da `repo_avvio_rapido_nodejs.md`, 7 run, 235 `CLEAN`, 1 `OTHER`/skip, 0 OD). |
| [x] | **[adaptlearning/adapt_framework](https://github.com/adaptlearning/adapt_framework)** | 29 (16f) | — | **Completata** (`94cf5c59`, da `repo_avvio_rapido_nodejs.md`, 7 run, 29/29 `CLEAN`, 0 OD). |
| [x] | **[shepherd-pro/shepherd](https://github.com/shepherd-pro/shepherd)** | 35 (6f) | — | **Completata** (`a6e31b45`, da `nodejs.csv`, 7 run, 35/35 `CLEAN`, 0 OD). |
| [x] | **[graphql/graphiql](https://github.com/graphql/graphiql)** | 58 (12f) | — | **Completata** (`c500e825`, da `nodejs.csv`, 7 run, 54 `CLEAN`, 4 `OTHER`/skip, 0 OD). |
| [x] | **[vue-styleguidist/vue-styleguidist](https://github.com/vue-styleguidist/vue-styleguidist)** | 39 (3f) | — | **Completata** (`6158668d`, da `nodejs.csv`, 7 run, 39/39 `CLEAN`, 0 OD). |
| [x] | **[verdaccio/verdaccio](https://github.com/verdaccio/verdaccio)** | 18 (3f) | — | **Completata** (`717fe79f`, da `nodejs.csv`, 7 run, 18/18 `CLEAN`, 0 OD). |
| [x] | **[webpack/webpack.js.org](https://github.com/webpack/webpack.js.org)** | 17 (8f) | 2.142 | **Completata** (`f71118f2`, da `nodejs.csv`, 7 run, 17/17 `CLEAN`, 0 OD). |
| [x] | **[rx-angular/rx-angular](https://github.com/rx-angular/rx-angular)** | 64 (3f) | 1.832 | **Completata** (`bb585460`, da `nodejs.csv`, Cypress component, 7 run, 63 `CLEAN`, 1 `OTHER`/skip, 0 OD). |
| [x] | **[bpatrik/pigallery2](https://github.com/bpatrik/pigallery2)** | 29 (6f) | 1.613 | **Completata** (`fafab0db`, da `nodejs.csv`, Node/SQLite + Angular, 7 run, 17 `CLEAN`, 12 `OTHER`/skip, 0 OD). |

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
