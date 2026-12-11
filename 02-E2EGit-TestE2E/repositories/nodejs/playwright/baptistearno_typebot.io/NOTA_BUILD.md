# Nota Build — `baptistearno_typebot.io`

- **Commit $t_0$:** `a0ba8c5c2a51668350f8a91ee077f61692090356`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.41.2-jammy`
- **Tag immagine Docker:** `e2e-typebot`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=a0ba8c5c2a51668350f8a91ee077f61692090356 \
  -f repositories/nodejs/playwright/baptistearno_typebot.io/docker/Dockerfile \
  -t e2e-typebot .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - PostgreSQL locale (`postgresql`, DB `typebot`, utente `postgres` con password `typebot`)
  - `npm install -g pnpm@8.15.4`
  - Configurazione `.env` da `.env.example` (copiato in `.env`, `apps/builder/.env` e `packages/prisma/.env`) con `DATABASE_URL=postgresql://postgres:typebot@127.0.0.1:5432/typebot`, `NEXTAUTH_URL=http://localhost:3000`, `NEXT_PUBLIC_VIEWER_URL=http://localhost:3001`, `ADMIN_EMAIL=admin@example.com`, `ENCRYPTION_SECRET=...`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  pnpm install --frozen-lockfile
  ```
- **Build (`build_cmd`):**
  ```bash
  NODE_OPTIONS="--max-old-space-size=4096" pnpm turbo run build --filter=builder...
  ```
