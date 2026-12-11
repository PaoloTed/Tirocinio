# Comandi Docker — `payloadcms_payload`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=916923071a2c28077326bfd2059d1665ef47e94f \
  -f repositories/nodejs/playwright/payloadcms_payload/docker/Dockerfile \
  -t e2e-payload .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-payload repositories/nodejs/playwright/payloadcms_payload/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-payload --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/payloadcms_payload/results:/opt/e2e/results" \
  e2e-payload python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-payload
```
