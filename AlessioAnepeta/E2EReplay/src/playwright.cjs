'use strict';
// Lettura dei report JSON di Playwright, classificazione del sintomo e confronto fra versioni.
// I conteggi sono ricostruiti dai risultati dei singoli test, non dal campo "stats":
// nei report di versioni vecchie (es. 1.35, 1.38) quel campo manca.
const path = require('node:path');

const ANSI = /\x1B\[[0-9;]*[A-Za-z]/g;
const pulisci = (t) => String(t || '').replace(ANSI, '');

// Sintomo osservabile del fallimento. E' un'etichetta euristica sul messaggio, non una diagnosi della causa.
function sintomo(messaggio) {
  const t = pulisci(messaggio);
  if (!t.trim()) return { categoria: 'sconosciuto', dettaglio: 'nessun_messaggio' };
  const testa = t.split('\n').slice(0, 4).join('\n');
  if (/strict mode violation/i.test(t)) return { categoria: 'locatore', dettaglio: 'strict_mode_violation' };
  if (/Screenshot comparison failed|snapshot doesn'?t exist|toHaveScreenshot|toMatchSnapshot|Snapshot comparison failed/i.test(t)) {
    return { categoria: 'asserzione', dettaglio: 'snapshot_visivo' };
  }
  if (/\bexpect\([^)]*\)\s*\.\s*(not\s*\.\s*)?to[A-Z]\w*/.test(testa) || /^\s*(Error:\s*)?expect\(/m.test(testa)) {
    if (/element\(s\) not found|waiting for (locator|getBy|selector)|Timeout .*waiting for/i.test(t)) {
      return { categoria: 'locatore', dettaglio: 'expect_su_elemento_non_trovato' };
    }
    return { categoria: 'asserzione', dettaglio: 'expect_valore_diverso' };
  }
  // Il test agisce o valuta codice nella pagina mentre la pagina sta navigando, si e staccata o e stata chiusa: sincronizzazione tra test e navigazione.
  if (/Execution context was destroyed/i.test(t)) return { categoria: 'navigazione', dettaglio: 'contesto_distrutto' };
  if (/Frame was detached|frame got detached/i.test(t)) return { categoria: 'navigazione', dettaglio: 'frame_staccato' };
  if (/Target (page, context or browser )?has been closed|Navigation (failed because page was closed|interrupted)/i.test(t)) return { categoria: 'navigazione', dettaglio: 'pagina_chiusa' };
  if (/\b(locator|page|frame|elementHandle)\.\w+:\s*(Timeout|Error)|waiting for (locator|getBy|selector)|waitForSelector/i.test(t)) {
    return { categoria: 'locatore', dettaglio: 'azione_su_elemento' };
  }
  if (/launched a headed browser without having a XServer|Missing X server or \$DISPLAY/i.test(t)) return { categoria: 'ambiente', dettaglio: 'display_assente' };
  if (/Executable doesn'?t exist|browserType\.launch|Host system is missing dependencies|Failed to launch/i.test(t)) return { categoria: 'ambiente', dettaglio: 'browser_non_avviabile' };
  if (/net::ERR_|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/.test(t)) return { categoria: 'ambiente', dettaglio: 'connessione' };
  if (/Test timeout of \d+ms exceeded/i.test(t)) return { categoria: 'timeout', dettaglio: 'timeout_del_test' };
  if (/AssertionError|\bExpected\b[\s\S]*\bReceived\b|toBe\(|toEqual\(/.test(t)) return { categoria: 'asserzione', dettaglio: 'assert_generica' };
  return { categoria: 'altro', dettaglio: 'non_classificato' };
}

function estraiJson(testo) {
  const t = String(testo || '');
  try {
    return JSON.parse(t);
  } catch {
    const i = t.indexOf('{"config"');
    const j = t.lastIndexOf('}');
    if (i >= 0 && j > i) {
      try {
        return JSON.parse(t.slice(i, j + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// Trasforma il report in un elenco piatto di test con identita stabile fra versioni.
// repoRoot permette di ottenere i percorsi dei file di test relativi al repository.
function leggiReport(report, { repoRoot = null } = {}) {
  const radiceTest = report?.config?.rootDir || null;
  const progetti = (report?.config?.projects || []).map((p) => p.name || '');
  const test = [];
  const visita = (suite, sopra) => {
    const nome = suite.title || '';
    // Il suite di primo livello ha come titolo il file: non fa parte del percorso del test.
    const percorso = suite.file && sopra === null ? [] : nome ? [...(sopra || []), nome] : sopra || [];
    for (const spec of suite.specs || []) {
      for (const t of spec.tests || []) {
        const ris = t.results || [];
        const ultimo = ris[ris.length - 1];
        let stato;
        if (t.status === 'skipped' || ultimo?.status === 'skipped') stato = 'saltato';
        else if (!ultimo) stato = 'non_eseguito';
        else if (t.status === 'expected') stato = 'passato';
        else if (t.status === 'flaky') stato = 'instabile';
        else if (t.status === 'unexpected') stato = 'fallito';
        else stato = ultimo.status === 'passed' ? 'passato' : 'fallito';
        const file = spec.file || suite.file || '';
        let fileRepo = file;
        if (radiceTest && repoRoot) {
          const assoluto = path.isAbsolute(file) ? file : path.join(radiceTest, file);
          fileRepo = path.relative(repoRoot, assoluto).split(path.sep).join('/');
        }
        const messaggio = pulisci(ultimo?.error?.message || ultimo?.errors?.[0]?.message || '').trim();
        const progetto = t.projectName || '';
        test.push({
          id: [file, ...percorso, spec.title, progetto].join(' > '),
          file: fileRepo,
          titolo: [...percorso, spec.title].join(' > '),
          progetto,
          stato,
          riga: spec.line ?? null,
          durataMs: ultimo?.duration ?? null,
          messaggio: messaggio.slice(0, 600),
          sintomo: stato === 'fallito' ? sintomo(messaggio) : null,
        });
      }
    }
    for (const s of suite.suites || []) visita(s, percorso);
  };
  for (const s of report?.suites || []) visita(s, null);
  const conta = (stato) => test.filter((t) => t.stato === stato).length;
  return {
    progetti,
    test,
    conteggi: {
      totale: test.length,
      passati: conta('passato'),
      falliti: conta('fallito'),
      saltati: conta('saltato'),
      instabili: conta('instabile'),
      nonEseguiti: conta('non_eseguito'),
    },
    erroriGlobali: (report?.errors || []).map((e) => pulisci(e.message).slice(0, 300)),
  };
}

// Sceglie i progetti (browser) da eseguire. Con "chromium" si usano solo quelli che lo dichiarano nel nome.
function scegliProgetti(nomiProgetti, modalita = 'chromium') {
  const nomi = nomiProgetti.filter((n) => n !== '');
  if (modalita !== 'chromium' || nomi.length === 0) return { nomi: [], tutti: true, motivo: nomi.length ? 'modalita_tutti' : 'nessun_progetto_dichiarato' };
  const chromium = nomi.filter((n) => /chrom/i.test(n));
  if (chromium.length) return { nomi: chromium, tutti: false, motivo: 'chromium' };
  return { nomi: [], tutti: true, motivo: 'nessun_progetto_chromium' };
}

// Esito aggregato di una esecuzione: valida anche con test falliti, ma non se non ha eseguito nulla.
function valuta(letto) {
  const c = letto.conteggi;
  const eseguiti = c.passati + c.falliti + c.instabili;
  const avvisi = [];
  if (!eseguiti) return { valida: false, avvisi: ['nessun_test_eseguito'] };
  const amb = letto.test.filter((t) => t.sintomo?.categoria === 'ambiente');
  // Un test che non riesce nemmeno ad avviare il browser (o non ha un display per il browser con finestra) non e un esito del test:
  // se quasi tutti i fallimenti sono di questo tipo la suite non ha esercitato l'applicazione, anche se qualche test passa.
  const avvio = amb.filter((t) => t.sintomo.dettaglio === 'browser_non_avviabile' || t.sintomo.dettaglio === 'display_assente');
  if (c.falliti > 0 && avvio.length / c.falliti >= 0.9) {
    return { valida: false, avvisi: [avvio.some((t) => t.sintomo.dettaglio === 'display_assente') ? 'display_assente' : 'browser_non_avviabile'] };
  }
  if (c.falliti > 0 && amb.length / c.falliti >= 0.9 && c.passati === 0) {
    const browser = amb.filter((t) => t.sintomo.dettaglio === 'browser_non_avviabile').length;
    return { valida: false, avvisi: [browser ? 'browser_non_avviabile' : 'tutti_i_test_falliti_per_connessione'] };
  }
  return { valida: true, avvisi };
}

// Confronto fra due versioni consecutive: transizioni passato->fallito e correzioni.
function confronta(vecchia, nuova) {
  const mappa = new Map(vecchia.map((t) => [t.id, t]));
  const transizioni = [];
  const correzioni = [];
  for (const t of nuova) {
    const v = mappa.get(t.id);
    if (!v) continue;
    if (v.stato === 'passato' && t.stato === 'fallito') transizioni.push({ prima: v, dopo: t });
    else if (v.stato === 'fallito' && t.stato === 'passato') correzioni.push({ prima: v, dopo: t });
  }
  return { transizioni, correzioni };
}

// Andamento di un test lungo le versioni complete, in ordine cronologico (dalla piu vecchia alla piu recente).
// "gradino": cambia una sola volta (es. passa, passa, fallisce): compatibile con una modifica introdotta.
// "alternante": cambia piu volte (es. fallisce, passa, passa, fallisce): tipico di instabilita o dell'ambiente.
function classificaAndamento(stati) {
  const utili = stati.filter((s) => s === 'passato' || s === 'fallito');
  let cambi = 0;
  for (let i = 1; i < utili.length; i++) if (utili[i] !== utili[i - 1]) cambi++;
  return { tipo: cambi <= 1 ? 'gradino' : 'alternante', cambi, osservazioni: utili.length };
}

// Sintomo di un test gia salvato in un file di versione: se era "altro" o "sconosciuto" e c'e il messaggio, si riclassifica con le regole attuali
// (le regole migliorano: i dati vecchi ne approfittano senza rieseguire). I sintomi gia riconosciuti non cambiano.
function sintomoAggiornato(t) {
  if (!t || t.stato !== 'fallito') return (t && t.sintomo) || null;
  const s = t.sintomo || null;
  if (s && !['altro', 'sconosciuto'].includes(s.categoria)) return s;
  return t.messaggio ? sintomo(t.messaggio) : s;
}

module.exports = { sintomoAggiornato, classificaAndamento, sintomo, estraiJson, leggiReport, scegliProgetti, valuta, confronta, pulisci };
