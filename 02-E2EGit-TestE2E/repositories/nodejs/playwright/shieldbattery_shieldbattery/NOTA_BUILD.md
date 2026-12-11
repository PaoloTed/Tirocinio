# Nota Build — `shieldbattery_shieldbattery`

- **Commit $t_0$:** `d1be5510ec40fff449f4bbdfa60bffeb6a3fb68c`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.41.2-jammy`
- **Tag immagine Docker:** `e2e-shieldbattery`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=d1be5510ec40fff449f4bbdfa60bffeb6a3fb68c \
  -f repositories/nodejs/playwright/shieldbattery_shieldbattery/docker/Dockerfile \
  -t e2e-shieldbattery .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - Pacchetti di sistema: `build-essential python3`
  - `npm install -g pnpm@8`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  pnpm install --frozen-lockfile && PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium
  ```
- **Build (`build_cmd`):** nessuna build separata nel container test; per eseguire i test sono necessari i servizi di `integration/docker-compose.yml` (PostgreSQL, Redis, app-server raggiungibile su `http://localhost:5527`).
