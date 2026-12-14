# Nota Build — `allegro_turnilo`

- **Framework:** Cypress (`12.17.1`)
- **Commit $t_0$:** `baf83840ca3abff7026cc0333a157cd4fec8a895`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-turnilo`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=baf83840ca3abff7026cc0333a157cd4fec8a895 \
  -f repositories/nodejs/cypress/allegro_turnilo/docker/Dockerfile \
  -t e2e-turnilo .
```

## 2. Esecuzione batteria Order-Dependence

```bash
E2E_NO_KONSOLE=1 python3 scripts/interfaccia/run_battery_docker.py e2e-turnilo repositories/nodejs/cypress/allegro_turnilo/results 2
```
