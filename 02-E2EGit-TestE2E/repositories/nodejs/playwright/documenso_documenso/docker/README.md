# Comandi Docker — `documenso_documenso`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine

```bash
docker build \
  --build-arg T0_COMMIT=369357aadd290ab705f141a79ccd40c9ddb70dca \
  -f repositories/nodejs/playwright/documenso_documenso/docker/Dockerfile \
  -t e2e-documenso .
```

## 2. Batteria di test sull'ordine (`run_battery_docker.py`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-documenso repositories/nodejs/playwright/documenso_documenso/results 3
```

## 3. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-documenso --ipc=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/documenso_documenso/results:/opt/e2e/results" \
  e2e-documenso python3 /opt/e2e/interfaccia/menu.py
```

## 4. Eliminare immagine

```bash
docker rmi e2e-documenso
```
