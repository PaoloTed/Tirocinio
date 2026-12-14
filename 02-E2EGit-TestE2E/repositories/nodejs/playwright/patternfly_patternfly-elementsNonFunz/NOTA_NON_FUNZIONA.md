# Motivo scarto — `patternfly/patternfly-elements`

- **Commit $t_0$ (DB `E2EGit_e2e.db`):** `8e52f627cb33a0a9533cf3bea1e2fa944d5b49c3` (`2024-03-29`)
- **Stato:** Scartata (`NonFunz`)

## Perché non è eseguibile in Docker a $t_0$
1. **Bitrot esterno su CDN (`ga.jspm.io`) durante la build 11ty:**
   Il server usato dai test (`docs/demo/web-dev-server.demo.config.js`) serve la cartella `_site` generata da `npm run docs` (Eleventy). Il plugin `docs/_plugins/create-import-map.cjs` interroga live `https://ga.jspm.io` senza fissare la versione di `@patternfly/elements`, risolvendo oggi `@patternfly/elements@5.0.0` (pubblicata successivamente con breaking changes) e fallendo la build con:
   ```text
   Error: No './pf-card/pf-card.js' exports subpath defined in https://ga.jspm.io/npm:@patternfly/elements@5.0.0/
   ```
2. **Solo visual regression snapshots:** tutti i 31 file `elements/*/test/*.e2e.ts` contengono unicamente un test `snapshot` (`await componentPage.snapshot()`), senza test funzionali inter-file.
