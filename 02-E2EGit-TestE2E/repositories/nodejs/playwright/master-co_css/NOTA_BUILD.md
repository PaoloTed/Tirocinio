# master-co_css (Playwright)

- **Commit T0:** `4157fb2f49e4bbbebb2e8aef4a61f2669f649af7`
- **Build:** `pnpm install --frozen-lockfile --ignore-scripts && pnpm --filter @master/css-runtime... build` su `mcr.microsoft.com/playwright:v1.41.2-jammy` (con `pnpm@9`).
- **Configurazione:**
  - `test_workdir`: `/app/packages/runtime`, `server_esterno=False`.
  - `test_cmd`: `/app/packages/runtime/node_modules/.bin/playwright test --project=chromium --workers=1 --retries=0`.
- **Risultati batteria (3 container paralleli):**
  - 7 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`), **7 test unici** (5 file): `7 CLEAN`, `0 ALWAYS_FAIL`, `0 NOD_FLAKY`, `0 OD_VICTIM`, `0 OD_BRITTLE`.

