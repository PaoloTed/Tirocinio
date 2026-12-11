# Nota Build — `exogee-technology_graphweaver`

- **Commit $t_0$:** `bba86f63ac271e97516d9acd6f2caab6a550ea0c`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.42.1-jammy`
- **Tag immagine Docker:** `e2e-graphweaver`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=bba86f63ac271e97516d9acd6f2caab6a550ea0c \
  -f repositories/nodejs/playwright/exogee-technology_graphweaver/docker/Dockerfile \
  -t e2e-graphweaver .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - `npm install -g pnpm@8.6.9`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  cd /app/src && pnpm i && \
  cd /app/src/packages/end-to-end && PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium
  ```
- **Build (`build_cmd`):**
  ```bash
  cd /app/src && pnpm build && \
  cd /app/src/packages/end-to-end && pnpm import-database-sqlite
  ```
