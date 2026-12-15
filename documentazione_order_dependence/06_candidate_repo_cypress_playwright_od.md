# Repository Candidate Cypress e Playwright ad Alto Potenziale Order-Dependent (OD)

> **Data:** 15 dicembre 2026  
> **Fonti incrociate:** `02-E2EGit-TestE2E/results/risultati_globali.csv`, `02-E2EGit-TestE2E/repositories/nodejs/nodejs.csv`, `02-E2EGit-TestE2E/repositories/nodejs/playwright/intervalli_playwright_70.txt`, `data/IST2025_Zenodo/E2EGit_e2e.db`, `data/IST2025_Zenodo/RQ3/commit-analysis/`.

---

## 1. Criterio di Selezione (Cosa Genera OD Reali nei Test E2E)

Dall'analisi delle **54+ repository già eseguite** (`risultati_globali.csv` e audit in `05_audit_od_tempi_e_falsi_positivi.md`) emerge un pattern netto:
- Le **librerie UI stateless** (Storybook, componenti frontend puri senza persistenza) producono quasi sempre **0 OD** (es. 20/23 Cypress e 21/31 Playwright).
- Gli **OD autentici** (es. `gladysassistant/gladys` con 9 OD confermati via `ddmin`, `n8n-io/n8n`, `nocodb/nocodb`, `strapi/strapi`, `jupyterlab/jupyterlab`, `workadventure/workadventure`) emergono quasi esclusivamente in **applicazioni stateful / full-stack** dove i test condividono almeno una di queste risorse:
  1. **Database persistente** (SQLite, PostgreSQL, MongoDB, Redis) con operazioni CRUD tra test/spec senza reset completo.
  2. **Filesystem / workspace condiviso** (file caricati, progetti, librerie, notebook).
  3. **Stato applicativo real-time in memoria** sul server (stanze, sessioni, utenti, permessi).
  4. **Storage persistente del browser** (`localStorage`, `IndexedDB`, cookie di sessione) se non azzerato tra test.

Tutte le repository elencate di seguito **non sono ancora state completate** in `risultati_globali.csv` e **sono presenti in `RQ3/commit-analysis`** (idonee anche per la Fase 3 di bisezione storica).

---

## 2. Priorità Immediata: Repository Già Clonate nel Workspace ma Non Completate

Queste 5 repository hanno già la cartella in `02-E2EGit-TestE2E/repositories/nodejs/` ma mancano dai risultati finali:

| Framework | Repository | Stato attuale nel workspace | Test (file) | Potenziale OD e motivo |
|---|---|---|---:|---|
| **Cypress** | **`huridocs/uwazi`** | Già clonata in `repositories/nodejs/cypress/huridocs_uwazi` (manca `docker/`) | 288 (23f) | **Molto alto** — Web app documentale stateful con DB e CRUD su entità/template/utenti |
| **Cypress** | **`lightdash/lightdash`** | Già clonata in `repositories/nodejs/cypress/lightdash_lightdash` (manca `docker/`) | 267 (31f) | **Molto alto** — Piattaforma BI full-stack con PostgreSQL (progetti, dashboard, query persistenti) |
| **Playwright** | **`nasa/openmct`** | Immagine `e2e-openmct` già buildata e smoke test OK (`NOTE.md`) | 64 file | **Medio-Alto** — Telemetry UI con persistenza client-side (`localStorage`/tree view/layout) |
| **Playwright** | **`shieldbattery/shieldbattery`** | Cartella `docker/` già presente (`NOTA_BUILD.md`) | — | **Alto** — Stack full-stack PostgreSQL + Redis |
| **Playwright** | **`altair-graphql/altair`** | Clonata il 15 dic (`docker/` presente) | — | **Medio** — Client GraphQL con collezioni/workspace/tab salvati in IndexedDB/`localStorage` |

---

## 3. Nuove Repository **Cypress** da `nodejs.csv` (Alto Potenziale OD)

Tutte mai eseguite, presenti in `nodejs.csv` e in `RQ3/commit-analysis`:

