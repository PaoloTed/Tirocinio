# Nota Build — `documenso_documenso`

- **Commit $t_0$:** `369357aadd290ab705f141a79ccd40c9ddb70dca`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.40.1-jammy`
- **Tag immagine Docker:** `e2e-documenso`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=369357aadd290ab705f141a79ccd40c9ddb70dca \
  -f repositories/nodejs/playwright/documenso_documenso/docker/Dockerfile \
  -t e2e-documenso .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - PostgreSQL locale su porta `54320` (utente superuser `documenso`, password `password`, DB `documenso`)
  - `cp .env.example .env`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  npm ci && npm run prisma:generate
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=4096" npm run build:web
  ```
