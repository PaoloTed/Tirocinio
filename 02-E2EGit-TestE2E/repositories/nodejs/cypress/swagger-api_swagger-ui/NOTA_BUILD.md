# Nota Build — `swagger-api_swagger-ui`

- **Framework:** Cypress (`13.13.0`)
- **Commit $t_0$:** `c0a1ca441b9662611fb68e879bc1911a7fac2994`
- **Immagine base:** `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`
- **Tag immagine Docker:** `e2e-swagger-ui`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=c0a1ca441b9662611fb68e879bc1911a7fac2994 \
  -f repositories/nodejs/cypress/swagger-api_swagger-ui/docker/Dockerfile \
  -t e2e-swagger-ui .
```

## 2. Esecuzione batteria Order-Dependence

```bash
E2E_NO_KONSOLE=1 python3 scripts/interfaccia/run_battery_docker.py e2e-swagger-ui repositories/nodejs/cypress/swagger-api_swagger-ui/results 2
```
