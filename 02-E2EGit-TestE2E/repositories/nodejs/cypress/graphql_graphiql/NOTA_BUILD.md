# Nota Build — `graphql_graphiql`

- **Commit $t_0$:** `c500e825094acac01d65840943d5ccd80e7de18a` (ultimo commit in `commits_analysisgraphql_graphiql_only_gui.xlsx`, 2024-10-03)
- **Framework:** Cypress 13.13.2 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-graphiql`

## Build e configurazione
- Monorepo Yarn 1: `yarn install --frozen-lockfile && yarn build && yarn run e2e:build`.
- Server E2E locale in `/app/packages/graphiql`: `PORT=8080 node test/e2e-server` (`http://localhost:8080`).
- Batteria completa su tutti i 12 file `cypress/e2e/**/*.cy.ts` (3 container in parallelo): 7 run, 58 test unici: **54 `CLEAN`**, 4 `OTHER` (skip), 0 OD (`order_summary.txt`).

