# Nota Build — `tryghost_ghostNonFunz`

- **Commit $t_0$:** `0cd8547e2350f74d41cd927fda7e0286685fe256`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.38.1-jammy`
- **Tag immagine Docker:** `e2e-ghost`
- **Stato:** Scartata (`NonFunz` — vedi `NOTA_NON_FUNZIONA.md`). La cartella `repo/` è stata rimossa e il `Dockerfile` fa ancora riferimento ai percorsi originali `tryghost_ghost`.

## 1. Build immagine Docker *(di riferimento, non eseguibile senza ripristinare `repo/` e percorsi)*

Eseguire dalla cartella `02-E2EGit-TestE2E` (dopo eventuale ripristino di `repo/` e aggiornamento dei percorsi `COPY` nel `Dockerfile`):

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=0cd8547e2350f74d41cd927fda7e0286685fe256 \
  -f repositories/nodejs/playwright/tryghost_ghostNonFunz/docker/Dockerfile \
  -t e2e-ghost .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Installazione dipendenze (`install_cmd`):**
  ```bash
  yarn install --frozen-lockfile && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
  ```
- **Build (`Dockerfile` / `build_cmd`):**
  ```bash
  yarn nx run ghost-admin:build:dev && yarn build
  ```
