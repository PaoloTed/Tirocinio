# rx-angular_rx-angular (Cypress)

- **Commit T0:** `bb585460445aa32caf0cd6f77181d18f38f18007`
- **Build:** `yarn install --frozen-lockfile` su `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1` (con `python3`, `NX_DAEMON=false`).
- **Configurazione:**
  - `test_workdir`: `/app/libs/template`, `spec_glob`: `experimental/virtual-scrolling/tests/**/*.cy.ts` (3 file di Cypress component tests).
  - `test_cmd`: `CI= NX_DAEMON=false /app/node_modules/.bin/cypress run --component --browser chrome --headless --config retries=0,video=false,screenshotOnRunFailure=false`.
- **Risultati batteria (3 container paralleli):**
  - 7 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`), **64 test unici**: `63 CLEAN`, `0 ALWAYS_FAIL`, `0 NOD_FLAKY`, `0 OD_VICTIM`, `0 OD_BRITTLE`, `1 OTHER` (skip).

