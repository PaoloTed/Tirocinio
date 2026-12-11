# Nota Build — `arnog_mathlive`

- **Commit $t_0$:** `ae2f0429962798b61cad23143295bac20585fec6`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.41.2-jammy`
- **Tag immagine Docker:** `e2e-mathlive`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=ae2f0429962798b61cad23143295bac20585fec6 \
  -f repositories/nodejs/playwright/arnog_mathlive/docker/Dockerfile \
  -t e2e-mathlive .
```

> **Attenzione:** il `Dockerfile` contiene `COPY repositories/nodejs/playwright/arnog_mathlive/arnog_mathlive_sha_commit_*.txt /opt/e2e/commits/`. Assicurati che sia presente almeno un file `arnog_mathlive_sha_commit_*.txt` nella cartella prima di rilanciare la build (oppure rimuovi/aggiorna quella riga nel `Dockerfile`).

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Installazione dipendenze (`Dockerfile` / `config.json`):**
  ```bash
  npm ci
  # (con reinstallazione browser se necessario: npm ci && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install)
  ```
- **Build (`build_cmd`):** nessuna build separata richiesta (`npm run start` compila on-the-fly con `esbuild` su `http://127.0.0.1:9029`).
