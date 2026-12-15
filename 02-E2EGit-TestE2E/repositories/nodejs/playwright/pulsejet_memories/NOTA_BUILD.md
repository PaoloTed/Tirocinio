# Nota Build — `pulsejet_memories`

- **Commit $t_0$:** `49e32fe65489dcaaf2f0f802c416602d1c21e578` (commit dataset E2EGit)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-memories`

## Build e configurazione
- Ricetta derivata da `AlessioAnepeta/E2EReplay` (`nc-prepara.cjs`): PHP 8.1 + estensioni Nextcloud, `npm ci && make patch-external build-js-production`, `scripts/get-bin-ext.sh`, preparazione Nextcloud 28.0.3 + SQLite + foto indicizzate in `/opt/nextcloud/nc`.
- `app_start_cmd`: `php -S localhost:8080` (senza `PHP_CLI_SERVER_WORKERS=8`, che su PHP 8.1 manda in deadlock SQLite durante il caricamento dei CSS di theming).
- Batteria completa (3 container in parallelo, timeout standard 20s): **7 run**, **5 test unici** (`e2e/folders.spec.ts`, `e2e/timeline.spec.ts`): **5 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.

