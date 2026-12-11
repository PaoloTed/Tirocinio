# Nota Build — `jupyterlab_jupyterlab`

- **Commit $t_0$:** `f42ef9daf27d95dba542b54b3bcc93843d3acbc8`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.46.1-jammy`
- **Tag immagine Docker:** `e2e-jupyterlab`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=f42ef9daf27d95dba542b54b3bcc93843d3acbc8 \
  -f repositories/nodejs/playwright/jupyterlab_jupyterlab/docker/Dockerfile \
  -t e2e-jupyterlab .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - `NODE_OPTIONS="--max-old-space-size=4096"`
  - Pacchetti di sistema: `python3 python3-pip python3-venv`
  - `pip3 install --no-cache-dir --upgrade pip hatchling hatch-jupyter-builder`
- **Installazione dipendenze (`install_cmd`):**
  ```bash
  pip3 install --no-cache-dir -e .
  ```
- **Build (`build_cmd`):**
  ```bash
  jlpm run build && cd /app/galata && jlpm run build
  ```
  *(Nel `Dockerfile`, `pip3 install --no-cache-dir -e .` esegue già la build del core JupyterLab, seguita da `cd /app/galata && jlpm run build`.)*
