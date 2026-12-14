# Nota Build — `tooljet_tooljet`

- **Framework:** Cypress (`^12.5.1`)
- **Commit $t_0$:** `0f94af0888aabe9d6e13b4bd91234dfa63e75961`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-tooljet`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=0f94af0888aabe9d6e13b4bd91234dfa63e75961 \
  -f repositories/nodejs/cypress/tooljet_tooljet/docker/Dockerfile \
  -t e2e-tooljet .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-tooljet repositories/nodejs/cypress/tooljet_tooljet/results 2
```

