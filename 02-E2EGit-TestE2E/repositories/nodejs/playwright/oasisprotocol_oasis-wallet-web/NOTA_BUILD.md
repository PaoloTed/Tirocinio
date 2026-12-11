# Nota Build — `oasisprotocol_oasis-wallet-web`

- **Commit $t_0$:** `338485e1c15ab6b9cdd74503fd940c29abef71bd`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-oasis-wallet`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=338485e1c15ab6b9cdd74503fd940c29abef71bd \
  -f repositories/nodejs/playwright/oasisprotocol_oasis-wallet-web/docker/Dockerfile \
  -t e2e-oasis-wallet .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Variabili d'ambiente:** `REACT_APP_E2E_TEST=1`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn install --frozen-lockfile && yarn --cwd playwright install --frozen-lockfile
  ```
- **Build (`build_cmd`):**
  ```bash
  REACT_APP_E2E_TEST=1 yarn build && REACT_APP_E2E_TEST=1 yarn build:ext
  ```
