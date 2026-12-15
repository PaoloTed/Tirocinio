# Nota Build — `adaptlearning_adapt_framework`

- **Commit $t_0$:** `94cf5c59746b66cfb022c32ec514bcc9390cad48` (ultimo commit in `commits_analysisadaptlearning_adapt_framework_only_gui.xlsx`, 2024-03-27)
- **Framework:** Cypress 13.6.3 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-adapt`

## Build e configurazione
- Installato `adapt-cli` globalmente; `npm ci --omit=optional && adapt install && node ./test.js prepare --skipinstall=true`.
- **Fix applicati:**
  1. Aggiunto mixin LESS `.visually-hidden-focusable()` in `src/core/less/core/a11y.less` (richiesto dalla versione recente di `adapt-contrib-media` scaricata da `adapt install`).
  2. Impostato `fixturesFolder: './build/'` direttamente in `cypress.config.js` così che il flag `--config` del runner non lo sovrascriva.
- Corso statico servito da `/app/build` su `http://localhost:9001/` (`python3 -m http.server 9001 --directory /app/build`).
- Batteria completa su tutti i 16 file `**/test/e2e/**/*.cy.js` (3 container in parallelo): 7 run, **29/29 test `CLEAN`**, 0 OD (`order_summary.txt`).

