# Nota Build — `vercel_turbo`

- **Commit $t_0$:** `ad6b88b0a711f9851013a1780865215e363136ab` (commit dataset E2EGit)
- **Framework:** Playwright 1.42.1 (`mcr.microsoft.com/playwright:v1.42.1-jammy`)
- **Tag immagine Docker:** `e2e-turbo`

## Build e configurazione
- Ricetta da `AlessioAnepeta/E2EReplay`: `corepack enable`, `cd /app/examples/with-svelte && pnpm install --frozen-lockfile`.
- `test_workdir`: `/app/examples/with-svelte/apps/web`, `test_cmd`: `npx playwright test --workers=1 --retries=0`.
- Batteria completa (3 container in parallelo, `21s`): **7 run**, **1 test unico** (`test.ts`): **1 `CLEAN`**, 0 `ALWAYS_FAIL`, 0 `NOD_FLAKY`, **0 OD**.
