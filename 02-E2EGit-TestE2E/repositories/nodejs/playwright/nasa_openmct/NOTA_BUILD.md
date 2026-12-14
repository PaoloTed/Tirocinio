# Nota Build — `nasa_openmct`

- **Commit $t_0$:** `a3fb84ad4386b7349af1410b667eb58605b7ae3d`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.42.1-jammy`
- **Tag immagine Docker:** `e2e-openmct`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=a3fb84ad4386b7349af1410b667eb58605b7ae3d \
  -f repositories/nodejs/playwright/nasa_openmct/docker/Dockerfile \
  -t e2e-openmct .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-openmct repositories/nodejs/playwright/nasa_openmct/results 3
```

## 3. Note tecniche

- Suite stabile Open MCT (`playwright-ci.config.js --project=chrome`, esclude `@unstable|@couchdb|@generatedata`, senza `maxFailures` limit).
