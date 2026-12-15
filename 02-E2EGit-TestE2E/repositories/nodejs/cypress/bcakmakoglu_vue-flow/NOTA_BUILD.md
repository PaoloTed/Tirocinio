# Nota Build — `bcakmakoglu_vue-flow`

- **Commit $t_0$:** `a90010b5c47cd1c5236611c8c420189ec3d480dd` (ultimo commit in `commits_analysisbcakmakoglu_vue-flow_only_gui.xlsx`, 2024-10-11)
- **Framework:** Cypress 12.17.4 component testing (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-vue-flow`

## Build e configurazione
- Monorepo `pnpm@9.3.0` (`pnpm-lock.yaml` v9.0): `pnpm install --frozen-lockfile && pnpm build`.
- I 37 file di test sono Cypress Component Tests (`cypress run --component` con devServer Vite integrato in `tests/cypress.config.ts`, nessun server esterno richiesto).
- Batteria completa (3 container in parallelo): 8 run (7 principali + 1 `ISOLATED`), 108 test unici: 105 `CLEAN`, 2 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **1 `OD_VICTIM`** (`cypress/component/1-store/elements/removeSelectedElements.cy.ts`), 0 `OD_BRITTLE` (OD Rate 0,93%).

