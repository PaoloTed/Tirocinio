# Guida Pratica: Come Controllare e Configurare una Repository Node.js + Playwright

> Questa guida raccoglie **tutto ciò che devi controllare** (in ordine esatto, quali file aprire, quali comandi lanciare e quali guide `.md` consultare) prima di configurare `Dockerfile` e `config.json` per una nuova repository ed eseguire i test tramite `menu.py`.

---

## Indice dei file di riferimento nel progetto

| File | A cosa ti serve |
|---|---|
| [nodejs.csv](../nodejs.csv) | Elenco delle repository Node.js classificate per framework, stelle, commit e numero di test |
| [intervalli_playwright_70.txt](./intervalli_playwright_70.txt) | Intervalli di commit $[C_a, C_b]$ dove $\ge 70\%$ dei test Playwright non cambia |
| [scripts/interfaccia/menu.py](../../scripts/interfaccia/menu.py) | Menu interattivo nel container per checkout, reset a $t_0$ ed esecuzione test Playwright (salva `.json`) |
| [scripts/interfaccia/analizza_risultati.py](../../scripts/interfaccia/analizza_risultati.py) | Genera i file `.txt` riassuntivi (totale, OK, falliti, flaky, skippati + nomi falliti) dai report `.json` |
| [tryghost_koenig/docker/README.md](./tryghost_koenig/docker/README.md) | Comandi pronti `docker build`, `docker run` (con cache condivisa `playwright-browsers/`) e pulizia |
| [docs/guida_dockerfile_manuali.md](../../../docs/guida_dockerfile_manuali.md) | Istruzioni Playwright nei `Dockerfile`, immagini `mcr.microsoft.com/playwright` e debug container |
| [docs/guida_comandi_git.md](../../../docs/guida_comandi_git.md) | Comandi Git per ispezionare commit, tag, branch e fare pulizia |
| [docs/guida_studio_tirocinio.md](../../../docs/guida_studio_tirocinio.md) | Spiegazione approfondita di Docker, Git, Node/CI, Playwright, Python e statistica |
| [roadmap/roadmap.md](../../../roadmap/roadmap.md) | Stato generale del progetto |

---

## Passo 0 — Scegliere la repository dai file del dataset

1. Apri [nodejs.csv](../nodejs.csv):
   * **Preferisci** le repository con solo **`Playwright`** (non multi-framework come `Playwright+Cypress` o `Puppeteer`).
   * All'inizio evita i giganti enormi (es. `vscode`, `fluentui`, `rocket.chat`) perché compilano troppo lentamente: parti da repo medie con **5–50 file di test**.
2. Apri [intervalli_playwright_70.txt](./intervalli_playwright_70.txt) e cerca la repo scelta:
   * Annota **`Commit Ca`** ($t_0$) e **`Commit Cb`** ($t_{end}$) dell'`Intervallo #1` (con le **date** esatte).
   * Controlla la durata in commit: intervalli tra **50 e 600 commit** sono ottimi per testare facilmente.

---

## Passo 1 — Clonare e ricavare gli SHA reali di $t_0$ e $t_{end}$

1. **Clonazione in `02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner>_<nome_repo>/repo`:**
   * Usa [clona_repository.sh](../../scripts/git_versioni/clona_repository.sh) passando `nodejs/playwright` come sottocartella:
     ```bash
     bash 02-E2EGit-TestE2E/scripts/git_versioni/clona_repository.sh <owner/repo> nodejs/playwright
     ```
   * Per lavorare dentro Docker **senza dipendere dalla rete ad ogni `checkout`**, puoi scaricare i blob completi se hai usato un partial clone:
     ```bash
     git -C 02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner>_<nome_repo>/repo fetch --refetch
     ```
