# Nota Build — `workadventure_workadventure`

- **Commit $t_0$:** `d9c15fd96822fde3c1415317c0b771c62ea674f0`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.38.0-jammy`
- **Tag immagine Docker:** `e2e-workadventure`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=d9c15fd96822fde3c1415317c0b771c62ea674f0 \
  -f repositories/nodejs/playwright/workadventure_workadventure/docker/Dockerfile \
  -t e2e-workadventure .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Installazione dipendenze test (`install_cmd`):**
  ```bash
  cd /app/tests && npm ci
  ```
- **Build (`build_cmd`):** nessuna build applicativa nel container test; per eseguire i test è richiesto lo stack WorkAdventure attivo (es. `docker compose up -d` dentro `repo/` con `--network=host` o `PLAY_URL` configurato).
