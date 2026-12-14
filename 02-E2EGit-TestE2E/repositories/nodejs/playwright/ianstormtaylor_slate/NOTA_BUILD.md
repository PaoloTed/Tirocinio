# Nota Build — `ianstormtaylor_slate`

- **Commit $t_0$:** `e71e6ce2473a62b807104b1f2ea7bb2b1b5c6135`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.39.0-jammy`
- **Tag immagine Docker:** `e2e-slate`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=e71e6ce2473a62b807104b1f2ea7bb2b1b5c6135 \
  -f repositories/nodejs/playwright/ianstormtaylor_slate/docker/Dockerfile \
  -t e2e-slate .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-slate repositories/nodejs/playwright/ianstormtaylor_slate/results 3
```

## 3. Note tecniche

- Yarn 4.0.2 (`.yarn/releases/yarn-4.0.2.cjs`) + Next.js dev server (`yarn serve` su porta 3000) dopo `yarn build:rollup`.
