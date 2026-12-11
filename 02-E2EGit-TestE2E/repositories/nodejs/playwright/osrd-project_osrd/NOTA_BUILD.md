# Nota Build — `osrd-project_osrd`

- **Commit $t_0$ (da `osrd-project_osrd_sha_commit_da:1806_a:2329.txt`):** `965f94fe5f1fa4f9cb5417acd8a533bf51150599`
- **Stato Docker E2E:** cartella `docker/` attualmente vuota — non è ancora stato creato un `Dockerfile` né un `config.json` dedicato ai test E2E.

## 1. Build immagine Docker E2E

Non ancora configurata (manca `repositories/nodejs/playwright/osrd-project_osrd/docker/Dockerfile`).

## 2. Comandi nativi di build presenti nella repo (a $t_0$)

- **Stack completo multi-servizio (`docker-compose.yml` nella root della repo):**
  ```bash
  cd repositories/nodejs/playwright/osrd-project_osrd/repo
  git checkout -f 965f94fe5f1fa4f9cb5417acd8a533bf51150599
  docker compose up --build
  ```
- **Solo frontend (`front/package.json`):**
  ```bash
  cd repositories/nodejs/playwright/osrd-project_osrd/repo/front
  yarn install
  yarn build
  ```
