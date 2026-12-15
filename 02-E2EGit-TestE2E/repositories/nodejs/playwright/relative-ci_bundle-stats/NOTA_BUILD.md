# Nota Build — `relative-ci_bundle-stats`

- **Commit $t_0$:** `9c3a59eea168514335531a9b39f80ae0da3531ae` (commit dataset E2EGit)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-bundle-stats`

## Build e configurazione
- Ricetta da `AlessioAnepeta/E2EReplay`: `rsync` + `npm ci && npm run build` nella radice (lerna run build), `test_workdir`: `/app/packages/cli`.
- Batteria completa (3 container in parallelo, `17s`): **7 run**, **5 test unici** (`report.spec.js`): **5 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.
