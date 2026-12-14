# Piano Operativo e Lista Cose da Fare (TODO) — Divisione PC Fisso vs Laptop

> Documento operativo aggiornato allo stato attuale del workspace (`24` repository completate con batteria d'ordine: `19` Playwright + `5` Cypress).
> Riferimenti: [roadmap.md](./roadmap.md), [ordine_esecuzione_e_dipendenze_test_e2e.md](../idee/ordine_esecuzione_e_dipendenze_test_e2e.md), [repo_avvio_rapido_nodejs.md](../02-E2EGit-TestE2E/repositories/nodejs/repo_avvio_rapido_nodejs.md), [guida_portatile_i5_8gb.md](../docs/guida_portatile_i5_8gb.md).

---

## 1. Riepilogo Stato Attuale

| Framework | Repo completate | Test unici | Clean | Always Fail | NOD Flaky | OD Victim | OD Brittle | **Totale OD** | **Repo con ≥ 1 OD** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Playwright** | **19** | 3.137 | 2.654 | 97 | 10 | 12 | 2 | **14 (0,45%)** | **7 / 19 (36,8%)** |
| **Cypress** | **5** | 672 | 569 | 25 | 8 | 22 | 4 | **26 (3,87%)** | **2 / 5 (40,0%)** |
| **Totale** | **24** | **3.809** | **3.223** | **122** | **18** | **34** | **6** | **40 (1,05%)** | **9 / 24 (37,5%)** |

**Target consigliato per la Fase 1 (Detection):** arrivare a **30–35 repository complessive** (circa **22–26 Playwright** + **10–12 Cypress**), restando su **Playwright e Cypress** (85% del dataset Node.js; Puppeteer/Selenium hanno troppo poche repo idonee in `nodejs.csv` e richiederebbero nuovi runner/reporter dedicati).

---

## 2. Profilo Hardware e Criterio di Suddivisione

| Macchina | Specifiche | Cosa fa | Regole operative |
|---|---|---|---|
| **🖥️ PC Fisso** | AMD Ryzen 7 5800X (8C/16T), **16 GB RAM** + 15 GB swap | Repo **pesanti / full-stack / stateful** (DB PostgreSQL/Redis/SQLite, monorepo Turborepo/Nx, build > 4 GB RAM, batterie lunghe), Delta Debugging su repo pesanti (`n8n`, `strapi`, `workadventure`) e bisezione commit. | Può usare `parallel=2..3` nei container Docker. |
| **💻 Laptop** | Intel Core i5 11ª gen, **8 GB RAM** | Repo **leggere / single-container / frontend puro** (Vite, esbuild, Storybook, zero DB esterni), Delta Debugging su repo leggere (`gladys`, `slate`, `graphweaver`, `jupyterlite`), script Python di aggregazione RQ1/RQ2 e reportistica. | **1 repo alla volta**, `--workers=1`, chiudere browser/IDE pesanti, `docker system prune -af` ogni 2–3 repo. |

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

### D. Fasi 2–4 sul PC Fisso (repo pesanti)
- [ ] **Delta Debugging (`ddmin`)** sui test OD delle repo pesanti: `n8n-io_n8n` (17 OD), `workadventure_workadventure` (4 OD), `strapi_strapi` (3 OD), `eclipse-theia_theia` (3 OD), `opensumi_core` (1 OD).
- [ ] **Bisezione sui commit (RQ3)** sulle coppie $(P, V)$ / $(S, B)$ trovate (richiede rebuild/checkout rapidi su più commit: molto più veloce sui 16 thread del Fisso).

---

## 4. Lavoro assegnato al 💻 Laptop (i5 11ª gen + 8 GB RAM)

### A. Chiudere la Playwright leggera già configurata (1 repo)
- [ ] **`nasa_openmct`** *(Priorità alta — immagine `e2e-openmct` già buildata, single-container senza DB, 64 file)*
  - Su laptop usare parallelismo `1` o `2` (invece di `3`) per restare comodi negli 8 GB RAM. Vedi [NOTE.md](../02-E2EGit-TestE2E/repositories/nodejs/playwright/nasa_openmct/NOTE.md).

### B. Nuove Playwright leggere / frontend (sceglierne 2–3)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [ ] | **[xyflow/xyflow](https://github.com/xyflow/xyflow)** | 124 (15f) | 20.615 | Libreria UI interattiva frontend pura, 124 test, zero DB. |
| [ ] | **[valor-software/ngx-bootstrap](https://github.com/valor-software/ngx-bootstrap)** | 44 (6f) | 5.515 | Componenti Angular single-container (come `ng-bootstrap`), gestibile su 8 GB. |
| [ ] | **[carbon-design-system/carbon](https://github.com/carbon-design-system/carbon)** | 71 (18f) | 7.433 | Design system frontend puro, 18 file Playwright, zero DB. |
| [ ] | **[fabricjs/fabric.js](https://github.com/fabricjs/fabric.js)** | 11 (8f) | 27.279 | Libreria Canvas 2D leggera, 8 file di test, build rapida. |
| [ ] | **[klembot/twinejs](https://github.com/klembot/twinejs)** | 6 (1f) | 1.741 | Tier 1 (`webServer` Vite nativo, zero build, istantanea). |
| [ ] | **[mkosir/react-parallax-tilt](https://github.com/mkosir/react-parallax-tilt)** | 7 (2f) | 901 | Tier 1 (`webServer` Storybook/Vite, zero DB). |
| [ ] | **[microsoftgraph/microsoft-graph-explorer-v4](https://github.com/microsoftgraph/microsoft-graph-explorer-v4)** | 54 (7f) | 194 | Single-repo Node con `start-server-and-test` (verificare che non dipenda da API live). |

### C. Nuove Cypress leggere / frontend (sceglierne 3–4 — Priorità Alta)

| Stato | Repository | Test (file) | Stelle | Motivo assegnazione al Laptop |
|---|---|---:|---:|---|
| [ ] | **[ghiscoding/angular-slickgrid](https://github.com/ghiscoding/angular-slickgrid)** | 658 (35f) | — | Single-container Angular già presente in `cypress/` (manca solo `Dockerfile`/`config.json` per batteria ordine). |
| [ ] | **[allegro/turnilo](https://github.com/allegro/turnilo)** | 185 (16f) | 694 | Single-repo puro Node con `start-server-and-test` e dati locali, zero DB. |
| [ ] | **[swagger-api/swagger-ui](https://github.com/swagger-api/swagger-ui)** | 306 (85f) | 25.418 | Web app frontend pura, nessun backend/DB, suite Cypress ampia. |
| [ ] | **[milkdown/milkdown](https://github.com/milkdown/milkdown)** | 89 (12f) | 8.243 | Editor Markdown frontend (simile a `slate`/`quill`), basso consumo RAM. |
| [ ] | **[bcakmakoglu/vue-flow](https://github.com/bcakmakoglu/vue-flow)** | 108 (37f) | 2.727 | Libreria UI Vue frontend pura, 37 file Cypress, zero DB. |
| [ ] | **[react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form)** | 89 (37f) | 39.234 | Frontend puro (verificare al commit `t0` se usa Cypress o Playwright). |
| [ ] | **[laststance/react-typescript-todomvc-2022](https://github.com/laststance/react-typescript-todomvc-2022)** | 16 (9f) | — | Piccola app Vite istantanea, ideale per test rapidissimi su 8 GB. |

### D. Fasi 2–4 sul Laptop (repo leggere + analisi dati & scrittura)
- [ ] **Delta Debugging (`ddmin`)** sui test OD delle repo leggere: `gladysassistant_gladys` (9 OD), `ianstormtaylor_slate` (1 OD), `exogee-technology_graphweaver` (1 OD), `jupyterlite_jupyterlite` (1 OD).
- [ ] **Script di aggregazione globale (RQ1 & RQ2):** generare `risultati_globali.csv` unendo tutti gli `order_summary.txt` e `order_runs.csv` (confronto Playwright vs Cypress, efficacia strategie `REVERSE` vs `RANDOM` vs `ISOLATED`).
- [ ] **Analisi statistica RQ3:** correlazione di Spearman ($\rho$) / Mann–Whitney U tra lunghezza finestre di commit e probabilità di fallimento/dipendenza.
- [ ] **Fase 4 (Separazione/Fix) + Stesura report/presentazione:** applicare i fix di isolamento su 2–3 repo pilota leggere, validare il passaggio a `CLEAN` e preparare tabelle, grafici e testo finale.

---

## 5. Piano minimo consigliato per chiudere la Fase 1 a 34 Repo

Per raggiungere rapidamente un dataset bilanciato (**22 Playwright + 12 Cypress = 34 repo**) lavorando in parallelo:

- **🖥️ PC Fisso (+5 repo):**
  1. `baptistearno_typebot.io` *(PW — già pronta)*
  2. `nocodb_nocodb` *(PW — già pronta)*
  3. `tooljet/tooljet` *(CY — stateful)*
  4. `lightdash/lightdash` *(CY — stateful)*
  5. `huridocs/uwazi` o `novuhq/novu` *(CY o PW — stateful)*
- **💻 Laptop (+5 repo):**
  1. `nasa_openmct` *(PW — già pronta)*
  2. `ghiscoding/angular-slickgrid` *(CY — frontend)*
  3. `allegro/turnilo` *(CY — frontend)*
  4. `swagger-api/swagger-ui` *(CY — frontend)*
  5. `milkdown/milkdown` o `xyflow/xyflow` *(CY o PW — frontend)*

Una volta chiuse queste 10 repo in parallelo (5 + 5), fermare l'espansione della Fase 1 e passare subito alle **Fasi 2, 3 e 4** (Delta Debugging, bisezione commit, separazione e report finale).
