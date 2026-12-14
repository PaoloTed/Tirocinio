# Nota Build — `milkdown_milkdown`

- **Framework:** Cypress (`^13.13.0`)
- **Commit $t_0$:** `a1262cfa933f04a1be8cc976957c12c0ba2e346c`
- **Immagine base:** `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`
- **Tag immagine Docker:** `e2e-milkdown`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=a1262cfa933f04a1be8cc976957c12c0ba2e346c \
  -f repositories/nodejs/cypress/milkdown_milkdown/docker/Dockerfile \
  -t e2e-milkdown .
```

## 2. Esecuzione batteria Order-Dependence

```bash
E2E_NO_KONSOLE=1 python3 scripts/interfaccia/run_battery_docker.py e2e-milkdown repositories/nodejs/cypress/milkdown_milkdown/results 1
```
