# Nota Build — `nocodb_nocodb`

- **Commit $t_0$:** `65797c01c6b32ddef7bec4f4aaf29ca2fd9b9b97`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.38.0-jammy`
- **Tag immagine Docker:** `e2e-nocodb`
- **Altre note:** vedi anche `NOTE.md` (stato e comando di rilancio della batteria).

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=65797c01c6b32ddef7bec4f4aaf29ca2fd9b9b97 \
  -f repositories/nodejs/playwright/nocodb_nocodb/docker/Dockerfile \
  -t e2e-nocodb .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - `npm install -g pnpm@8`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  sed -i '/^use-node-version/d' .npmrc && \
  pnpm bootstrap && \
  cd /app/tests/playwright && PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium
  ```
- **Build (`build_cmd`):**
  ```bash
  cd /app/packages/nc-gui && NODE_OPTIONS="--max-old-space-size=8192" pnpm run build
  ```
