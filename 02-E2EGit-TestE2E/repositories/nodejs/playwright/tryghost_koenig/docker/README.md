# Comandi Docker — `tryghost_koenig`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=25bc8a514eb8b080a4ed23959ac4229f18cb3cff \
  -f repositories/nodejs/playwright/tryghost_koenig/docker/Dockerfile \
  -t e2e-koenig:t0 .
```

## 2. Avvio del container (con volume su `results/` e cache browser condivisa)

```bash
docker run -it --name e2e-koenig --ipc=host \
  -v "$PWD/repositories/nodejs/playwright/tryghost_koenig/results:/opt/e2e/results" \
  -v "$PWD/repositories/nodejs/playwright/playwright-browsers:/ms-playwright" \
  e2e-koenig:t0
```

*(La cartella `repositories/nodejs/playwright/playwright-browsers/` è condivisa tra tutte le repository Playwright. Grazie a `PLAYWRIGHT_SKIP_BROWSER_GC=1` — impostata in `Dockerfile` e in `config.json` — `npx playwright install` non cancella i browser delle versioni precedenti, quindi ogni versione viene scaricata una sola volta. Per rientrare nel container dopo essere uscito con `exit`:)*

```bash
docker start -ai e2e-koenig
```

## 3. Avvio del menu dentro il container

Una volta dentro il container ti trovi già in `/opt/e2e`:

```bash
python3 menu.py
```

*(Oppure per avviare subito il menu al `docker run` e rimuovere il container alla chiusura:)*

```bash
docker run --rm -it --name e2e-koenig --ipc=host \
  -v "$PWD/repositories/nodejs/playwright/tryghost_koenig/results:/opt/e2e/results" \
  -v "$PWD/repositories/nodejs/playwright/playwright-browsers:/ms-playwright" \
  e2e-koenig:t0 python3 menu.py
```

## 4. Analisi dei report JSON (sull'host)

```bash
python3 scripts/interfaccia/analizza_risultati.py repositories/nodejs/playwright/tryghost_koenig/results/commits
```

## 5. Eliminare container e immagine (prima di ricrearli)

```bash
# Elimina il container (libera il nome e2e-koenig)
docker rm -f e2e-koenig

# Elimina l'immagine
docker rmi e2e-koenig:t0
```

*(Opzionale — solo se vuoi svuotare anche la cache condivisa dei browser Playwright:)*

```bash
rm -rf repositories/nodejs/playwright/playwright-browsers/*
```

