# Nota Build — `marmelab_react-admin`

- **Framework:** Cypress (`^10.9.0`)
- **Commit $t_0$:** `91efd6815d4cf70163f7f3663f696bfafe087adf`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-react-admin`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=91efd6815d4cf70163f7f3663f696bfafe087adf \
  -f repositories/nodejs/cypress/marmelab_react-admin/docker/Dockerfile \
  -t e2e-react-admin .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-react-admin repositories/nodejs/cypress/marmelab_react-admin/results 3
```
