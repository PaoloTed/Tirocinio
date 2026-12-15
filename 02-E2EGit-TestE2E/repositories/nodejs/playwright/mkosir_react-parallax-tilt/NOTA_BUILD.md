# Nota Build — `mkosir_react-parallax-tilt`

- **Commit $t_0$:** `0ec95fb9e1c53fb2af4963444f62545a7989ee02` (ultimo commit in `commits_analysismkosir_react-parallax-tilt_only_gui.xlsx`, 2024-03-29)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-react-parallax-tilt`

## Build e configurazione
- `npm ci && npm run storybook-build` produce lo Storybook statico in `/app/build-storybook-static`.
- Servito in runtime con `python3 -m http.server 9009 --directory /app/build-storybook-static` (con `CI=false` in `test_cmd` affinché `reuseExistingServer` sia `true` e `--timeout=15000`).
- Batteria completa (3 container in parallelo): 7 run, **9/9 test `CLEAN`**, 0 OD (`order_summary.txt`).

