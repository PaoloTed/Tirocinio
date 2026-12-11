# Comandi Docker — `osrd-project_osrd`

Eseguire tutti i comandi dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
```

## 1. Build dell'immagine E2E (`e2e-osrd`)

```bash
docker build \
  --build-arg T0_COMMIT=965f94fe5f1fa4f9cb5417acd8a533bf51150599 \
  -f repositories/nodejs/playwright/osrd-project_osrd/docker/Dockerfile \
  -t e2e-osrd .
```

## 2. Avvio dello stack OSRD (richiesto prima dei test)

I 4 file Playwright attivi (`001`–`004`) usano solo `front` (`:3000`) ed `editoast` (`:8090`, con `postgres` + `redis`), senza bisogno di `core`. L'override fissa Rust `1.79` e `diesel_cli 2.1.1` per compilare `editoast` del 2023:

```bash
cd repositories/nodejs/playwright/osrd-project_osrd/repo
git checkout -f 965f94fe5f1fa4f9cb5417acd8a533bf51150599
docker compose -f docker-compose.yml -f ../docker/docker-compose.override.yaml up -d --build postgres redis editoast front
```

Verificare che `http://localhost:3000` (front) e `http://localhost:8090/health` (editoast) rispondano `HTTP 200`.

## 3. Batteria di test sull'ordine (`run_battery_docker.py`)

> Usare `1` come numero di container paralleli perché i test condividono lo stesso stack OSRD sull'host (Postgres/Editoast).

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-osrd repositories/nodejs/playwright/osrd-project_osrd/results 1
```

## 4. Avvio del container con `menu.py`

```bash
docker run --rm -it --init --name e2e-osrd --ipc=host --network=host \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/osrd-project_osrd/results:/opt/e2e/results" \
  e2e-osrd python3 /opt/e2e/interfaccia/menu.py
```

## 5. Eliminare immagine

```bash
docker rmi e2e-osrd
```