2. **Tradurre `Commit Ca` e `Commit Cb` in SHA Git reali:**
   * I numeri `Commit 2251` di `intervalli_playwright_70.txt` sono gli indici delle colonne del file `data/IST2025_Zenodo/RQ3/commit-analysis/<owner_repo>/*_only_gui.xlsx` (basati sui commit **non-merge**).
   * Genera il file `<owner>_<repo>_sha_commit_da:<Ca>_a:<Cb>.txt` usando [trova_intervallo_sha_commit.sh](../../scripts/git_versioni/trova_intervallo_sha_commit.sh):
     ```bash
     bash 02-E2EGit-TestE2E/scripts/git_versioni/trova_intervallo_sha_commit.sh \
       02-E2EGit-TestE2E/repositories/nodejs/playwright/<owner>_<repo>/repo \
       data/IST2025_Zenodo/RQ3/commit-analysis/<owner_repo> \
       <Ca> <Cb>
     ```

---

## Passo 2 — Ispezione completa al commit $t_0$ (senza modificare file)

Puoi ispezionare la repository al commit `<SHA_T0>` in due modi equivalenti:
* **Dal browser su GitHub:** sostituisci `main` nell'URL con lo SHA di $t_0$, ad esempio `https://github.com/<owner>/<repo>/tree/<SHA_T0>`.
* **Dal terminale (senza fare checkout):** lancia questo comando per vedere tutti i file di configurazione esistenti esattamente al commit `<SHA_T0>`:

```bash
git -C repo ls-tree -r --name-only <SHA_T0> | grep -E 'playwright\.config|package\.json$|lock|pnpm-workspace|\.nvmrc|\.node-version|\.github/workflows|Dockerfile|docker-compose|\.env'
```

Poi apri e controlla **tutti e 7 questi punti** usando `git -C repo show <SHA_T0>:<percorso_file>`:

### 1. `.github/workflows/*.yml` *(Il file più importante)*
Cerca il workflow che esegue i test E2E / Playwright e controlla:
* **`actions/checkout`:** verifica se clona **un altro repository esterno** (`repository: ...` diverso dal repo attuale) $\rightarrow$ se sì, è un forte segnale per **scartare** la repo (vedi `podkrepi-frontend`).
* **`actions/setup-node`:** annota `node-version` (es. `16`, `18`, `20`).
* **`services:` o `docker compose`:** controlla se richiede database/servizi esterni pesanti (PostgreSQL, Redis, Elasticsearch, Stripe webhook).
* **Pacchetti di sistema (`apt-get`):** controlla se installa librerie o font extra (es. `msttcorefonts`).
* **Variabili `env:` e `secrets.`:** se servono chiavi segrete reali (`API_KEY`, OAuth) senza fallback mock, i test falliranno.
* **Comandi `run:`:** annota la sequenza esatta usata dagli autori per **install**, **build** e **lancio test**.

### 2. `Dockerfile` / `docker-compose.yml` già presenti nella repo
* Controlla se la repo ha già un `Dockerfile` per i test/CI o un `docker-compose` di sviluppo/test.
* *Attenzione:* spesso il `Dockerfile` nella root serve solo a deployare l'app in produzione (senza browser Playwright), quindi non basta così com'è ma ti svela comunque build, porte e variabili d'ambiente.

### 3. `package.json` (root e sottocartelle tipo `e2e/` o `packages/*/`)
* **`"workspaces"`** (o `pnpm-workspace.yaml`): ti dice se è un **monorepo** (come `tryghost/koenig`).
* **`"scripts"`:** cerca `setup`, `build`, `start`, `dev`, `pretest`, `test`, `test:e2e`.
* **`"dependencies"` / `"devDependencies"`:** capisci **in quale cartella** si trova `@playwright/test` (root o sottocartella come `e2e/` o `packages/koenig-lexical/`). Quella cartella sarà `test_workdir` in `config.json`.
* **`"engines"`, `.nvmrc`, `.node-version`:** confermano la versione di Node attesa.
* **`"packageManager"` e `"prepare"`:** se in `"prepare"` c'è `husky install`, imposta `HUSKY=0` nel `Dockerfile` per evitare errori di hook.

