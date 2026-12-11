# Nota da Riprendere — `opensumi_core` (`e2e-opensumi`)

- **Commit $t_0$:** `6e1d394b9fc6e035399cd5c34d901df268adfaed`
- **Stato:** Batteria interrotta manualmente il `2026-12-11` alle `21:03` (nessun container rimasto attivo).

## Run già completate e salvate in `results/order/6e1d394b9fc6e035399cd5c34d901df268adfaed/order_runs.csv`

- `NORMAL_1` — 54 test (`38 OK`, `16 Fail`, 880s)
- `NORMAL_2` — 54 test (`38 OK`, `16 Fail`, 884s)
- `NORMAL_3` — 54 test (`39 OK`, `15 Fail`, 890s)
- `REVERSE` — 54 test (`38 OK`, `16 Fail`, 889s)
- `RANDOM_3_s103` — 54 test (`38 OK`, `16 Fail`, 877s) *(eseguita in precedenza il `2026-12-10`)*

## Cosa manca da eseguire

Mancano **solo 2 run `RANDOM`** (`RANDOM_1_s101` e `RANDOM_2_s102`), l'analisi con `analyzer.py` e gli eventuali `ISOLATED` sui file candidati OD:

```bash
cd 02-E2EGit-TestE2E

# 1. Eseguire le 2 run RANDOM mancanti (circa 15 min l'una, eseguibili anche in parallelo)
docker run --rm --init --ipc=host --name e2e-opensumi-RANDOM_1_s101 \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/opensumi_core/results:/opt/e2e/results" \
  -v "$PWD/repositories/nodejs/playwright/opensumi_core/docker/config.json:/opt/e2e/config.json:ro" \
  -e PYTHONPATH=/opt/e2e/interfaccia \
  e2e-opensumi python3 -m ordine.runner RANDOM_1_s101 RANDOM 101

docker run --rm --init --ipc=host --name e2e-opensumi-RANDOM_2_s102 \
  -v "$PWD/scripts/interfaccia:/opt/e2e/interfaccia:ro" \
  -v "$PWD/repositories/nodejs/playwright/opensumi_core/results:/opt/e2e/results" \
  -v "$PWD/repositories/nodejs/playwright/opensumi_core/docker/config.json:/opt/e2e/config.json:ro" \
  -e PYTHONPATH=/opt/e2e/interfaccia \
  e2e-opensumi python3 -m ordine.runner RANDOM_2_s102 RANDOM 102

# 2. Analizzare i risultati e verificare eventuali candidati OD per la fase ISOLATED
python3 scripts/interfaccia/ordine/analyzer.py \
  repositories/nodejs/playwright/opensumi_core/results/order/6e1d394b9fc6e035399cd5c34d901df268adfaed
```