| Priorità | Repository | Test (file) | Stelle | Stack e stato condiviso | Difficoltà Docker | Note operative |
|---|---|---:|---:|---|---|---|
| **Alta ⭐** | **[advplyr/audiobookshelf](https://github.com/advplyr/audiobookshelf)** | 42 (4f) | 5.034 | Server self-hosted Node.js + **SQLite (`sequelize` + `sqlite3`)** + librerie su disco | **Bassa** *(single-container)* | Profilo quasi identico a `gladysassistant/gladys` (9 OD confermati); ha `docker-compose.yml` |
| **Alta ⭐** | **[dyc3/opentogethertube](https://github.com/dyc3/opentogethertube)** | 48 (9f) | 366 | App collaborativa real-time (stanze video condivise, playlist, stato server) | **Bassa-Media** | Script `start:e2e` / `test:e2e` già in `package.json` + `docker-compose.yml` |
| **Alta ⭐** | **[freecodecamp/chapter](https://github.com/freecodecamp/chapter)** | 93 (20f) | 1.909 | Gestione eventi full-stack (PostgreSQL, CRUD capitoli/eventi/utenti/RSVP) | **Media** *(PG)* | Archiviata ma congelata su $t_0$ perfetto per RQ3; `cypress:run` in root + `docker-compose.yml` |
| **Media** | **[mitre/heimdall2](https://github.com/mitre/heimdall2)** | 24 (6f) | 191 | Server enterprise security reports (upload file, utenti, gruppi, API key, PG) | **Media** *(PG)* | Script `cypress-test` / `test:ui` in root + `docker-compose.yml` |
| **Media** | **[HumanSignal/label-studio](https://github.com/HumanSignal/label-studio)** | 193 (19f) | 16.147 | Data labeling stateful (progetti, task, annotazioni condivise) | **Medio-Alta** | Suite ampia (193 test), richiede backend Python/Django |
| **Media** | **[padloc/padloc](https://github.com/padloc/padloc)** | 11 (4f) | 2.517 | Password manager full-stack (vault, utenti, org) | **Media** | Pochi test ma molto stateful; `test:e2e` + `docker-compose.yml` |
| **Bassa** | **[misskey-dev/misskey](https://github.com/misskey-dev/misskey)** | 17 (3f) | 9.391 | Microblogging Fediverse (PostgreSQL + Redis) | **Alta** | Script `e2e` presente, ma stack pesante per soli 17 test |

---

## 4. Nuove Repository **Playwright** da `nodejs.csv` (Alto Potenziale OD)

Tutte mai eseguite, presenti in `nodejs.csv`, in `RQ3/commit-analysis` e in `intervalli_playwright_70.txt`:

| Priorità | Repository | Test (file) | Stelle | Stack e stato condiviso | Difficoltà Docker | Note operative |
|---|---|---:|---:|---|---|---|
| **Alta ⭐** | **[novuhq/novu](https://github.com/novuhq/novu)** | 52 (4f) | 32.289 | Piattaforma notifiche full-stack (MongoDB + Redis, CRUD workflow/template/subscriber) | **Medio-Alta** | Già prevista in `03_piano_operativo_cose_da_fare.md`; profilo simile a `n8n`/`nocodb` |
| **Alta ⭐** | **[parabolinc/parabol](https://github.com/parabolinc/parabol)** | 24 (3f) | 1.829 | Web app collaborativa real-time per retrospettive agile (PostgreSQL + Redis) | **Media** | Dipendenze `pg` + `ioredis` in root; stato condiviso di team/meeting/task |
| **Alta ⭐** | **[sanity-io/sanity](https://github.com/sanity-io/sanity)** | 26 (14f) | 4.868 | Headless CMS real-time (14 file Playwright) | **Media** | Profilo simile a `strapi`; script `e2e:build`/`e2e:cleanup` già presenti |
| **Media** | **[bigcapitalhq/bigcapital](https://github.com/bigcapitalhq/bigcapital)** | 13 (3f) | 2.027 | Gestionale contabilità full-stack (fatture, spese, conti interdipendenti su DB) | **Media** | Pochi test ma 100% CRUD contabile; `test:e2e` + `docker-compose.yml` |
| **Media** | **[nhost/nhost](https://github.com/nhost/nhost)** | 47 (20f) | 7.468 | Backend-as-a-Service (PostgreSQL + Hasura + Auth + Storage) | **Alta** | 20 file Playwright, stack multi-servizio |
| **Bassa** | **[rocketchat/rocket.chat](https://github.com/rocketchat/rocket.chat)** | 303 (39f) | 38.611 | Chat collaborativa full-stack (MongoDB, canali/messaggi/permessi) | **Alta** | Enorme potenziale OD (303 test), ma build/stack molto pesanti |
| **Bassa** | **[epam/ketcher](https://github.com/epam/ketcher)** | 2.154 (169f) | 417 | Editor molecolare ricco di stato canvas/UI (senza DB esterno) | **Bassa-Media** | Suite enorme (169 file): utile solo eseguendo un subset stabile |

---

## 5. Bonus: Repository Non-Node.js da `E2EGit_e2e.db` con Suite Cypress/Playwright JS/TS

Se si vuole estendere lo studio oltre `nodejs.csv` (come già fatto con `flipt-io/flipt` in Go), nel database `E2EGit_e2e.db` sono presenti applicazioni backend **altamente stateful** con test Cypress/Playwright e copertura `RQ3`:

| Framework | Repository | Linguaggio | Test (file) | Stelle | Stato condiviso / Perché interessante |
|---|---|---|---:|---:|---|
| **Cypress** | **`openrefine/openrefine`** ⭐ | Java | 261 (83f) | 10.408 | Data wrangling con workspace persistente su disco; **single-container** Java facile da avviare |
| **Cypress + Playwright** | **`target/goalert`** ⭐ | Go | 189 (22f CY / 11f PW) | 2.049 | Incident management stateful con PostgreSQL (ha sia Cypress che Playwright!) |
| **Cypress** | **`casbin/casdoor`** | Go | 22 (19f) | 8.010 | Piattaforma IAM/OAuth/utenti/org su DB |
| **Cypress** | **`zitadel/zitadel`** | Go | 97 (14f) | 6.618 | Identity & Access Management stateful |
| **Playwright** | **`paperless-ngx/paperless-ngx`** | Python/Django | 29 (5f) | 16.259 | Gestionale documentale con SQLite/PostgreSQL |
| **Cypress** | **`zammad/zammad`** | Ruby | 145 (23f) | 4.028 | Helpdesk ticketing stateful (ticket, utenti, gruppi) |

---

## 6. Ordine Consigliato per i Prossimi Tentativi

1. **Rendimento rapido su Cypress (single-container / DB leggero):** `advplyr/audiobookshelf` (SQLite) e `dyc3/opentogethertube`, poi `freecodecamp/chapter` e le due già clonate (`huridocs/uwazi`, `lightdash/lightdash`).
2. **Rendimento alto su Playwright:** `parabolinc/parabol` e `novuhq/novu` (più chiusura di `nasa/openmct` già buildata).
3. **Se si apre ai non-Node:** `openrefine/openrefine` (Cypress, 261 test, single-container su filesystem) e `target/goalert`.
