# Comandi Docker — `nocodb_nocodb`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=65797c01c6b32ddef7bec4f4aaf29ca2fd9b9b97 \
  -f repositories/nodejs/playwright/nocodb_nocodb/docker/Dockerfile \
  -t e2e-nocodb .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-nocodb repositories/nodejs/playwright/nocodb_nocodb/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-nocodb --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/nocodb_nocodb/results:/opt/e2e/results" \
  e2e-nocodb python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-nocodb
```
