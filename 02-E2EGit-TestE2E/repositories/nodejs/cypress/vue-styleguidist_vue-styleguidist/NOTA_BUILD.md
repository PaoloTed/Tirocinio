# Nota Build — `vue-styleguidist_vue-styleguidist`

- **Commit $t_0$:** `6158668d712c3bcc99edd61be5b56a5b173c4815` (ultimo commit in `commits_analysisvue-styleguidist_vue-styleguidist_only_gui.xlsx`, 2024-03-25)
- **Framework:** Cypress 13.6.6 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-vue-styleguidist`

## Build e configurazione
- Monorepo `pnpm@8`: `pnpm install --frozen-lockfile` (esegue automaticamente `postinstall` -> `pnpm compile`).
- Server E2E: `CY_EXAMPLE_FOLDER=basic NODE_OPTIONS=--openssl-legacy-provider node test/run.server.js` su `http://localhost:6060`.
- Batteria completa sui 3 file `test/cypress/integration/basic/*.cy.ts` (3 container in parallelo): 7 run, **39/39 test `CLEAN`**, 0 OD (`order_summary.txt`).

