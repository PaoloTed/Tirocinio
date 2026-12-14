# Nota Build — `xtermjs_xterm.js`

- **Commit $t_0$:** `53bc9f8442994d75ad522a117a0c2ffd78e50781`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.37.1-jammy`
- **Tag immagine Docker:** `e2e-xterm`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=53bc9f8442994d75ad522a117a0c2ffd78e50781 \
  -f repositories/nodejs/playwright/xtermjs_xterm.js/docker/Dockerfile \
  -t e2e-xterm .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-xterm repositories/nodejs/playwright/xtermjs_xterm.js/results 3
```

## 3. Note tecniche

- `yarn setup` installa gli addon e compila `out/` + `out-test/`. Chrome installato via `npx playwright install chrome` per `--project='Chrome Stable'`.
