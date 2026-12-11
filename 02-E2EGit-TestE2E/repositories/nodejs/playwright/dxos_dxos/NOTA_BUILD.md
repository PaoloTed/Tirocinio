# Nota Build — `dxos_dxos`

- **Commit $t_0$:** `1ada56e1267f33f81433fbc19d807fcd33870e0d`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.42.1-jammy`
- **Tag immagine Docker:** `e2e-dxos`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=1ada56e1267f33f81433fbc19d807fcd33870e0d \
  -f repositories/nodejs/playwright/dxos_dxos/docker/Dockerfile \
  -t e2e-dxos .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - Pacchetti di sistema: `build-essential python3 libx11-dev libxtst-dev libpng-dev`
  - `npm install -g pnpm@8`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  pnpm install --frozen-lockfile
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=6144" pnpm nx run composer-app:bundle
  ```
