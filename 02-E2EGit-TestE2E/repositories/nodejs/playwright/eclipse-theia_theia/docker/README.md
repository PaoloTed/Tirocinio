# Comandi Docker — `eclipse-theia_theia`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=52ac2a4855874fbf4661f591c3c72f8b28e24e99 \
  -f repositories/nodejs/playwright/eclipse-theia_theia/docker/Dockerfile \
  -t e2e-theia .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-theia repositories/nodejs/playwright/eclipse-theia_theia/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-theia --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/eclipse-theia_theia/results:/opt/e2e/results" \
  e2e-theia python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-theia
```
