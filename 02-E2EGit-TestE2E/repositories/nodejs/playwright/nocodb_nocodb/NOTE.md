# Nota — `nocodb_nocodb`

- **Stato:** funzionante e già buildata (`e2e-nocodb`), ma **rimandata** perché molto lunga.
- **Motivo:** la suite Playwright contiene **55 file di test** (~1 file/minuto, quindi ~45–50 minuti a run). Con 9 run a parallelismo 2 servono circa **3,5–4 ore totali**.
- **Valore:** ottimo candidato per Order-Dependency (app full-stack con DB SQLite condiviso tra i test), da eseguire quando si può lasciare il PC acceso in background.

## Comando per rilanciarla (da `02-E2EGit-TestE2E`)

```bash
python3 scripts/interfaccia/run_battery_docker.py e2e-nocodb repositories/nodejs/playwright/nocodb_nocodb/results 2
```