### 4. Lockfile (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`)
* **Quale package manager usare** (sempre in modalità bloccata per riproducibilità!):
  * `package-lock.json` $\rightarrow$ `npm ci`
  * `yarn.lock` (Yarn 1) $\rightarrow$ `yarn install --frozen-lockfile`
  * `yarn.lock` + `.yarnrc.yml` (Yarn 2/3/4) $\rightarrow$ `yarn install --immutable`
  * `pnpm-lock.yaml` $\rightarrow$ `corepack enable && pnpm install --frozen-lockfile`
* **Versione esatta `X.Y.Z` di Playwright** (ti serve per scegliere `FROM mcr.microsoft.com/playwright:vX.Y.Z-jammy`, o `-focal` se $\le$ `1.21.x`):
  ```bash
  # npm (package-lock.json)
  git -C repo show <SHA_T0>:package-lock.json | grep -A4 -E '"node_modules/(@playwright/test|playwright)"'

  # yarn (yarn.lock)
  git -C repo show <SHA_T0>:yarn.lock | grep -A3 -E '^"?(@playwright/test|playwright)@'

  # pnpm (pnpm-lock.yaml)
  git -C repo show <SHA_T0>:pnpm-lock.yaml | grep -E '(@playwright/test|playwright):' | head -n 10
  ```

### 5. `playwright.config.ts` / `.js` / `.mjs`
Controlla questi 5 campi nel file di configurazione:
* **`testDir`:** cartella dei test (per verificare che corrisponda ai file censiti in `RQ3`).
* **`baseURL`:** deve puntare a **`http://localhost:<porta>`** (se punta a un dominio pubblico esterno come `https://dev.miosito.org`, non stai testando il commit locale!).
* **`webServer`:**
  * Se **c'è** `webServer: { command: ..., url: ... }`: Playwright avvia e ferma l'app da solo (caso ideale, come `tryghost/koenig`).
  * Se **non c'è**: dovrai avviare il server dell'app prima di lanciare Playwright (direttamente nel `test_cmd` o in un wrapper).
* **`projects`:** guarda se lancia solo `chromium` o anche `firefox` / `webkit` / `chrome` (se chiede `channel: 'chrome'` o `msedge`, potrebbe servire installarli a parte).
* **`reporter`:** controlla se ha impostazioni strane che confliggono con `--reporter=list,json` passato da [menu.py](../../scripts/interfaccia/menu.py).

### 6. File `.env*` e `README.md` (o `e2e/README.md`)
* Se vedi `.env.example` / `.env.local.example`, controlla se `predev` o il workflow CI fanno `cp .env.local.example .env.local`.
* Dai un'occhiata veloce al `README.md` (soprattutto alla sezione *Testing / Contributing*) per eventuali prerequisiti tipo `yarn setup` o `lerna run build`.

### 7. Campione di 1–2 file di test (`.spec.ts` / `.test.js`)
Apri un paio di file dalla lista dei test E2E:
```bash
git -C repo show <SHA_T0>:<percorso/esempio.spec.ts>
```
Verifica che navighino sull'app locale e non dipendano da siti esterni o credenziali reali.

---

## Passo 3 — Verdetto Semaforo (tenere o scartare?)

| Stato | Criteri | Cosa fare |
|---|---|---|
| 🟢 **OK — Procedi** | Autocontenuta nella stessa repo; usa `@playwright/test` standard; `baseURL` su `localhost`; niente repo esterni né DB pesanti; build ragionevole (es. `tryghost/koenig`) | Passa al **Passo 4** |
| 🟡 **Forse — Da valutare** | Usa `playwright` con Jest/Mocha invece di `@playwright/test`, oppure ha build lenta (Next.js/monorepo grande), oppure ha un solo servizio leggero già incluso | Valuta se tenerla per dopo o adattare `test_cmd` |
| 🔴 **Scarta** | Clona un secondo repository per il backend (es. `podkrepi-bg/frontend`); richiede stack multi-container pesante; testa un sito esterno invece di `localhost`; richiede segreti privati; ha 0/1 test reali | Documenta il motivo e passa alla repo successiva |

