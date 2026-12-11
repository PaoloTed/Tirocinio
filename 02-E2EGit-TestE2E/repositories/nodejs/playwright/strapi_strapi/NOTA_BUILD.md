# Nota Build — `strapi_strapi`

- **Commit $t_0$:** `f6dca5adf05ef6bed9605a1535999ab0bbbf063e`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.42.1-jammy`
- **Tag immagine Docker:** `e2e-strapi`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=f6dca5adf05ef6bed9605a1535999ab0bbbf063e \
  -f repositories/nodejs/playwright/strapi_strapi/docker/Dockerfile \
  -t e2e-strapi .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - `corepack enable`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn install --immutable
  ```
- **Build (`build_cmd` + generazione app di test SQLite dal `Dockerfile`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=4096" yarn build
  NODE_OPTIONS="--max-old-space-size=4096" node tests/scripts/generate-test-app.js sqlite test-apps/test-app-0 tests/e2e/app-template
  ```
