# Nota Build — `fabricjs_fabric.js`

- **Commit $t_0$:** `2953be4cb35dca41bedce9115673be1ced561d32` (ultimo commit in `commits_analysisfabricjs_fabric.js_only_gui.xlsx`, 2024-03-28)
- **Framework:** Playwright 1.35.0 (`mcr.microsoft.com/playwright:v1.35.0-jammy`)
- **Tag immagine Docker:** `e2e-fabricjs`

## Build e configurazione
- `npm ci && npm run build` (mantenendo le optionalDependencies per `@rollup/rollup-linux-x64-gnu`).
- `playwright.config.ts` gestisce autonomamente `globalSetup` (compilazione Babel di `e2e/tests` -> `e2e/dist`) e `webServer` (`npm run local-server` su porta 8080).
- Batteria completa (3 container in parallelo): 8 run (7 principali + 1 `ISOLATED`), 20 test unici: 17 `CLEAN`, 1 `ALWAYS_FAIL` (screenshot diff), 0 `NOD_FLAKY`, **1 `OD_BRITTLE`** (`selection/multi-selection-in-groups/index.spec.ts`, OD Rate **5,00%**), 1 `OTHER` (skip).

