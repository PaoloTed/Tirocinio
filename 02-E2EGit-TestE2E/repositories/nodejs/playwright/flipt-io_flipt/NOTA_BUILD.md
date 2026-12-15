# Nota Build — `flipt-io_flipt`

- **Commit $t_0$:** `7578c102814de2d47cebb3184fd4456f36107884` (commit dataset E2EGit)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-flipt`

## Build e configurazione
- Build multi-stage: compila il server Go + SQLite (`CGO_ENABLED=1 go build ./cmd/flipt`) su `golang:1.21-bookworm` e lo copia in `mcr.microsoft.com/playwright:v1.42.1-jammy`; `cd /app/ui && npm ci`.
- `app_start_cmd`: `FLIPT_AUTHENTICATION_METHODS_TOKEN_ENABLED=true /usr/local/bin/flipt` (`http://localhost:8080/health`), mentre `ui/playwright.config.ts` gestisce il `webServer` Vite sulla porta 5173.
- Batteria completa (3 container in parallelo, `4m41s`): **7 run**, **48 test unici** (9 file): **48 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.

