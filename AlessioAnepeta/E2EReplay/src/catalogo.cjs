'use strict';
// Catalogo delle applicazioni eseguibili: quelle che la procedura e riuscita a far partire (baseline avviata), con provenienza e modo di esecuzione.
// Richiesto dal protocollo: l'elenco dei candidati (dati/candidati.json) non si tocca; le applicazioni che partono stanno in un file separato,
// con il bacino di origine, come sono state eseguite (Docker generico, con ricetta, con limiti di tempo) e se i test girano su codice locale o su siti remoti.
// `node e2ereplay.cjs catalogo` elenca il catalogo distribuito (dati/applicazioni_eseguibili.json) e non richiede campagne;
// `node e2ereplay.cjs catalogo --rigenera` lo ricostruisce dalle campagne in risultati/ (manutenzione).
const fs = require('node:fs');
const path = require('node:path');
const { raccogliApplicazioni, campagneRecenti, baselineSuSitoRemoto } = require('./finestre.cjs');

// "docker_con_ricetta" se la ricetta cambia come si prepara o si avvia l'applicazione; "docker_con_limiti_di_tempo" se cambia solo il budget.
function modoEsecuzione(ricetta) {
  if (!ricetta || typeof ricetta !== 'object') return 'docker_generico';
  const chiavi = Object.keys(ricetta).filter((k) => !['note', 'budget'].includes(k) && ricetta[k] !== null && ricetta[k] !== undefined && !(Array.isArray(ricetta[k]) && !ricetta[k].length));
  return chiavi.length ? 'docker_con_ricetta' : ricetta.budget && Object.keys(ricetta.budget).length ? 'docker_con_limiti_di_tempo' : 'docker_generico';
}

function costruisciCatalogo(campagne, candidati = []) {
  const perNome = new Map(candidati.map((c) => [String(c.progetto).toLowerCase(), c]));
  const { risultati } = raccogliApplicazioni(campagne, { escludiCasi: true });
  return risultati.filter((r) => (r.app.esito.fasiRaggiunte || []).includes('baseline_valida')).map((r) => {
    const e = r.app.esito;
    const cand = perNome.get(e.progetto.toLowerCase()) || {};
    const conteggi = (e.baseline && e.baseline.conteggi) || {};
    return {
      progetto: e.progetto,
      provenienza: { bacino: 'E2EGit.db: repository con Playwright JS/TS e al massimo 100 test (155 candidati)', commit_dataset: cand.commit_dataset || e.commit || null, fascia: cand.fascia || null, test_gui_dataset: cand.test_gui_totali ?? null },
      classe: e.classe || null,
      rischiDichiarati: (e.motivi || []).filter((m) => m.tipo === 'rischio').map((m) => m.codice),
      modoEsecuzione: modoEsecuzione(e.ricetta),
      ricetta: e.ricetta || null,
      codice: baselineSuSitoRemoto(e) ? 'sito_remoto' : 'locale',
      lockfileAggiornato: !!e.installazioneLockfileAggiornato,
      baseline: { passati: conteggi.passati ?? null, falliti: conteggi.falliti ?? null },
    };
  }).sort((a, b) => a.progetto.localeCompare(b.progetto));
}

