# Comandi Docker — `exogee-technology_graphweaver`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=bba86f63ac271e97516d9acd6f2caab6a550ea0c \
  -f repositories/nodejs/playwright/exogee-technology_graphweaver/docker/Dockerfile \
  -t e2e-graphweaver .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-graphweaver repositories/nodejs/playwright/exogee-technology_graphweaver/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-graphweaver --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/exogee-technology_graphweaver/results:/opt/e2e/results" \
  e2e-graphweaver python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-graphweaver
```

