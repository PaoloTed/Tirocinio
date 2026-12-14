# Nota Build — `xyflow_xyflow`

- **Framework:** Playwright (`@playwright/test@1.45.0`)
- **Commit $t_0$:** `2c590b90787aabce42de2b4108174bdf31ad6155`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.45.0-jammy`
- **Tag immagine Docker:** `e2e-xyflow`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=2c590b90787aabce42de2b4108174bdf31ad6155 \
  -f repositories/nodejs/playwright/xyflow_xyflow/docker/Dockerfile \
  -t e2e-xyflow .
```

## 2. Esecuzione batteria Order-Dependence

```bash
E2E_NO_KONSOLE=1 python3 scripts/interfaccia/run_battery_docker.py e2e-xyflow repositories/nodejs/playwright/xyflow_xyflow/results 2
```
