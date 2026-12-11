# Comandi Docker — `tryghost_ghost`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=0cd8547e2350f74d41cd927fda7e0286685fe256 \
  -f repositories/nodejs/playwright/tryghost_ghost/docker/Dockerfile \
  -t e2e-ghost .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-ghost repositories/nodejs/playwright/tryghost_ghost/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-ghost --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/tryghost_ghost/results:/opt/e2e/results" \
  e2e-ghost python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-ghost
```

