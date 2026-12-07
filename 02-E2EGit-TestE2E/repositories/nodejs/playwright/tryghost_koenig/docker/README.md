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

## 2. Avvio del container (con volume su `scripts/interfaccia/` e `results/`)

```bash
docker run -it --init --name e2e-koenig --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/tryghost_koenig/results:/opt/e2e/results" \
  e2e-koenig:t0
```

*(Montando `scripts/interfaccia` come volume `:ro`, ogni modifica agli script è subito disponibile dentro **qualsiasi** container senza rifare `docker build`. Nota: aggiungi `-v "$PWD/repositories/nodejs/playwright/playwright-browsers:/ms-playwright"` **solo** se la cartella è già stata popolata con `npx playwright install`, altrimenti da vuota nasconde i browser preinstallati nell'immagine Docker! Per rientrare nel container dopo `exit`:)*

```bash
docker start -ai e2e-koenig
```

## 3. Avvio del menu dentro il container

Una volta dentro il container ti trovi già in `/opt/e2e`:

```bash
python3 /opt/e2e/interfaccia/menu.py
```

*(Oppure per avviare subito il menu al `docker run` e rimuovere il container alla chiusura:)*

```bash
docker run --rm -it --init --name e2e-koenig --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/tryghost_koenig/results:/opt/e2e/results" \
  e2e-koenig:t0 python3 /opt/e2e/interfaccia/menu.py
```

## 4. Analisi dei report (sull'host)

```bash
# Report commit classici (opzioni 4-5)
python3 scripts/interfaccia/analizza_risultati.py repositories/nodejs/playwright/tryghost_koenig/results/commits

# Report esecuzione non ordinata (opzioni 7-8)
python3 scripts/interfaccia/ordine/analyzer.py repositories/nodejs/playwright/tryghost_koenig/results/order/<COMMIT_SHA>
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

