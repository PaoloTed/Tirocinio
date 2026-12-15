# Nota Build — `duckduckgo_duckduckgo-privacy-extension`

- **Commit $t_0$:** `289872fecf233b40a46d3a75921b186546218a37` (commit dataset E2EGit)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-duckduckgo`

## Build e configurazione
- Ricetta da `AlessioAnepeta/E2EReplay`: `rsync`, `make`, `xvfb`, `PUPPETEER_SKIP_DOWNLOAD=true`, `npm ci && make dev browser=chrome type=dev`.
- `test_cmd`: `xvfb-run -a npx playwright test --project=chromium --workers=1 --retries=0` (estensione Chrome, richiede display virtuale Xvfb).
- Batteria completa (3 container in parallelo, `21m16s`): **7 run**, **66 test unici** (19 file): **57 `CLEAN`**, **8 `ALWAYS_FAIL`**, 0 `NOD_FLAKY`, **0 OD**, 1 `OTHER` (skip).
