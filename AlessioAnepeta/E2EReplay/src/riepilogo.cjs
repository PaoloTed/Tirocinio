'use strict';
// Riepilogo di una campagna: imbuto a fasi, una riga per applicazione, elenco delle transizioni.
// Unita tenute distinte: applicazioni, versioni (commit), esecuzioni di test, transizioni candidate.
const fs = require('node:fs');
const path = require('node:path');
const { slug } = require('./ispezione.cjs');
const { VERSIONE, DATA } = require('./versione.cjs');
const { scriviHtml } = require('./html.cjs');

const FASI = ['ispezione', 'clone', 'installazione', 'raccolta', 'browser', 'suite', 'baseline_valida', 'storico_1', 'storico_5'];
const NOMI_FASE = {
  ispezione: 'ispezionate',
  clone: 'clone e checkout riusciti',
  installazione: 'installazione completata',
  raccolta: 'test raccolti (entro il limite)',
  browser: 'browser pronto',
  suite: 'suite eseguita',
  baseline_valida: 'baseline avviata',
  storico_1: 'almeno 1 versione storica completa',
  storico_5: 'almeno 5 versioni complete (baseline inclusa)',
};

const csv = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const riga = (...c) => c.map(csv).join(',');

function leggiEsiti(outDir) {
  const base = path.join(outDir, 'app');
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base)
    .map((d) => path.join(base, d, 'esito.json'))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
}