---

## Passo 4 — Dove mettere le cose trovate (`Dockerfile`, `.dockerignore`, `config.json`)

| Cosa hai trovato al Passo 2 | File da compilare | Campo / Riga | Chi lo usa |
|---|---|---|---|
| **Versione `X.Y.Z`** di `@playwright/test` nel lockfile | `Dockerfile` | `FROM mcr.microsoft.com/playwright:v<X.Y.Z>-jammy` | `docker build` |
| **SHA di $t_0$** (`Commit Ca` in `intervalli_playwright_70.txt`) | `Dockerfile` | `ARG T0_COMMIT` + `ENV T0_COMMIT=${T0_COMMIT}` (passato con `--build-arg T0_COMMIT=...`) | `docker build` e `menu.py` (`os.environ["T0_COMMIT"]`) |
| **Hook `husky` + cache browser condivisa** | `Dockerfile` | `ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1` | `docker build` e `npx playwright install` |
| **Package manager + lockfile** (`npm` / `yarn` / `pnpm`) | `Dockerfile` + `config.json` | `RUN <install>` e `"install_cmd"` (con `&& PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install`) | `docker build` e `menu.py` (`checkout`) |
| **Build / `lerna` / `.env`** (da CI workflow e `README.md`) | `Dockerfile` + `config.json` | `RUN <build>` e `"build_cmd"` *(vuoto `""` se non serve)* | `docker build` e `menu.py` (`checkout`) |
| **Cartella** che contiene `playwright.config.*` | `config.json` | `"test_workdir": "/app/<sottocartella>"` (o `"/app"`) | `menu.py` (`run_tests`) |
| **Script E2E** (da `package.json` o CI, incluse eventuali `ENV`) | `config.json` | `"test_cmd"` (deve finire con `playwright test` così `menu.py` può aggiungere `--reporter=list,json`) | `menu.py` (`run_tests`) |
| **Cartelle pesanti / generate** (`node_modules`, `dist`, `.next`, report) | `Dockerfile.dockerignore` | Un pattern per riga (**mai** mettere `.git`!) | `docker build` |

---

### Esempio reale completo: `tryghost_koenig`

#### Parte A — Ogni singola cosa trovata → dove l'ho trovata → dove va messa

1. **Commit iniziale $t_0$ (`25bc8a51...`)**
   * **Dove l'ho trovato:** in [intervalli_playwright_70.txt](./intervalli_playwright_70.txt) (`Intervallo #1: Commit 2251 (2023-10-04)`), tradotto in SHA con [trova_intervallo_sha_commit.sh](../../scripts/git_versioni/trova_intervallo_sha_commit.sh):
     ```text
     Commit 2251 2023-10-04 11:06:53 25bc8a514eb8b080a4ed23959ac4229f18cb3cff
     ```
   * **Dove va:**
     * nel `Dockerfile` $\rightarrow$ `ARG T0_COMMIT` e `ENV T0_COMMIT=${T0_COMMIT}`
     * passato al `docker build` $\rightarrow$ `--build-arg T0_COMMIT=25bc8a514eb8b080a4ed23959ac4229f18cb3cff`

2. **Versione esatta di Playwright (`1.38.1`)**
   * **Dove l'ho trovata:** nel file **`yarn.lock`** nella root del repository (`"@playwright/test@^1.33.0": version "1.38.1"`).
   * **Dove va:** nel `Dockerfile` $\rightarrow$ `FROM mcr.microsoft.com/playwright:v1.38.1-jammy`.

3. **Package manager e comando di installazione (`yarn` v1)**
   * **Dove l'ho trovato:** nella root c'è **`yarn.lock`** senza `.yarnrc.yml` (Yarn 1) e `.github/workflows/test.yml` lancia `yarn`.
   * **Dove va:**
     * nel `Dockerfile` $\rightarrow$ `yarn install --frozen-lockfile`
     * in `config.json` $\rightarrow$ `"install_cmd": "yarn install --frozen-lockfile && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install"`

