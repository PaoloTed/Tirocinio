# Nota Build — `eclipse-theia_theia`

- **Commit $t_0$:** `52ac2a4855874fbf4661f591c3c72f8b28e24e99`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.41.2-jammy`
- **Tag immagine Docker:** `e2e-theia`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=52ac2a4855874fbf4661f591c3c72f8b28e24e99 \
  -f repositories/nodejs/playwright/eclipse-theia_theia/docker/Dockerfile \
  -t e2e-theia .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - Pacchetti di sistema: `build-essential pkg-config libx11-dev libxkbfile-dev libsecret-1-dev`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn --skip-integrity-check --network-timeout 100000
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=4096" yarn browser build && \
  yarn --cwd examples/playwright clean && \
  yarn --cwd examples/playwright tsc --incremental
  ```
