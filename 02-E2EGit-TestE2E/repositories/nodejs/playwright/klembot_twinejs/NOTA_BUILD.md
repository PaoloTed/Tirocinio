# Nota Build — `klembot_twinejs`

- **Commit $t_0$:** `55ca65dbb9991ed588c3f01049e4a0e7ce16d43a` (ultimo commit in `commits_analysisklembot_twinejs_only_gui.xlsx`, 2024-02-29)
- **Framework:** Playwright 1.27.1 (`mcr.microsoft.com/playwright:v1.27.1-jammy`)
- **Tag immagine Docker:** `e2e-twinejs`

## Build e configurazione
- `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` (i test Playwright girano sulla web app Vite servita automaticamente dal blocco `webServer` di `playwright.config.ts` su porta 5173, senza Electron).
- Batteria completa (3 container in parallelo): 7 run, **6/6 test `CLEAN`**, 0 OD (`order_summary.txt`).

