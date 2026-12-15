# Nota Build — `primer_react`

- **Commit $t_0$:** `e421f32002ad07582d0221862f7afb6e8afbbc51` (ultimo commit in `commits_analysisprimer_react_only_gui.xlsx`, 2024-10-22)
- **Framework:** Playwright 1.47.2 (`mcr.microsoft.com/playwright:v1.47.2-jammy`)
- **Tag immagine Docker:** `e2e-primer-react`

## Build e configurazione
- `npm ci && npm run build && npm run build:storybook` genera lo Storybook statico in `/app/docs/public/storybook`.
- Servito in runtime con `python3 -m http.server 6006 --directory /app/docs/public/storybook` (con `CI=` in `test_cmd` così che `e2e/test-helpers/storybook.ts` richieda `/iframe.html` invece di `/iframe`).
- Eseguita l'intera suite di 60 file su tema `light` (`--grep 'light axe @aat'`, 415 test unici): 7 run, **413 `CLEAN`**, 2 `OTHER` (skip), 0 OD (`order_summary.txt`).

