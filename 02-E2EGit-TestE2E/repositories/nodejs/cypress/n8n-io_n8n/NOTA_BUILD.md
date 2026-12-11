# Nota Build — `n8n-io_n8n`

- **Framework:** Cypress (`^13.6.2`)
- **Commit $t_0$:** `bead7eb840b3c6c074364c6a44d001ea561fee1f`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-n8n`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=bead7eb840b3c6c074364c6a44d001ea561fee1f \
  -f repositories/nodejs/cypress/n8n-io_n8n/docker/Dockerfile \
  -t e2e-n8n .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-n8n repositories/nodejs/cypress/n8n-io_n8n/results 3
```
