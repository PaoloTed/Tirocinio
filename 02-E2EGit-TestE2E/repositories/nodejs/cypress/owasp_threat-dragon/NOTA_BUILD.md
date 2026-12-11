# Nota Build — `owasp_threat-dragon`

- **Framework:** Cypress (`^13.2.0`)
- **Commit $t_0$:** `367ad65b6191dff0280d9925f1accd0e8440d460`
- **Immagine base:** `cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1`
- **Tag immagine Docker:** `e2e-threat-dragon`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=367ad65b6191dff0280d9925f1accd0e8440d460 \
  -f repositories/nodejs/cypress/owasp_threat-dragon/docker/Dockerfile \
  -t e2e-threat-dragon .
```

## 2. Esecuzione batteria Order-Dependence

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-threat-dragon repositories/nodejs/cypress/owasp_threat-dragon/results 3
```
