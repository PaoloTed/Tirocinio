# Nota Build — `patternfly_patternfly-elements`

- **Commit $t_0$:** `8e52f627cb33a0a9533cf3bea1e2fa944d5b49c3`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.42.1-jammy`
- **Tag immagine Docker:** `e2e-patternfly`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=8e52f627cb33a0a9533cf3bea1e2fa944d5b49c3 \
  -f repositories/nodejs/playwright/patternfly_patternfly-elements/docker/Dockerfile \
  -t e2e-patternfly .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-patternfly repositories/nodejs/playwright/patternfly_patternfly-elements/results 3
```

## 3. Note tecniche

- Node 20 + `@web/dev-server` su porta 8080 (CI disattivato automaticamente da `runner.py` quando `AppServer` è attivo).
