# Analisi Repository Node.js ad Avvio Rapido e Auto-Avvianti

> Documento basato sulla scansione automatica di tutte le **282 repository** censite in [nodejs.csv](./nodejs.csv), incrociate per Playwright con gli intervalli di stabilità RQ3 di [intervalli_playwright_70.txt](./playwright/intervalli_playwright_70.txt).
>
> **Obiettivo:** individuare le repository che partono **da sole** usando solo file e script già presenti al loro interno, con comandi standard velocissimi e senza dover inventare comandi custom di build o orchestrazioni complesse.

---

## 1. Come deve partire una repository "in modo istantaneo" (senza inventare comandi)

Per evitare di dover scrivere a mano comandi di build complessi (es. `lerna run build`), variabili d'ambiente ad hoc o script di avvio server in background, una repository Node.js **auto-avviante e veloce** deve soddisfare **5 criteri oggettivi**, verificabili dai soli file già presenti nel repository:

### 1.1 Auto-avvio dell'applicazione integrato nei file della repo (zero `app_start_cmd` custom)
- **Playwright — blocco `webServer` in `playwright.config.{ts,js,mjs}`:**
  ```ts
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:...',
    reuseExistingServer: !process.env.CI,
  }
  ```
  Quando si lancia il comando Playwright già presente nella repo (es. `npm run e2e` o `npx playwright test`), Playwright **avvia automaticamente il server, attende che la porta su `localhost` risponda, esegue i test e termina il processo** al termine.
- **Cypress / Playwright — `start-server-and-test` in `package.json`:**
  Uno script già pronto nella root del tipo:
  ```json
  "e2e": "start-server-and-test start http://localhost:3000 test:e2e"
  ```
  fa lo stesso lavoro con un solo comando standard.
- **Puppeteer — `server` in `jest-puppeteer.config.js` (`jest-dev-server`):**
  Avvia e chiude automaticamente il dev server quando si lancia `npm test`.

### 1.2 Nessuna build pesante (o compilazione on-the-fly in 1–3 secondi)
- La repo usa un server di sviluppo leggero o istantaneo (**Vite**, **esbuild**, **`@web/dev-server`**, **`http-server` / `serve`**).
- Non richiede build multi-pacchetto lente (`lerna`, `turbo`, `nx`, `next build`, `gatsby build`) né toolchain non-Node (Go, Rust/Cargo, Java/Maven, Python, PHP, Electron packaging).

