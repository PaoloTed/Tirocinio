# Nota Build — `quilljs_quill`

- **Commit $t_0$:** `d5ac3350dfb1f69f0c3591ba5c7e252a07b264fd`
- **Immagine base:** `mcr.microsoft.com/playwright:v1.38.1-jammy`
- **Tag immagine Docker:** `e2e-quill`

## 1. Build immagine Docker

Eseguire dalla cartella `02-E2EGit-TestE2E`:

```bash
cd 02-E2EGit-TestE2E
docker build \
  --build-arg T0_COMMIT=d5ac3350dfb1f69f0c3591ba5c7e252a07b264fd \
  -f repositories/nodejs/playwright/quilljs_quill/docker/Dockerfile \
  -t e2e-quill .
```

## 2. Batteria ordine

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-quill repositories/nodejs/playwright/quilljs_quill/results 3
```

## 3. Note tecniche

- Webpack dev server HTTPS (`https://127.0.0.1:9001`) gestito da `AppServer` (con SSL self-signed accettato da `runner.py`) + Playwright `--project=Chrome`.
