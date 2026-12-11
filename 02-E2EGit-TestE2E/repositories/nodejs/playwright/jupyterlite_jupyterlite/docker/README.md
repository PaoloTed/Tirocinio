# Comandi Docker — `jupyterlite_jupyterlite`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=55b565b5e88fb5d9715114686687517c465e8a8b \
  -f repositories/nodejs/playwright/jupyterlite_jupyterlite/docker/Dockerfile \
  -t e2e-jupyterlite .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-jupyterlite repositories/nodejs/playwright/jupyterlite_jupyterlite/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-jupyterlite --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/jupyterlite_jupyterlite/results:/opt/e2e/results" \
  e2e-jupyterlite python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-jupyterlite
```
