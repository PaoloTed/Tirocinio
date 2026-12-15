# Nota Build — `svg-edit_svgedit`

- **Commit $t_0$:** `29216f4f68975b0b989e60d1457803f28d630bcb` (ultimo commit in `commits_analysissvg-edit_svgedit_only_gui.xlsx`, 2024-10-21)
- **Framework:** Cypress 13.14.2 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-svgedit`

## Build e configurazione
- `npm ci` + build workspace `packages/svgcanvas` (`npm run build --workspace=packages/svgcanvas`), necessaria per risolvere l'import `@svgedit/svgcanvas` da parte di `@web/dev-server`.
- Server di test: `/app/node_modules/.bin/web-dev-server --app-index src/editor/index.html --node-resolve --port 8000` (`http://localhost:8000/src/editor/index.html`).
- Batteria completa (3 container in parallelo): 7 run, 236 test unici: **235 `CLEAN`**, 1 `OTHER` (skip), 0 OD (`order_summary.txt`).

