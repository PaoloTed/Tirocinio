# Motivo scarto — `xdan/jodit`

- **Commit $t_0$ (DB `E2EGit_e2e.db`):** `d8edda4d3ad5c695e0d99c94f2d50ca5df85aaae` (`2024-03-18`)
- **Stato:** Scartata (`NonFunz`)

## Perché non è eseguibile con la pipeline Playwright
Nonostante in `E2EGit` / `nodejs.csv` risulti classificata come `Playwright`, al commit $t_0$ la repository **non contiene alcun riferimento a Playwright** (`0` occorrenze in tutto il codice e in `package.json`).
La suite E2E/visuale (`make screenshots-test`, `test/screenshots/bootstrap.screenshot.js`) usa invece **Puppeteer + Mocha + `expect-mocha-image-snapshot`** (test di confronto screenshot su immagini Docker dedicate) e Karma per gli unit test.
