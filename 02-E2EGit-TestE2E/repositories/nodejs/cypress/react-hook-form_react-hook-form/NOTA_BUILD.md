# Nota Build — `react-hook-form_react-hook-form`

- **Commit $t_0$:** `79964dc6ead20652dbe7e32d4b54558cd7dd4c97` (ultimo commit in `commits_analysisreact-hook-form_react-hook-form_only_gui.xlsx`, 2024-10-19)
- **Framework:** Cypress 13.15.0 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`) — al commit $t_0$ usa ancora Cypress (37 file `.cy.ts`), prima della migrazione successiva a Playwright.
- **Tag immagine Docker:** `e2e-react-hook-form`

## Build e configurazione
- `pnpm@9` (`pnpm-lock.yaml` v9.0): `pnpm install --frozen-lockfile && pnpm build:esm && pnpm --dir ./app install`.
- App Vite servita da `/app/app` su `http://localhost:3000/` (`vite --force --port 3000 --host`).
- Batteria completa (3 container in parallelo): 7 run, **88/88 test `CLEAN`**, 0 OD (`order_summary.txt`).

