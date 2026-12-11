# Comandi Docker — `strapi_strapi`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=f6dca5adf05ef6bed9605a1535999ab0bbbf063e \
  -f repositories/nodejs/playwright/strapi_strapi/docker/Dockerfile \
  -t e2e-strapi .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-strapi repositories/nodejs/playwright/strapi_strapi/results 2
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-strapi --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/strapi_strapi/results:/opt/e2e/results" \
  e2e-strapi python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-strapi
```

