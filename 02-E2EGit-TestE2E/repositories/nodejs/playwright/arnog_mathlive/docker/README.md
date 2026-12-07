# Comandi Docker — `arnog_mathlive`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=ae2f0429962798b61cad23143295bac20585fec6 \
  -f repositories/nodejs/playwright/arnog_mathlive/docker/Dockerfile \
  -t e2e-mathlive .
```

## 2. Avvio del container (con volume su `scripts/interfaccia/` e `results/`)

```bash
docker run -it --init --name e2e-mathlive --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/arnog_mathlive/results:/opt/e2e/results" \
  e2e-mathlive
```

*(Per rientrare nel container dopo `exit`:)*

```bash
docker start -ai e2e-mathlive
```

## 3. Avvio del menu dentro il container

Una volta dentro il container ti trovi già in `/opt/e2e`:

```bash
python3 /opt/e2e/interfaccia/menu.py
```

*(Oppure per avviare subito il menu al `docker run` e rimuovere il container alla chiusura:)*

```bash
docker run --rm -it --init --name e2e-mathlive --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/arnog_mathlive/results:/opt/e2e/results" \
  e2e-mathlive python3 /opt/e2e/interfaccia/menu.py
```

## 4. Analisi dei report (sull'host)

```bash
# Report commit classici (opzioni 4-5)
python3 scripts/interfaccia/analizza_risultati.py repositories/nodejs/playwright/arnog_mathlive/results/commits

# Report esecuzione non ordinata (opzioni 7-8)
python3 scripts/interfaccia/ordine/analyzer.py repositories/nodejs/playwright/arnog_mathlive/results/order/<COMMIT_SHA>
```

## 5. Eliminare container e immagine (prima di ricrearli)

```bash
# Elimina il container (libera il nome e2e-mathlive)
docker rm -f e2e-mathlive

# Elimina l'immagine
docker rmi e2e-mathlive
```
