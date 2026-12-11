# Comandi Docker — `oasisprotocol_oasis-wallet-web`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=338485e1c15ab6b9cdd74503fd940c29abef71bd \
  -f repositories/nodejs/playwright/oasisprotocol_oasis-wallet-web/docker/Dockerfile \
  -t e2e-oasis-wallet .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-oasis-wallet repositories/nodejs/playwright/oasisprotocol_oasis-wallet-web/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-oasis-wallet --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/oasisprotocol_oasis-wallet-web/results:/opt/e2e/results" \
  e2e-oasis-wallet python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-oasis-wallet
```
