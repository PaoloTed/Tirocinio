# Comandi Docker — `opensumi_core`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=6e1d394b9fc6e035399cd5c34d901df268adfaed \
  -f repositories/nodejs/playwright/opensumi_core/docker/Dockerfile \
  -t e2e-opensumi .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-opensumi repositories/nodejs/playwright/opensumi_core/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-opensumi --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/opensumi_core/results:/opt/e2e/results" \
  e2e-opensumi python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-opensumi
```
