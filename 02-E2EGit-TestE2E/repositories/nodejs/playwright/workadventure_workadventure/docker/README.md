# Comandi Docker — `workadventure_workadventure`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=d9c15fd96822fde3c1415317c0b771c62ea674f0 \
  -f repositories/nodejs/playwright/workadventure_workadventure/docker/Dockerfile \
  -t e2e-workadventure .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

> Nota: WorkAdventure richiede lo stack applicativo avviato (es. `docker compose up -d` dentro `repo/` e `--network host` o `PLAY_URL`).

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-workadventure repositories/nodejs/playwright/workadventure_workadventure/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-workadventure --ipc=host --network=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/workadventure_workadventure/results:/opt/e2e/results" \
  e2e-workadventure python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-workadventure
```