4. **Git hook `husky` da disattivare in Docker**
   * **Dove l'ho trovato:** in `package.json` (`"prepare": "husky install .github/hooks"`).
   * **Dove va:** nel `Dockerfile` $\rightarrow$ `ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1`.

5. **Struttura monorepo e comando di build (`lerna`)**
   * **Dove l'ho trovato:** in `README.md` e `package.json` (`"workspaces": ["packages/*"]`, `"setup": "yarn && lerna run build"`).
   * **Dove va:**
     * nel `Dockerfile` $\rightarrow$ `yarn lerna run build`
     * in `config.json` $\rightarrow$ `"build_cmd": "yarn lerna run build"`
     * in `Dockerfile.dockerignore` $\rightarrow$ `**/node_modules` e `**/dist`

6. **Cartella dove eseguire Playwright (`test_workdir`)**
   * **Dove l'ho trovata:** `packages/koenig-lexical/playwright.config.js`.
   * **Dove va:** in `config.json` $\rightarrow$ `"test_workdir": "/app/packages/koenig-lexical"`.

7. **Server dell'app (`webServer` già gestito da Playwright)**
   * **Dove l'ho trovato:** in `packages/koenig-lexical/playwright.config.js` (`webServer: { command: 'yarn dev:test', ... }`). Playwright avvia e ferma Vite da solo.

8. **Comando esatto dei test (`test_cmd`)**
   * **Dove l'ho trovato:** in `packages/koenig-lexical/package.json` (`"test:e2e"`).
   * **Dove va:** in `config.json` $\rightarrow$ `"test_cmd": "NODE_ENV=test NODE_OPTIONS='--experimental-specifier-resolution=node --no-warnings' VITE_TEST=true npx playwright test"`.

---

#### Parte B — I 3 file finali dentro `tryghost_koenig/docker/`

1. **[tryghost_koenig/docker/Dockerfile](./tryghost_koenig/docker/Dockerfile)**
```dockerfile
FROM mcr.microsoft.com/playwright:v1.38.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/tryghost_koenig/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --frozen-lockfile && \
    yarn lerna run build

RUN mkdir -p /opt/e2e/results/commits
COPY repositories/nodejs/playwright/tryghost_koenig/docker/config.json /opt/e2e/config.json
COPY repositories/nodejs/playwright/tryghost_koenig/tryghost_koenig_sha_commit_*.txt /opt/e2e/commits/
COPY scripts/interfaccia/menu.py /opt/e2e/menu.py

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
```

2. **[tryghost_koenig/docker/Dockerfile.dockerignore](./tryghost_koenig/docker/Dockerfile.dockerignore)**
```gitignore
# NON ignorare .git perché menu.py lo usa per il checkout dentro il container
node_modules
**/node_modules
dist
**/dist
playwright-report
test-results
results
```

3. **[tryghost_koenig/docker/config.json](./tryghost_koenig/docker/config.json)**
```json
{
  "repo_name": "tryghost_koenig",
  "install_cmd": "yarn install --frozen-lockfile && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install",
  "build_cmd": "yarn lerna run build",
  "test_workdir": "/app/packages/koenig-lexical",
  "test_cmd": "NODE_ENV=test NODE_OPTIONS='--experimental-specifier-resolution=node --no-warnings' VITE_TEST=true npx playwright test"
}
```

---

## Passo 5 — Build, avvio del container e test con `menu.py`

Tutti i comandi si lanciano dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E

# 1. Build dell'immagine passando T0_COMMIT
docker build \
  --build-arg T0_COMMIT=<SHA_T0> \
  -f repositories/nodejs/playwright/<owner>_<repo>/docker/Dockerfile \
  -t e2e-<repo>:t0 .

# 2. Avvio del container con volume risultati + cache condivisa browser Playwright
docker run -it --name e2e-<repo> --ipc=host \
  -v "$PWD/repositories/nodejs/playwright/<owner>_<repo>/results:/opt/e2e/results" \
  -v "$PWD/repositories/nodejs/playwright/playwright-browsers:/ms-playwright" \
  e2e-<repo>:t0

