# Comandi Docker — `baptistearno_typebot.io`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=a0ba8c5c2a51668350f8a91ee077f61692090356 \
  -f repositories/nodejs/playwright/baptistearno_typebot.io/docker/Dockerfile \
  -t e2e-typebot .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-typebot repositories/nodejs/playwright/baptistearno_typebot.io/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-typebot --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/baptistearno_typebot.io/results:/opt/e2e/results" \
  e2e-typebot python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-typebot
```
