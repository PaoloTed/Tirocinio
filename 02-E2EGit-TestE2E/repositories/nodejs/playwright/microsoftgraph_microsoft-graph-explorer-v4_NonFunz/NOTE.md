# microsoftgraph_microsoft-graph-explorer-v4 — NonFunz

- **Commit T0:** `b99029eb89171b9b927686f1377b3400f5d54e61`
- **Motivo scarto:**
  1. Tutti i 5 file UI Playwright (`src/tests/ui/anonymous-experiences/*.spec.ts`, `responsiveness/mobile-responsive.spec.ts`) contengono 64 asserzioni `toMatchSnapshot()` con baseline esclusivamente Windows (`*-win32.png`), che falliscono sistematicamente su Linux/Docker per assenza delle snapshot `-linux.png`.
  2. Diversi test navigano verso URL esterni live (`developer.microsoft.com`, `github.com/login`, `learn.microsoft.com`) e dipendono dagli endpoint MS Graph API.
  3. L'unico test senza snapshot (`accessibility.spec.ts`) contiene 1 solo test, non significativo per analisi di dipendenza dall'ordine.

