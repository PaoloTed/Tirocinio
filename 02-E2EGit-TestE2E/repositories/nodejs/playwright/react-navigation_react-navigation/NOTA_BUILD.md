# Nota Build — `react-navigation_react-navigation`

- **Commit $t_0$:** `afcfd3587fe77e7eca05ffaf27600b9837d8da99` (commit dataset E2EGit)
- **Framework:** Playwright 1.41.1 (`mcr.microsoft.com/playwright:v1.41.1-jammy`)
- **Tag immagine Docker:** `e2e-react-navigation`

## Build e configurazione
- Ricetta da `AlessioAnepeta/E2EReplay`: `corepack enable`, `npm install -g sharp-cli@^2.1.0`, `yarn install --immutable`, `yarn example expo export:web`.
- `test_workdir`: `/app/example/e2e`, `test_cmd`: `yarn playwright test --project=Chromium --workers=1 --retries=0`.
- Batteria completa (3 container in parallelo, `1m49s`): **7 run**, **6 test unici** (3 file: `index.test.ts`, `Link.test.ts`, `server.test.ts`): **6 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.
