# Nota Build — `opensumi_core`

- **Commit $t_0$:** `6e1d394b9fc6e035399cd5c34d901df268adfaed`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-opensumi`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=6e1d394b9fc6e035399cd5c34d901df268adfaed \
  -f repositories/nodejs/playwright/opensumi_core/docker/Dockerfile \
  -t e2e-opensumi .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - Pacchetti di sistema: `build-essential python3 pkg-config libsecret-1-dev`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn install --immutable
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=6144" yarn run init && \
  (timeout 120 yarn run download-extension || true) && \
  yarn run rebuild:node && \
  yarn --cwd tools/playwright tsc --build ../../configs/ts/references/tsconfig.playwright.json
  ```
