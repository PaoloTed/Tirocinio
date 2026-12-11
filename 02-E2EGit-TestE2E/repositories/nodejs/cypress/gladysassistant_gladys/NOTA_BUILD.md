# Nota Build — `gladysassistant_gladys`

- **Framework:** Cypress (`^10.11.0`)
- **Commit $t_0$:** `0ebc8c2a54f816d5a6afc4904ceec5a0e9e03cb1`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-gladys`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=0ebc8c2a54f816d5a6afc4904ceec5a0e9e03cb1 \
  -f repositories/nodejs/cypress/gladysassistant_gladys/docker/Dockerfile \
  -t e2e-gladys .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-gladys repositories/nodejs/cypress/gladysassistant_gladys/results 3
```
