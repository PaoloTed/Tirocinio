# Nota Build — `ng-bootstrap_ng-bootstrap`

- **Commit $t_0$:** `b5d5febde5691286211dd2401c2cb5334db0851f`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.39.0-jammy`
- **Tag immagine Docker:** `e2e-ng-bootstrap`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=b5d5febde5691286211dd2401c2cb5334db0851f \
  -f repositories/nodejs/playwright/ng-bootstrap_ng-bootstrap/docker/Dockerfile \
  -t e2e-ng-bootstrap .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-ng-bootstrap repositories/nodejs/playwright/ng-bootstrap_ng-bootstrap/results 3
```

## 3. Note tecniche

- Single-repo Angular (`e2e-app` servita su porta 4200 con `yarn e2e-app:serve -c playwright`).