function scriviCatalogo(dir, righe, { origine = '' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'applicazioni_eseguibili.json'), JSON.stringify({ schema: 'e2ereplay/applicazioni-eseguibili', generato: origine || 'node e2ereplay.cjs catalogo --rigenera', applicazioni: righe }, null, 2));
  const conta = (k) => righe.reduce((m, r) => ({ ...m, [r[k]]: (m[r[k]] || 0) + 1 }), {});
  const md = ['# Applicazioni eseguibili', '',
    `${righe.length} applicazioni con baseline avviata (la suite e partita e ha prodotto risultati), tra i candidati di \`dati/candidati.json\` (che non viene modificato). Per ciascuna: da dove viene, come e stata eseguita, se i test girano su codice locale o su siti remoti.`, '',
    `Modo di esecuzione: ${Object.entries(conta('modoEsecuzione')).map(([k, v]) => `${k} ${v}`).join(', ')}. Codice: ${Object.entries(conta('codice')).map(([k, v]) => `${k} ${v}`).join(', ')}.`, '',
    ...(righe.some((r) => r.lockfileAggiornato) ? [`Con lockfile aggiornato (dipendenze non esattamente quelle del commit): ${righe.filter((r) => r.lockfileAggiornato).map((r) => r.progetto).join(', ')}.`, ''] : []),
    ...(righe.some((r) => r.baseline.passati === 0) ? [`Senza test passati in baseline (il lotto \`eseguibili\` le salta): ${righe.filter((r) => r.baseline.passati === 0).map((r) => r.progetto).join(', ')}.`, ''] : []),
    '| Applicazione | Classe | Modo di esecuzione | Codice | Baseline (passati / falliti) |', '| --- | --- | --- | --- | --- |',
    ...righe.map((r) => `| ${r.progetto} | ${r.classe || '-'} | ${r.modoEsecuzione} | ${r.codice} | ${r.baseline.passati ?? '-'} / ${r.baseline.falliti ?? '-'} |`), ''];
  fs.writeFileSync(path.join(dir, 'applicazioni_eseguibili.md'), `${md.join('\n')}\n`);
  return righe.length;
}

// Il catalogo distribuito con lo strumento: letto cosi com'e, senza campagne.
function leggiCatalogo(file) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`Catalogo non leggibile (${file}): ${e.message}`); }
  if (!d || !Array.isArray(d.applicazioni)) throw new Error(`Catalogo non valido (${file}): manca l'elenco "applicazioni"`);
  return d.applicazioni;
}

// Le applicazioni che il lotto `eseguibili` esegue: almeno un test passato e al massimo 100 esecuzioni in baseline (come in E2EReplay.ps1).
function delLotto(righe) {
  return righe.filter((r) => r.baseline && r.baseline.passati > 0 && r.baseline.passati + (r.baseline.falliti || 0) <= 100);
}

// Elenco leggibile in terminale (le righe da stampare).
function testoElenco(righe) {
  const larghezza = (f, min) => Math.max(min, ...righe.map((r) => String(f(r)).length));
  const wP = larghezza((r) => r.progetto, 11), wC = larghezza((r) => r.classe || '-', 6), wK = larghezza((r) => r.codice || '-', 6);
  const base = (r) => `${r.baseline && r.baseline.passati != null ? r.baseline.passati : '-'} / ${r.baseline && r.baseline.falliti != null ? r.baseline.falliti : '-'}`;
  const nomi = (f) => righe.filter(f).map((r) => r.progetto).join(', ');
  const lotto = delLotto(righe);
  return [
    `Applicazioni del catalogo: ${righe.length} (baseline avviata: la suite e partita e ha prodotto risultati).`,
    `Il lotto "eseguibili" (campagna) ne esegue ${lotto.length}: almeno un test passato e al massimo 100 esecuzioni.`,
    '',
    `${'Applicazione'.padEnd(wP)}  ${'Classe'.padEnd(wC)}  ${'Codice'.padEnd(wK)}  Baseline (passati / falliti)`,
    ...righe.map((r) => `${r.progetto.padEnd(wP)}  ${String(r.classe || '-').padEnd(wC)}  ${String(r.codice || '-').padEnd(wK)}  ${base(r)}`),
    '',
    ...(righe.some((r) => r.baseline && r.baseline.passati === 0) ? [`Senza test passati (il lotto le salta): ${nomi((r) => r.baseline && r.baseline.passati === 0)}.`] : []),
    ...(righe.some((r) => r.baseline && r.baseline.passati > 0 && r.baseline.passati + (r.baseline.falliti || 0) > 100) ? [`Oltre 100 esecuzioni (si scelgono con -Solo e -MassimoTest): ${nomi((r) => r.baseline && r.baseline.passati > 0 && r.baseline.passati + (r.baseline.falliti || 0) > 100)}.`] : []),
    ...(righe.some((r) => r.lockfileAggiornato) ? [`Con lockfile aggiornato (dipendenze non esattamente quelle del commit): ${nomi((r) => r.lockfileAggiornato)}.`] : []),
    'Per eseguirne alcune: .\\E2EReplay.ps1 esegui -Solo owner/repo',
  ];
}

module.exports = { modoEsecuzione, costruisciCatalogo, scriviCatalogo, campagneRecenti, leggiCatalogo, delLotto, testoElenco };
