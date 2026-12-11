# Comandi Docker — `shieldbattery_shieldbattery`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=d1be5510ec40fff449f4bbdfa60bffeb6a3fb68c \
  -f repositories/nodejs/playwright/shieldbattery_shieldbattery/docker/Dockerfile \
  -t e2e-shieldbattery .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-shieldbattery repositories/nodejs/playwright/shieldbattery_shieldbattery/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-shieldbattery --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/shieldbattery_shieldbattery/results:/opt/e2e/results" \
  e2e-shieldbattery python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-shieldbattery
```
