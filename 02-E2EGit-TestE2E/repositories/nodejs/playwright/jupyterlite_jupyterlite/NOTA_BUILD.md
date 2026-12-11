# Nota Build — `jupyterlite_jupyterlite`

- **Commit $t_0$:** `55b565b5e88fb5d9715114686687517c465e8a8b`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.36.2-jammy`
- **Tag immagine Docker:** `e2e-jupyterlite`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=55b565b5e88fb5d9715114686687517c465e8a8b \
  -f repositories/nodejs/playwright/jupyterlite_jupyterlite/docker/Dockerfile \
  -t e2e-jupyterlite .
```

## 2. Comandi di installazione e build dell'app (a $t_0$)

- **Prerequisiti nel container (`Dockerfile`):**
  - Pacchetti di sistema: `python3-pip python3-venv` (`ln -sf /usr/bin/python3 /usr/bin/python`)
  - Dipendenze Python build & test:
    ```bash
    python3 -m pip install --no-cache-dir -U pip setuptools wheel
    python3 -m pip install --no-cache-dir -r requirements-build.txt
    python3 -m pip install --no-cache-dir -r ui-tests/requirements.txt
    ```
- **Installazione dipendenze JS (`install_cmd`):**
  ```bash
  doit setup:js && cd ui-tests && jlpm
  ```
- **Build (`build_cmd`):**
  ```bash
  (doit -n4 build:js* || doit build:js*) && \
  doit -n4 build:py* && \
  doit dist && \
  python3 -m pip install --no-cache-dir --find-links dist --no-index jupyterlite_core && \
  cd ui-tests && jlpm build
  ```
