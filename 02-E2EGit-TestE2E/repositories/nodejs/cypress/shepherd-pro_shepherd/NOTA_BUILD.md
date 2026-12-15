# Nota Build — `shepherd-pro_shepherd`

- **Commit $t_0$:** `a6e31b45439ecfba19aba0b4a6f034cc54761fa6` (ultimo commit in `commits_analysisshepherd-pro_shepherd_only_gui.xlsx`, 2024-10-21)
- **Framework:** Cypress 13.15.0 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-shepherd`

## Build e configurazione
- Monorepo `pnpm@9.9.0`: `pnpm install --frozen-lockfile && pnpm -F shepherd.js build`.
- Server statico in `/app/test/cypress`: `/app/test/cypress/node_modules/.bin/http-server -p 9002 -s` (`http://localhost:9002`).
- Batteria completa su tutti i 6 file `integration/**/*.cy.js` (3 container in parallelo): 7 run, **35/35 test `CLEAN`**, 0 OD (`order_summary.txt`).

