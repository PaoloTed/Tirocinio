# Nota Build — `nhn_tui.calendar`

- **Commit $t_0$:** `b53e765e8d896ab7c63d9b9b9515904119a72f46`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.23.4-focal`
- **Tag immagine Docker:** `e2e-tui-calendar`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=b53e765e8d896ab7c63d9b9b9515904119a72f46 \
  -f repositories/nodejs/playwright/nhn_tui.calendar/docker/Dockerfile \
  -t e2e-tui-calendar .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-tui-calendar repositories/nodejs/playwright/nhn_tui.calendar/results 3
```

## 3. Note tecniche

- Playwright 1.23.4 (Node 16 / Ubuntu Focal). Storybook pre-compilato in `apps/calendar/storybook-static` e servito su porta 6006 (coerente con `CI` unset di `runner.py`).
