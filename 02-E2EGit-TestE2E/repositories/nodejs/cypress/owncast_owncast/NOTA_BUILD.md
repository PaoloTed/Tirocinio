# Nota Build — `owncast_owncast`

- **Framework:** Cypress (`^10.10.0`)
- **Commit $t_0$:** `b4d361bbd88eceba2eb41bf3e4cdb97bb17e6e98`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-owncast`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=b4d361bbd88eceba2eb41bf3e4cdb97bb17e6e98 \
  -f repositories/nodejs/cypress/owncast_owncast/docker/Dockerfile \
  -t e2e-owncast .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-owncast repositories/nodejs/cypress/owncast_owncast/results 3
```

