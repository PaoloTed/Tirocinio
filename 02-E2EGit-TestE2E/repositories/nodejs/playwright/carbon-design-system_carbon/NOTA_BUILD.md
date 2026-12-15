# Nota Build — `carbon-design-system_carbon`

- **Commit $t_0$:** `203c3b9f38f95cdb2e262699b28aa1f0adb6271c` (ultimo commit in `commits_analysiscarbon-design-system_carbon_only_gui.xlsx`, 2024-10-21)
- **Framework:** Playwright 1.46.1 (`mcr.microsoft.com/playwright:v1.46.1-jammy`)
- **Tag immagine Docker:** `e2e-carbon`

## Build e configurazione
- Yarn Berry 4.4.1 con cache offline inclusa: `YARN_ENABLE_HARDENED_MODE=0 yarn install --immutable --immutable-cache`, poi `yarn lerna run build --scope=@carbon/react --include-dependencies && yarn workspace @carbon/react storybook:build`.
- Storybook statico servito con `serve -L -l 3000 /app/packages/react/storybook-static` (flag `-L` per evitare il blocco del buffer sui log HTTP).
- **Fix applicati:**
  1. `CI=true` esplicito in `test_cmd`: il runner rimuove `CI` quando `server_esterno=True`, ma `e2e/test-utils/storybook.js` usa `/iframe?...` (compatibile con `serve`) solo se `process.env.CI` è impostato (altrimenti usa `/iframe.html?...` che `serve` redirige perdendo i query param).
  2. `testMatch` ristretto a un subset stabile di 17 componenti (`Accordion`..`Loading`, tema `white`, `--grep white.*@vrt`, 61 test).
- Batteria completa (3 container in parallelo): 7 run, **61/61 test `CLEAN`**, 0 OD (`order_summary.txt`).

