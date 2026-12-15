# verdaccio_verdaccio (Cypress)

- **Commit T0:** `717fe79fe064eacf0597edb08e4ad6d862f87744`
- **Build:** `pnpm install --frozen-lockfile && pnpm --filter "./packages/**" build` su `cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1` (con `python3` e `pnpm@8`).
- **Fix applicati:**
  - `packages/verdaccio/build/server/registry.js`: patchato `-l String(this.port)` in `-l "127.0.0.1:" + String(this.port)` per evitare mismatch IPv6 (`::1`) / IPv4 (`127.0.0.1`) con `got` su Node 20.
  - `config.json`: `test_workdir: "/app/e2e/ui"`, `spec_glob: "cypress/e2e/**/*.cy.ts"`, `server_esterno=False` (Cypress `before:run` avvia e ferma automaticamente il registry Verdaccio locale su porta dinamica).
- **Risultati batteria (3 container paralleli):**
  - 7 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`), **18 test unici**: `18 CLEAN`, `0 ALWAYS_FAIL`, `0 NOD_FLAKY`, `0 OD_VICTIM`, `0 OD_BRITTLE`.

