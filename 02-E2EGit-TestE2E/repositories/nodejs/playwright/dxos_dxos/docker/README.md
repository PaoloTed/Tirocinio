# Comandi Docker — `dxos_dxos`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=1ada56e1267f33f81433fbc19d807fcd33870e0d \
  -f repositories/nodejs/playwright/dxos_dxos/docker/Dockerfile \
  -t e2e-dxos .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-dxos repositories/nodejs/playwright/dxos_dxos/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-dxos --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/dxos_dxos/results:/opt/e2e/results" \
  e2e-dxos python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-dxos
```
