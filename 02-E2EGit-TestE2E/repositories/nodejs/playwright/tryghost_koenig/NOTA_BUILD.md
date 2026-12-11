# Nota Build — `tryghost_koenig`

- **Commit $t_0$:** `25bc8a514eb8b080a4ed23959ac4229f18cb3cff`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.38.1-jammy`
- **Tag immagine Docker:** `e2e-koenig:t0`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=25bc8a514eb8b080a4ed23959ac4229f18cb3cff \
  -f repositories/nodejs/playwright/tryghost_koenig/docker/Dockerfile \
  -t e2e-koenig:t0 .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn install --frozen-lockfile && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install
  ```
- **Build (`build_cmd`):**
  ```bash
  yarn lerna run build
  ```