### 1.3 Struttura lineare e 2 soli comandi standard dalla root
- Lockfile standard nella root (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`) → un solo comando di installazione riproducibile (`npm ci`, `yarn install --frozen-lockfile`, `pnpm install --frozen-lockfile`).
- Script E2E già definito in `package.json` → un solo comando di esecuzione test (`npm run e2e`, `npm run test:e2e`, `npx playwright test`, ecc.).

### 1.4 Completamente autocontenuta su `localhost`
- `baseURL` locale (`http://localhost:...` o `http://127.0.0.1:...`).
- Nessun database esterno (PostgreSQL, MongoDB, Redis, MySQL), nessun clone di un secondo repository per il backend, nessun segreto/API key reale obbligatoria.

### 1.5 Attenzione ai `Dockerfile` e `docker-compose` già presenti nelle repo
- La grande maggioranza dei `Dockerfile` nella root dei progetti Node.js è pensata per il **deploy in produzione** (senza browser Playwright/Cypress) e non è usabile così com'è per i test E2E.
- I file `docker-compose.test.yml` / `docker-compose.e2e.yml` trovati nel dataset (10 repo: `umami`, `infisical`, `strapi`, `activepieces`, `workadventure`, `polis`, `aleph`, ecc.) servono quasi sempre ad avviare **stack pesanti multi-container con DB e backend**, quindi **non** sono né rapidi né semplici.
- Unica eccezione rilevata con ambiente Docker dedicato ai test Playwright già incluso: **`ianstormtaylor/slate`** (`playwright/docker/Dockerfile` + `playwright/docker/run-tests.sh`).

---

## 2. Sintesi della scansione su `nodejs.csv`

| Metrica | Valore |
|---|---:|
| Repository totali in `nodejs.csv` | **282** |
| Repository raggiungibili su GitHub (`HEAD`) | **255** |
| Con `package.json` nella root | **252** |
| Single-repo pure Node.js (no monorepo, no Go/Rust/Python/PHP/Java) | **59** |
| Con `webServer` attivo in `playwright.config.*` (root o `e2e/`) | **13** |
| Con `start-server-and-test` in `package.json` | **10** |
| Con `docker-compose.test.yml` / `docker-compose.e2e.yml` | **10** *(tutti stack DB/pesanti)* |

Distribuzione per framework nel CSV: **140** solo Playwright, **99** solo Cypress, **14** solo Puppeteer, **13** solo Selenium, **11** Playwright+Cypress, **3** Playwright+Puppeteer, **2** Cypress+Puppeteer.

---

## 3. Top Repository **Playwright** (priorità Ricevimento 4)

### 3.1 Tier 1 — Auto-avvianti e velocissime (Zero build custom)

#### 1. `arnog/mathlive` — **Consigliata #1**
- **URL:** https://github.com/arnog/mathlive
- **Statistiche CSV:** 1.163 stelle | 38 test | 5 file di test | TypeScript / TS
- **Intervalli RQ3 (`intervalli_playwright_70.txt`):**
  - Intervallo #1: `Commit 257 (2023-07-04) -> Commit 404 (2023-11-19)` — **147 commit** (138 giorni, 3/4 file stabili)
  - Intervallo #2: `Commit 449 (2023-12-01) -> Commit 580 (2024-03-01)` — **131 commit** (90 giorni, 3/4 file stabili)
  - Intervallo #3: `Commit 581 (2024-03-21) -> Commit 704 (2024-10-15)` — **123 commit** (208 giorni, 3/4 file stabili)
- **File già presenti nella repo:**
  - `package-lock.json` in root (single-repo puro Node, zero monorepo, zero DB)
  - `playwright.config.ts` in root con `webServer`:
    ```ts
    webServer: { command: 'npm run start', url: 'http://127.0.0.1:9029', reuseExistingServer: true }
    ```
  - `scripts/start.js` usa **esbuild** per compilare e servire la libreria + le pagine HTML di test in **< 1 secondo**.
- **Comandi nativi (2 comandi standard):**
  ```bash
  npm ci
  npx playwright test
  ```

#### 2. `klembot/twinejs` — **Ultra-rapida per testare la pipeline**
- **URL:** https://github.com/klembot/twinejs
- **Statistiche CSV:** 1.741 stelle | 6 test | 1 file di test | TypeScript / TS
- **Intervalli RQ3:**
  - Intervallo #1: `Commit 66 (2023-10-12) -> Commit 118 (2024-02-29)` — **52 commit** (139 giorni, 1/1 stabile)
  - Intervallo #2: `Commit 20 (2023-01-07) -> Commit 65 (2023-10-07)` — **45 commit** (273 giorni, 1/1 stabile)
- **File già presenti nella repo:**
  - `package-lock.json` in root (single-repo puro Node)
  - `playwright.config.ts` in root con `webServer`:
    ```ts
    webServer: { command: 'npm run start', port: 5173 }
    ```
  - `package.json`: `"start": "vite"`, `"e2e": "playwright test"`.
- **Nota importante:** anche se il progetto include `electron` nelle dipendenze per il packaging desktop, **i test Playwright girano direttamente sulla web app servita da Vite** (< 1s, zero build richiesta).
- **Comandi nativi:**
  ```bash
  npm ci
  npm run e2e
  ```

#### 3. `mkosir/react-parallax-tilt`
- **URL:** https://github.com/mkosir/react-parallax-tilt
- **Statistiche CSV:** 901 stelle | 7 test | 2 file di test | TypeScript / TS
- **Intervalli RQ3:**
  - Intervallo #1: `Commit 135 (2024-02-12) -> Commit 174 (2024-03-29)` — **39 commit** (45 giorni, 2/2 stabili)
- **File già presenti nella repo:**
  - `package-lock.json` in root (single-repo puro Node, zero DB/backend)
  - `playwright.config.ts` in root con `webServer`:
    ```ts
    webServer: { command: 'npm run start', url: 'http://localhost:9009' }
    ```
  - `package.json`: `"start": "npm run storybook"` (Storybook con Vite), `"test:e2e": "playwright test"`.
- **Comandi nativi:**
  ```bash
  npm ci
  npm run test:e2e
  ```

#### 4. `floating-ui/floating-ui` — **Ricca di test e finestre RQ3 lunghe**
- **URL:** https://github.com/floating-ui/floating-ui
- **Statistiche CSV:** 28.315 stelle | 65 test | 10 file di test | TypeScript / TS
- **Intervalli RQ3:**
  - Intervallo #1: `Commit 183 (2022-04-22) -> Commit 510 (2022-12-31)` — **327 commit** (253 giorni, 5/7 stabili)
  - Intervallo #2: `Commit 604 (2023-02-05) -> Commit 926 (2023-11-25)` — **322 commit** (292 giorni, 7/9 stabili)
  - Intervallo #3: `Commit 927 (2023-11-25) -> Commit 1174 (2024-10-16)` — **247 commit** (326 giorni, 7/9 stabili)
- **File già presenti nella repo:**
  - `pnpm-lock.yaml` in root (piccolo monorepo pnpm puro frontend, zero DB)
  - `packages/dom/playwright.config.ts` con `webServer`:
    ```ts
    webServer: { command: 'pnpm run dev', port: 1234, reuseExistingServer: !process.env.CI }
    ```
  - In `packages/dom/package.json`: `"dev": "vite"`, `"playwright": "playwright test ./test/functional"`.
- **Comandi nativi:**
  ```bash
  pnpm install --frozen-lockfile
  pnpm --filter @floating-ui/dom playwright
  # oppure dalla root: pnpm playwright
  ```

#### 5. `xtermjs/xterm.js` — **Già tra le 18 cartelle selezionate**
- **URL:** https://github.com/xtermjs/xterm.js
- **Statistiche CSV:** 16.506 stelle | 177 test | 5 file di test | TypeScript / TS
- **Intervalli RQ3:**
  - Intervallo #1: `Commit 2992 (2023-11-01) -> Commit 3137 (2024-04-08)` — **145 commit** (158 giorni, 4/5 stabili)
  - Intervallo #2: `Commit 2861 (2023-09-07) -> Commit 2991 (2023-11-01)` — **130 commit** (54 giorni, 3/4 stabili)
  - Intervallo #3: `Commit 3231 (2024-07-07) -> Commit 3332 (2024-10-05)` — **101 commit** (90 giorni, 4/5 stabili)
- **File già presenti nella repo:**
  - `package-lock.json` in root
  - `test/playwright/playwright.config.ts` con `webServer`:
    ```ts
    webServer: { command: 'npm start', port: 3000, reuseExistingServer: !process.env.CI }
    ```
  - `package.json`: `"setup": "npm run esbuild"` (~1–2s), `"test-integration-chromium": "node ./bin/test_integration.js --workers=75% \"--project=Chromium\""`.
- **Comandi nativi:**
  ```bash
  npm ci
  npm run setup
  npm run test-integration-chromium
  ```

#### 6. `nasa/openmct` — **Già tra le 18 cartelle selezionate**
- **URL:** https://github.com/nasa/openmct
- **Statistiche CSV:** 11.253 stelle | 27 test | 3 file di test | JavaScript / JS
- **Intervalli RQ3:**
  - Intervallo #1: `Commit 172 (2022-11-07) -> Commit 308 (2023-03-02)` — **136 commit** (114 giorni, 2/2 stabili)
  - Intervallo #2: `Commit 429 (2023-05-18) -> Commit 555 (2023-09-18)` — **126 commit** (122 giorni, 2/2 stabili)
  - Intervallo #3: `Commit 66 (2022-07-25) -> Commit 171 (2022-11-07)` — **105 commit** (105 giorni, 2/2 stabili)
- **File già presenti nella repo:**
  - `package-lock.json` in root, zero DB/backend
  - `e2e/playwright-ci.config.js` e `e2e/playwright-local.config.js` con `webServer`:
    ```js
    webServer: { command: 'npm run start:coverage', url: 'http://localhost:8080/#', reuseExistingServer: true }
    ```
  - `package.json` root: `"test:e2e": "npm test --workspace e2e"`.
- **Comandi nativi:**
  ```bash
  npm ci
  npm run test:e2e
  ```
  *(Nota: usa Webpack dev server on-the-fly, leggermente più lento di Vite/esbuild ma completamente automatico e senza step di build separato.)*

---

### 3.2 Tier 2 — Auto-avvianti con piccoli compromessi

| Repository | Test (file) | Intervallo RQ3 #1 | Avvio nativo | Compromesso / Attenzione |
|---|---:|---|---|---|
| **[ng-bootstrap/ng-bootstrap](https://github.com/ng-bootstrap/ng-bootstrap)** | 31 (9f) | 506 commit *(RQ3 traccia 1/9 file)* | `e2e-app/playwright.config.ts` ha `webServer: { command: 'yarn e2e-app:serve -c playwright', url: 'http://localhost:4200/#' }`. Comandi: `yarn install --frozen-lockfile` → `yarn ngb:e2e` | Single-repo puro Node e zero DB, ma Angular (`ng serve`) impiega ~15–30s ad avviarsi. |
| **[patternfly/patternfly-elements](https://github.com/patternfly/patternfly-elements)** | 62 (31f) | **446 commit** (562g, 20/20 stabili) | `playwright.config.ts` ha `webServer: { command: 'npx @web/dev-server --config ./docs/demo/web-dev-server.demo.config.js', port: 8080 }` | `@web/dev-server` è istantaneo (zero-bundle), **ma** nel config `webServer` è `undefined` se `CI=true` (in Docker non va impostato `CI=true`). |
| **[nhn/tui.calendar](https://github.com/nhn/tui.calendar)** | 91 (19f) | **160 commit** (20g, 12/17 stabili) | `playwright.config.ts` in root ha `webServer` (Storybook live su porta 6006 se `CI` non è settato; `http-server` su `storybook-static` se `CI=true`). Comandi: `npm ci` → `npm run test:playwright:local` | Molti test (91), ma ha workspaces e uno script `prepare` con `ts-patch` / `build:date`. |
| **[microsoftgraph/microsoft-graph-explorer-v4](https://github.com/microsoftgraph/microsoft-graph-explorer-v4)** | 54 (7f) | **62 commit** (245g, 5/7 stabili) | Single-repo puro Node con `start-server-and-test`: `"test-playwright": "start-server-and-test start-server http://127.0.0.1:3000 test-ui"` | Richiede `PLAYWRIGHT_TESTS_BASE_URL=http://127.0.0.1:3000` e il config usa `channel: 'chrome'` / `'msedge'`; verificare che i test non dipendano da API live Microsoft Graph. |
| **[ianstormtaylor/slate](https://github.com/ianstormtaylor/slate)** | 35 (22f) | **150 commit** (279g, 17/21 stabili) | Include **già** `playwright/docker/Dockerfile` + `playwright/docker/run-tests.sh` (`yarn test:integration-docker`) | Usa Next.js + Yarn PnP (più lento di Vite/esbuild), ma ha l'ambiente Docker per Playwright già pronto nella repo. |

---

## 4. Top Repository **Cypress** e **Puppeteer** in `nodejs.csv`

Anche se il focus del Ricevimento 4 è su Playwright, ecco le migliori repository auto-avvianti o ultra-rapide trovate tra gli altri framework presenti nel CSV:

| Repository | Framework (CSV) | Test (file) | Meccanismo di avvio già presente | Note |
|---|---|---:|---|---|
| **[allegro/turnilo](https://github.com/allegro/turnilo)** | Cypress | 185 (16f) | Single-repo puro Node con **`start-server-and-test`**: `"e2e": "start-server-and-test start:examples http://localhost:9090/health/ready e2e:test"` | Serve `npm run build` standard una volta, poi `npm run e2e` avvia il server con dati di esempio locali e lancia Cypress (zero DB). |
| **[laststance/react-typescript-todomvc-2022](https://github.com/laststance/react-typescript-todomvc-2022)** | Cypress | 16 (9f) | Single-repo puro Node **Vite**: `"start": "vite"`, `"cypress:run": "cypress run"` | Minuscola e istantanea (Vite < 1s, zero build), ma non ha `start-server-and-test` cablato in un solo comando (serve `pnpm start` + `pnpm cypress:run`). |
| **[react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form)** | Cypress *(su HEAD: Playwright)* | 89 (37f) | Su `HEAD` ha `playwright.config.ts` con `webServer: { command: 'pnpm start', url: 'http://localhost:3000' }` e `"e2e": "playwright test"` | Nel dataset 2024 usava Cypress, oggi è migrata a Playwright con `webServer` nativo. |
| **[svg-edit/svgedit](https://github.com/svg-edit/svgedit)** | Cypress *(su HEAD: Playwright)* | 237 (35f) | Pure Vite, script `node scripts/run-e2e.mjs` già pronto che orchestra gli E2E automaticamente | 237 test, build Vite molto rapida, zero backend. |
| **[adaptlearning/adapt_framework](https://github.com/adaptlearning/adapt_framework)** | Cypress | 4 (3f) | Single-repo puro Node: `npm test` lancia `node ./test.js`, che avvia il server su `localhost:9001`, attende e lancia Cypress | Pochi test (4), ma completamente self-contained con un solo comando. |
| **[ghiscoding/angular-slickgrid](https://github.com/ghiscoding/angular-slickgrid)** | Cypress | 658 (35f) | Single-repo puro Node (`yarn start` + `yarn cypress:ci`) | Già validata in precedenza con successo in [cypress/angular-slickgrid](./cypress/angular-slickgrid). |
| **[alphagov/govuk-frontend](https://github.com/alphagov/govuk-frontend)** | Puppeteer | 31 (2f) | `jest-puppeteer.config.js` con `server: devServerOptions` (`jest-dev-server`) → `npm test` avvia e ferma il server da solo | Pura libreria frontend, zero DB/backend. |

---

## 5. Repository da scartare subito ("finte facili")

Durante la scansione sono emerse diverse categorie che **sembrano** pronte (perché hanno `docker-compose.test.yml` o `webServer`), ma in realtà sono lente o complesse:

- **Stack full-stack con `docker-compose.test.yml` / `docker-compose.e2e.yml`:** `umami-software/umami`, `Infisical/infisical`, `strapi/strapi`, `activepieces/activepieces`, `workadventure/workadventure`, `compdemocracy/polis`, `alephdata/aleph`, `immich-app/immich`, `freecodecamp/freecodecamp` (richiedono database esterni, broker o container multipli).
- **App desktop Electron pure:** `rancher-sandbox/rancher-desktop`, `kubeshop/monokle`, `tagspaces/tagspaces`, `nordicsemiconductor/pc-nrfconnect-launcher`, `internxt/drive-desktop`, `microsoft/azuredatastudio` (richiedono build Electron + X11/Xvfb).
- **Repo con backend separato o multi-linguaggio:** `podkrepi-bg/frontend` (clona repo backend esterno), `headlamp-k8s/headlamp` (backend Go), `master-co/css` (oggi usa Bun + Rust WASM e ha 0 file tracciati in RQ3).

---

## 6. Verifica obbligatoria prima di scrivere il `Dockerfile` a $t_0$

Questa scansione ha analizzato il branch `HEAD` attuale su GitHub. Poiché le finestre di commit RQ3 risalgono tipicamente al **2022–2024**, prima di configurare il singolo `Dockerfile` a $t_0$ su una delle repo consigliate (es. `arnog/mathlive`, `klembot/twinejs`, `xtermjs/xterm.js`, `floating-ui/floating-ui`), seguire il Passo 2 di [NJS_PWguida_controllo_repo.md](./playwright/NJS_PWguida_controllo_repo.md):

```bash
git -C repo show <SHA_T0>:package.json
git -C repo show <SHA_T0>:playwright.config.ts
```

per confermare che il blocco `webServer`, lo script E2E e il lockfile siano già presenti nello stesso modo al commit iniziale $t_0$ dell'intervallo scelto.
