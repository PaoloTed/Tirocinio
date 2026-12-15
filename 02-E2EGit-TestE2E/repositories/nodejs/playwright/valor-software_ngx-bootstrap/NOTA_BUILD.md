# Nota Build — `valor-software_ngx-bootstrap`

- **Commit $t_0$:** `5b0fc2e5095d8365108d30fc17009d030a29ee64` (ultimo commit in `commits_analysisvalor-software_ngx-bootstrap_only_gui.xlsx`, 2024-10-17)
- **Framework:** Playwright 1.35.1 (`mcr.microsoft.com/playwright:v1.45.0-jammy` per Node 20 richiesto da Angular 18, + `npx playwright install chromium`)
- **Tag immagine Docker:** `e2e-ngx-bootstrap`

## Build e configurazione
- `npm ci --legacy-peer-deps && npx playwright install chromium && npx nx build ngx-bootstrap-docs` genera l'app statica in `/app/dist/apps/ngx-bootstrap`.
- Servita in runtime con `python3 -m http.server 4200 --directory /app/dist/apps` (`http://localhost:4200/ngx-bootstrap/`).
- Batteria completa (3 container in parallelo, progetto `chromium-all`, 6 file `.spec.ts`): 7 run, **84/84 test `CLEAN`**, 0 OD (`order_summary.txt`).

