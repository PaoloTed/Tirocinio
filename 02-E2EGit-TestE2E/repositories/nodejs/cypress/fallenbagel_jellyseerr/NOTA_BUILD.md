# Nota Build — `fallenbagel_jellyseerr`

- **Framework:** Cypress (`12.7.0`)
- **Commit $t_0$:** `530be4272cce1b0d74d7f4156b8d794cda6ea03f`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-jellyseerr`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=530be4272cce1b0d74d7f4156b8d794cda6ea03f \
  -f repositories/nodejs/cypress/fallenbagel_jellyseerr/docker/Dockerfile \
  -t e2e-jellyseerr .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-jellyseerr repositories/nodejs/cypress/fallenbagel_jellyseerr/results 3
```
