# Nota Build — `laststance_react-typescript-todomvc-2022`

- **Commit $t_0$:** `171ce174e849243726fc8c2ee2ea5444141d8a4a` (ultimo commit in `commits_analysislaststance_react-typescript-todomvc-2022_only_gui.xlsx`, 2024-01-20)
- **Framework:** Cypress 13.5.0 (`cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1`)
- **Tag immagine Docker:** `e2e-todomvc`

## Build e configurazione
- Installazione con `pnpm@8` (`pnpm-lock.yaml` v6.0): `pnpm install --frozen-lockfile`.
- Build produzione Vite (`pnpm run build` -> `build/`) servita con `/app/node_modules/.bin/serve -s build -l 3000`.
- Esecuzione batteria completa con 3 container in parallelo: 7 run, 16/16 test `CLEAN`, 0 OD (`order_summary.txt`).

