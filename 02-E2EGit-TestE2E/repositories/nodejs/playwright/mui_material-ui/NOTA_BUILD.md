# mui_material-ui (Playwright)

- **Commit T0:** `e1d94d5ce097815bcd738352e69bb43ce03bd266`
- **Build:** `pnpm install --frozen-lockfile` su `mcr.microsoft.com/playwright:v1.42.1-jammy` (con `pnpm@8.15.5`). Nessun build dei pacchetti necessario perché `docs/next.config.mjs` fa alias diretto a `packages/*/src` e `packages/mui-icons-material/lib` è già versionato.
- **Configurazione:**
  - `app_start_cmd`: `pnpm --filter docs dev -p 3000 -H 127.0.0.1` (`app_url: http://127.0.0.1:3000`, `app_ready_timeout_s: 180`).
  - `test_workdir`: `/app/test/e2e-website`, `spec_glob`: `*.spec.ts` (6 file).
  - `test_cmd`: `PLAYWRIGHT_TEST_BASE_URL=http://127.0.0.1:3000 /app/node_modules/.bin/playwright test --config /app/test/e2e-website/playwright.config.ts --workers=1 --retries=0 --timeout=90000`.
- **Risultati batteria (3 container paralleli):**
  - 10 run (`3 NORMAL`, `1 REVERSE`, `3 RANDOM`, `3 ISOLATED`), **23 test unici**: `17 CLEAN`, `3 ALWAYS_FAIL`, `0 NOD_FLAKY`, **`2 OD_VICTIM`**, **`1 OD_BRITTLE`** (**OD Rate: 13.04%**).

