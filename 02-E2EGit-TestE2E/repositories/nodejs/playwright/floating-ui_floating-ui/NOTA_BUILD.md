# Nota Build — `floating-ui_floating-ui`

- **Commit $t_0$:** `25bba7d2d7a4366ab94964680b09ab3c83fc513b`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-floating-ui`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=25bba7d2d7a4366ab94964680b09ab3c83fc513b \
  -f repositories/nodejs/playwright/floating-ui_floating-ui/docker/Dockerfile \
  -t e2e-floating-ui .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-floating-ui repositories/nodejs/playwright/floating-ui_floating-ui/results 3
```

## 3. Note tecniche

- Monorepo pnpm + Vite (`packages/dom`, porta 1234). `pnpm build` compila i pacchetti workspace prima dei test funzionali.
