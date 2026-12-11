# Nota Build — `payloadcms_payloadNonFunz`

- **Commit $t_0$:** `916923071a2c28077326bfd2059d1665ef47e94f`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-payload`
- **Stato:** cartella marcata `NonFunz` (`payloadcms_payloadNonFunz`).

## 1. Build immagine Docker

> **Nota sui percorsi:** la cartella è stata rinominata in `payloadcms_payloadNonFunz`, mentre le istruzioni `COPY` dentro `docker/Dockerfile` puntano ancora a `repositories/nodejs/playwright/payloadcms_payload/...`. Per rilanciare la build occorre rinominare la cartella in `payloadcms_payload` oppure aggiornare i percorsi `COPY` nel `Dockerfile`.

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=916923071a2c28077326bfd2059d1665ef47e94f \
  -f repositories/nodejs/playwright/payloadcms_payloadNonFunz/docker/Dockerfile \
  -t e2e-payload .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - `npm install -g pnpm@8`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  sed -i 's/0\.20\.14-1f2c838/0.20.14/g' packages/db-postgres/package.json && \
  pnpm install --no-frozen-lockfile && \
  PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=4096" pnpm build
  ```
