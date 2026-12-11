# Motivo scarto — `tryghost/ghost`

- **Commit $t_0$ (DB `E2EGit_e2e.db`):** `0cd8547e2350f74d41cd927fda7e0286685fe256` (`2024-03-28`)
- **Stato:** Scartata (`NonFunz`)

## Perché non funziona in ambiente isolato Docker
Anche dopo aver compilato l'intero monorepo (`yarn install --frozen-lockfile`, `yarn nx run ghost-admin:build:dev`, `yarn build`), la suite Playwright di `ghost/core` (`NODE_ENV=testing-browser npx playwright test --project=admin`) fallisce già in fase di discovery (`--list`) con:

```text
Error: Command failed: stripe listen --print-secret --api-key undefined
/bin/sh: 1: stripe: not found
```

Le fixture Playwright (`ghost/core/test/e2e-browser/fixtures/ghost-test.js`) richiedono la **Stripe CLI** e **chiavi API Stripe reali** (`STRIPE_PUBLISHABLE_KEY` / `STRIPE_SECRET_KEY`, usate anche in `.github/workflows/ci.yml`) senza fallback mock locale.
