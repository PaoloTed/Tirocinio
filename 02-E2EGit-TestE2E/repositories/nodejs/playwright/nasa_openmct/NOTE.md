# Nota — `nasa_openmct`

- **Stato:** funzionante e già buildata (`e2e-openmct`), smoke test OK (`2/2 PASS`), ma **rimandata** perché lunga.
- **Motivo:** la suite stabile Playwright contiene **64 file di test** (~35–40 minuti per ondata da 3 container, quindi ~1h30–2h totali per 7 run + eventuale `ISOLATED`).

## Comando per rilanciarla (da `02-E2EGit-TestE2E`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-openmct repositories/nodejs/playwright/nasa_openmct/results 3
```