# 3. Dentro il container (sei già in /opt/e2e)
python3 menu.py
```

Nel menu interattivo (`menu.py`):
* **`1`** — Reset a `T0_COMMIT`
* **`2`** — Checkout di uno SHA singolo
* **`3`** — Mostra commit attuale
* **`4`** — Esegui test Playwright (opzionale: file singolo o `--workers=12`)
* **`5`** — Esegui test su un intervallo di commit da file `/opt/e2e/commits/...txt`

Alla fine, sull'host, genera i `.txt` riassuntivi dai `.json` (i `.json` sono esclusi da Git tramite `.gitignore` perché molto pesanti):

```bash
python3 scripts/interfaccia/analizza_risultati.py repositories/nodejs/playwright/<owner>_<repo>/results/commits
```

---

## Passo 6 — Gestire versioni di Playwright, Node.js e dipendenze su commit distanti

Quando scorri molti commit nel tempo dentro lo stesso container creato a $t_0$, può capitare che commit più recenti aggiornino Playwright o richiedano una versione diversa di Node.js.

### 1. Aggiornare i browser Playwright senza cancellare le vecchie versioni
Se un commit aggiorna `@playwright/test` (es. da `1.38.1` a `1.39.0`), i browser dell'immagine base non bastano più.
* Metti **`PLAYWRIGHT_SKIP_BROWSER_GC=1`** nel `Dockerfile` e in `install_cmd`: impedisce a Playwright di cancellare i browser delle versioni precedenti.
* Monta la cartella condivisa **`-v "$PWD/repositories/nodejs/playwright/playwright-browsers:/ms-playwright"`**: ogni versione di browser viene scaricata una sola volta e condivisa tra tutte le repository Playwright.
* Se servono anche librerie di sistema Linux nuove, usa `npx playwright install --with-deps`.

### 2. Cambiare versione di Node.js automaticamente nel container (`n`)
Per evitare errori di incompatibilità tra commit vecchi (es. Node 18) e recenti (es. Node 20/22), puoi installare **`n`** nel `Dockerfile`:
```dockerfile
RUN npm install -g n
```
A differenza di `nvm`, `n` funziona senza problemi anche in shell non interattive (`subprocess.run`) perché sostituisce direttamente `/usr/local/bin/node` e tiene in cache le versioni scaricate in `/usr/local/n/versions/`.

* **Caso A — La repo ha `.nvmrc`, `.node-version` o `engines.node` nel `package.json` root:**
  metti in testa a `install_cmd`:
  ```bash
  n auto || true
  ```
* **Caso B — La repo NON ha `.nvmrc` / `engines.node` (es. `tryghost/koenig`):**
  `n auto` fallirebbe con `no version found for auto`. Se la versione è dichiarata nel workflow CI (es. `.github/workflows/test.yml`), puoi estrarla direttamente in `install_cmd`.
* **Attenzione ai flag deprecati di Node:** prima di salire a Node 20+, controlla `test_cmd` — ad esempio `NODE_OPTIONS='--experimental-specifier-resolution=node'` è stato rimosso da Node 19/20 in poi.
* Se un commit dichiara solo un vincolo `engines` stretto in `package.json` ma gira comunque, puoi aggiungere `--ignore-engines` a `yarn install --frozen-lockfile`.

### 3. Warning `Browserslist: caniuse-lite is outdated` e cosa NON aggiornare
* Il messaggio `Browserslist: caniuse-lite is outdated. Please run: npx update-browserslist-db@latest` **non è un errore**, ma un semplice avviso.
* **Non eseguire `npx update-browserslist-db@latest`** (né `yarn upgrade` / `npm update`): modificherebbe il lockfile alterando le dipendenze storiche del commit e introducendo possibili *breaking changes*.
* Per silenziare il warning nei log, aggiungi `BROWSERSLIST_IGNORE_OLD_DATA=1` in `ENV` nel `Dockerfile`.
