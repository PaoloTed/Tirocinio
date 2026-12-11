# Comandi Docker — `jupyterlab_jupyterlab`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=f42ef9daf27d95dba542b54b3bcc93843d3acbc8 \
  -f repositories/nodejs/playwright/jupyterlab_jupyterlab/docker/Dockerfile \
  -t e2e-jupyterlab .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-jupyterlab repositories/nodejs/playwright/jupyterlab_jupyterlab/results 2
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-jupyterlab --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/jupyterlab_jupyterlab/results:/opt/e2e/results" \
  e2e-jupyterlab python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-jupyterlab
```

