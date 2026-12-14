# Nota Build — `ghiscoding_angular-slickgrid`

- **Framework:** Cypress
- **Commit $t_0$:** `5d8d115651f209579be3a536cd8406ec830bb708` (`v8.9.0`)
- **Immagine base:** `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`
- **Tag immagine Docker:** `e2e-angular-slickgrid`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=5d8d115651f209579be3a536cd8406ec830bb708 \
  -f repositories/nodejs/cypress/angular-slickgrid/docker/Dockerfile \
  -t e2e-angular-slickgrid .
```

## 2. Esecuzione batteria Order-Dependence

```bash
E2E_NO_KONSOLE=1 python3 scripts/interfaccia/run_battery_docker.py e2e-angular-slickgrid repositories/nodejs/cypress/angular-slickgrid/results 2
```