// Ultime righe dell'ultimo log di un'applicazione, senza byte di controllo e codici colore.
function codaUltimoLog(dirApp, righe = 60) {
  const dl = path.join(dirApp, 'log');
  if (!fs.existsSync(dl)) return null;
  const files = fs.readdirSync(dl).map((f) => ({ f, t: fs.statSync(path.join(dl, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  if (!files.length) return null;
  const testo = fs.readFileSync(path.join(dl, files[0].f), 'utf8')
    .replace(/\x1B\[[0-9;]*[A-Za-z]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g, '');
  return { file: files[0].f, righe: testo.split(/\r?\n/).filter((x) => x.trim()).slice(-righe).map((x) => x.slice(0, 220)) };
}

// arresti.txt: per ogni applicazione che non e arrivata in fondo, il motivo registrato e le ultime righe del log.
// Per quelle con baseline avviata, le versioni storiche bloccate raggruppate per causa.
function scriviArresti(outDir, esiti) {
  const out = [];
  for (const e of esiti) {
    const amb = e.ambiente || {};
    const intest = `=== ${e.progetto}  classe=${e.classe}  node=${amb.node || '-'}  engines=${amb.engineRichiesto || '-'}`;
    if (e.arresto) {
      out.push(intest, `ARRESTO ${e.arresto.fase}:${e.arresto.causa}`, e.arresto.dettaglio || '');
      const coda = codaUltimoLog(path.join(outDir, 'app', slug(e.progetto)));
      if (coda) out.push(`--- ultime righe di ${coda.file}`, ...coda.righe);
      out.push('');
    } else if (e.storico && e.storico.bloccate) {
      out.push(intest, `baseline avviata; storico ${e.storico.complete}/${e.storico.considerate}; arresto dello storico: ${e.storico.arrestoStorico || 'nessuno'}`);
      const gruppi = new Map();
      for (const v of e.storico.versioni || []) {
        if (v.esito !== 'bloccata' || !v.arresto) continue;
        const k = `${v.arresto.fase}:${v.arresto.causa}`;
        const g = gruppi.get(k) || { n: 0, esempio: v.arresto.dettaglio || '' };
        g.n++;
        gruppi.set(k, g);
      }
      for (const [k, g] of gruppi) out.push(`  versioni bloccate ${k} x${g.n}: ${String(g.esempio).slice(0, 200)}`);
      out.push('');
    }
  }
  fs.writeFileSync(path.join(outDir, 'arresti.txt'), out.length ? out.join('\n') : 'Nessun arresto registrato.\n');
}

function riepiloga(outDir) {
  const esiti = leggiEsiti(outDir);
  const tentate = esiti.filter((e) => e.fasiRaggiunte.includes('clone') || e.arresto?.fase !== 'selezione');
  const imbuto = {};
  for (const f of FASI) imbuto[f] = esiti.filter((e) => e.fasiRaggiunte.includes(f)).length;
  const perClasse = {};
  for (const e of esiti) perClasse[e.classe || 'non_ispezionata'] = (perClasse[e.classe || 'non_ispezionata'] || 0) + 1;
  const arresti = {};
  for (const e of esiti) {
    if (!e.arresto) continue;
    const k = `${e.arresto.fase}:${e.arresto.causa}`;
    arresti[k] = (arresti[k] || 0) + 1;
  }
  const righe = esiti.map((e) => ({
    progetto: e.progetto,
    rischi: (e.motivi || []).filter((m) => m.tipo === 'rischio').map((m) => m.codice).join(' '),
    installazioneSenzaScript: Boolean(e.installazioneSenzaScript),
    installazioneLockfileAggiornato: Boolean(e.installazioneLockfileAggiornato),
    righeLockModificate: e.installazioneLockfileAggiornato ? e.installazioneLockfileAggiornato.righeModificate ?? null : null,
    baselineSuSitoRemoto: e.fasiRaggiunte.includes('baseline_valida') && (e.motivi || []).some((m) => m.codice === 'url_remoto_nei_test' || m.codice === 'url_remoto_nel_config'),
    commit: e.commit,
    classe: e.classe,
    punteggio: e.punteggio ?? null,
    baselineValida: e.fasiRaggiunte.includes('baseline_valida'),
    passati: e.baseline?.conteggi?.passati ?? null,
    falliti: e.baseline?.conteggi?.falliti ?? null,
    esecuzioniBaseline: e.baseline?.conteggi?.totale ?? null,
    versioniConsiderate: e.storico?.considerate ?? 0,
    versioniCompleteStoriche: e.storico?.complete ?? 0,
    versioniBloccate: e.storico?.bloccate ?? 0,
    transizioniCandidate: e.transizioni?.length ?? 0,
    arresto: e.arresto ? `${e.arresto.fase}:${e.arresto.causa}` : e.storico?.arrestoStorico ? `storico:${e.storico.arrestoStorico}` : 'nessuno',
    durataSec: e.durataSec ?? null,
    concluso: e.concluso,
  }));
  const transizioni = esiti.flatMap((e) => (e.transizioni || []).map((t) => ({ progetto: e.progetto, ...t })));
  const riepilogo = {
    schema: 'e2ereplay/riepilogo',
    versioneStrumento: `${VERSIONE} (${DATA})`,
    generato: new Date().toISOString(),
    applicazioniConEsito: esiti.length,
    applicazioniNonConcluse: esiti.filter((e) => !e.concluso).length,
    perClasse,
    imbuto,
    arrestiPerFaseECausa: arresti,
    versioniStoricheComplete: esiti.reduce((a, e) => a + (e.storico?.complete ?? 0), 0),
    baselineValideSuCodiceLocale: righe.filter((r) => r.baselineValida && !r.baselineSuSitoRemoto).length,
    // Una baseline senza test passati e avviata (la suite gira) ma non puo produrre finestre passa -> fallisce: si conta a parte.
    baselineValideConPassati: righe.filter((r) => r.baselineValida && !r.baselineSuSitoRemoto && (r.passati ?? 0) > 0).length,
    installazioniConLockfileAggiornato: righe.filter((r) => r.installazioneLockfileAggiornato).length,
    transizioniCandidate: transizioni.length,
    transizioniConTestInvariato: transizioni.filter((t) => t.testModificato === false).length,
    transizioniGradinoConTestInvariato: transizioni.filter((t) => t.regressioneCandidata === true).length,
    righe,
    avvertenza: 'Le transizioni sono candidate: nessuna e confermata senza ripetizione. Un arresto non e un test fallito. Una baseline avviata puo contenere test falliti.',
  };
  fs.writeFileSync(path.join(outDir, 'riepilogo.json'), JSON.stringify(riepilogo, null, 2));
  scriviArresti(outDir, esiti);

  const intest = ['progetto', 'commit', 'classe', 'punteggio', 'rischi', 'baselineValida', 'baselineSuSitoRemoto', 'installazioneSenzaScript', 'installazioneLockfileAggiornato', 'righeLockModificate', 'passati', 'falliti', 'esecuzioniBaseline', 'versioniConsiderate', 'versioniCompleteStoriche', 'versioniBloccate', 'transizioniCandidate', 'arresto', 'durataSec'];
  fs.writeFileSync(path.join(outDir, 'tabella.csv'), [riga(...intest), ...righe.map((r) => riga(...intest.map((k) => r[k])))].join('\n') + '\n');
  const ti = ['progetto', 'daVersione', 'aVersione', 'adiacente', 'file', 'titolo', 'progettoBrowser', 'sintomo', 'dettaglioSintomo', 'testModificato', 'configModificata', 'tipoAndamento', 'regressioneCandidata', 'messaggio'];
  fs.writeFileSync(
    path.join(outDir, 'transizioni.csv'),
    [riga(...ti), ...transizioni.map((t) => riga(t.progetto, t.daVersione, t.aVersione, t.adiacente, t.file, t.titolo, t.progettoBrowser, t.sintomo?.categoria, t.sintomo?.dettaglio, t.testModificato, t.configModificata, t.tipoAndamento, t.regressioneCandidata, t.messaggio))].join('\n') + '\n',
  );

  const md = [];
  md.push('# Riepilogo campagna E2EReplay', '', `Versione dello strumento: ${VERSIONE} (${DATA}).`, '');
  md.push(`Applicazioni con un esito: **${esiti.length}** (non concluse: ${riepilogo.applicazioniNonConcluse}). Classi assegnate: ${Object.entries(perClasse).map(([k, v]) => `${k} ${v}`).join(', ')}.`, '');
  md.push('## Imbuto (applicazioni)', '', '| Fase raggiunta | Applicazioni |', '| --- | ---: |');
  for (const f of FASI) md.push(`| ${NOMI_FASE[f]} | ${imbuto[f]} |`);
  md.push('', `Baseline avviate su codice locale (escluse quelle ottenute su un sito remoto): **${riepilogo.baselineValideSuCodiceLocale}**, di cui utilizzabili (almeno un test passato) **${riepilogo.baselineValideConPassati}**.`, 'L\'imbuto conta applicazioni, non versioni: una app con cinque versioni complete conta una volta.', '');
  md.push('## Dove si fermano le applicazioni', '', '| Fase:causa | Applicazioni |', '| --- | ---: |');
  for (const [k, v] of Object.entries(arresti).sort((a, b) => b[1] - a[1])) md.push(`| ${k} | ${v} |`);
  md.push('', '## Una riga per applicazione', '', '| Applicazione | Classe | Rischi dichiarati | Baseline | Storico (complete/considerate) | Transizioni | Arresto |', '| --- | --- | --- | --- | --- | ---: | --- |');
  for (const r of righe) {
    const base = r.baselineValida ? `${r.passati} passati, ${r.falliti} falliti${r.baselineSuSitoRemoto ? ' (su sito remoto: non confrontabile)' : ''}${r.installazioneSenzaScript ? ' (installazione senza script)' : ''}${r.installazioneLockfileAggiornato ? ' (lockfile aggiornato: dipendenze non esattamente quelle del commit)' : ''}${r.passati === 0 ? ' (nessun test passato: non produce finestre)' : ''}` : 'non valida';
    md.push(`| ${r.progetto} | ${r.classe} | ${r.rischi || '-'} | ${base} | ${r.versioniCompleteStoriche}/${r.versioniConsiderate} | ${r.transizioniCandidate} | ${r.arresto} |`);
  }
  md.push('', '## Transizioni candidate passato → fallito', '');
  if (!transizioni.length) md.push('Nessuna.');
  else {
    md.push('| Applicazione | Test | Sintomo | Test modificato | Andamento | Adiacenti |', '| --- | --- | --- | --- | --- | --- |');
    for (const t of transizioni) md.push(`| ${t.progetto} | ${t.file} › ${t.titolo} | ${t.sintomo?.categoria}/${t.sintomo?.dettaglio} | ${t.testModificato} | ${t.tipoAndamento} | ${t.adiacente} |`);
  }
  md.push('', `> ${riepilogo.avvertenza}`, '');
  fs.writeFileSync(path.join(outDir, 'riepilogo.md'), md.join('\n'));
  scriviHtml(path.join(outDir, 'riepilogo.md'));
  return riepilogo;
}

module.exports = { scriviArresti, riepiloga, leggiEsiti, FASI };
