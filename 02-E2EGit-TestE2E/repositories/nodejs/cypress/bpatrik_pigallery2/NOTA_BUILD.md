# bpatrik_pigallery2 (Cypress)

- **Commit T0:** `fafab0db1812738d833af434e42e407fa5f52e52`
- **Build:** `npm ci && npm run build` su `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1` (con `python3` e `build-essential`).
- **Configurazione:**
  - `app_start_cmd`: `npm run start-e2e-server` (resetta `test/e2e` e avvia il backend Node/SQLite + frontend Angular su `http://localhost:8080`).
  - `spec_glob`: `test/cypress/e2e/**/*.cy.ts` (6 file: `docs-screens`, `faces`, `gallery`, `login`, `search`, `share`).
- **Risultati batteria (3 container paralleli):**
  - 7 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`), **29 test unici**: `17 CLEAN`, `0 ALWAYS_FAIL`, `0 NOD_FLAKY`, `0 OD_VICTIM`, `0 OD_BRITTLE`, `12 OTHER` (test skippati nativamente in `docs-screens.cy.ts`).

