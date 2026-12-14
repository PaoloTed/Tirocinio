# Nota Build — `tldraw_tldraw`

- **Commit $t_0$:** `408a26911447c37a3c3be033ffdff336d9c3573e`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-tldraw`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=408a26911447c37a3c3be033ffdff336d9c3573e \
  -f repositories/nodejs/playwright/tldraw_tldraw/docker/Dockerfile \
  -t e2e-tldraw .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-tldraw repositories/nodejs/playwright/tldraw_tldraw/results 3
```

## 3. Note tecniche

- Node 20.11.0 + Yarn 4 (`nodeLinker: node-modules`). `yarn dev` avvia `apps/examples` con Vite su porta 5420.
