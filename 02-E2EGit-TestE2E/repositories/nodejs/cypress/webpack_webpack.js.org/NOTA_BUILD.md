# webpack_webpack.js.org (Cypress)

- **Commit T0:** `f71118f2fa3fd15a61a40ec0ca6da59e29ee89ee`
- **Build:** `yarn install --frozen-lockfile && yarn build` su `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1` (con `python3`).
- **Fix applicati:**
  - `src/utilities/fetch-supporters.mjs`: stubbato a scrivere `[]` in `src/components/Support/_supporters.json` perché la GraphQL API live di OpenCollective restituiva un nodo con `account: null`.
  - `config.json`: `app_start_cmd: "/app/node_modules/.bin/http-server --port 4200 /app/dist"`, `app_url: "http://localhost:4200"`, `spec_glob: "cypress/e2e/**/*.cy.js"` (8 file).
- **Risultati batteria (3 container paralleli):**
  - 7 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`), **17 test unici**: `17 CLEAN`, `0 ALWAYS_FAIL`, `0 NOD_FLAKY`, `0 OD_VICTIM`, `0 OD_BRITTLE`.

