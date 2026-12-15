# Nota Build — `modernweb-dev_web`

- **Commit $t_0$:** `cd6b0a27ad30db0fef88da02e79a7579059ecdde` (commit dataset E2EGit)
- **Framework:** Playwright 1.36.1 (`mcr.microsoft.com/playwright:v1.36.1-jammy`)
- **Tag immagine Docker:** `e2e-modernweb`

## Build e configurazione
- Ricetta da `AlessioAnepeta/E2EReplay`: `npm ci && npm run build` nella radice, `test_workdir`: `/app/packages/storybook-framework-web-components`, config `playwright.runtime.config.ts`.
- Batteria completa (3 container in parallelo, `48s`): **7 run**, **11 test unici** (`all-in-one.spec.js`): **11 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.
