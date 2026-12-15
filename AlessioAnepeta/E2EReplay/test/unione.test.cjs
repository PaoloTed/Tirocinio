'use strict';
// Unione dei risultati di "ripeti" nel riepilogo delle finestre.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('../src/finestre.cjs');

const sha = (n) => `s${n}`.padEnd(40, '0');
const T = (id, stato) => ({ id, file: 'e2e/a.spec.ts', titolo: id, progetto: 'chromium', stato, durataMs: 100, sintomo: stato === 'fallito' ? { categoria: 'asserzione', dettaglio: 'expect_valore_diverso' } : null, messaggio: '' });
const versione = (ordine, test_) => ({ sha: sha(ordine), ordine, test: test_, blobTest: { 'e2e/a.spec.ts': 'A1' }, blobConfig: 'C1' });
function app() {
  const versioni = [
    versione(2, [T('trans', 'passato'), T('inizio', 'fallito'), T('ok', 'passato')]),
    versione(1, [T('trans', 'passato'), T('inizio', 'fallito'), T('ok', 'passato')]),
    versione(0, [T('trans', 'fallito'), T('inizio', 'fallito'), T('ok', 'passato')]),
  ];
  return { esito: { progetto: 'o/app', classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: 2, complete: 2, bloccate: 0, versioni: [] }, arresto: null }, versioni };
}
const tent = (id, esiti) => esiti.split(' ').map((l, k) => ({ k: k + 1, esito: 'completa', risultati: { [id]: { stato: l === 'P' ? 'passato' : 'fallito', sintomo: null, durataMs: 10 } } }));
const unisci = (...liste) => liste.flat();
function ripetizioni(fall, prec, inizio = 'F F F F F') {
  return [
    { sha: sha(0), ruolo: 'fallimento', ids: ['trans', 'inizio'], modo: 'soli_falliti', tentativi: tent('trans', fall).map((t, k) => ({ ...t, risultati: { ...t.risultati, ...tent('inizio', inizio)[k].risultati } })) },
    { sha: sha(1), ruolo: 'precedente', ids: ['trans'], modo: 'suite_intera', tentativi: tent('trans', prec) },
  ];
}
const F_analizza = (vs) => F.analizzaApp({ esito: { progetto: 'o/app', classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: 2, complete: 2, bloccate: 0, versioni: [] }, arresto: null }, versioni: vs });
const finestraDi = (a, id) => a.finestre.find((f) => f.test === id);

test('senza ripetizioni nulla cambia: la transizione resta non_verificato e i falliti iniziali non hanno ripetizione', () => {
  const a = F.analizzaApp(app());
  assert.strictEqual(finestraDi(a, 'trans').ripetizione, 'non_verificato');
  assert.strictEqual(finestraDi(a, 'inizio').ripetizione, null);
  assert.strictEqual(F.aggrega(a.finestre).ripetizioni.transizioni.ripetute, 0);
});

test('transizione riprodotta (F F F F F / P P P P P) e fallimento iniziale riprodotto', () => {
  const a = F.analizzaApp(app(), { ripetizioni: ripetizioni('F F F F F', 'P P P P P') });
  const t = finestraDi(a, 'trans');
  assert.strictEqual(t.classe, 'passa_poi_fallisce');
  assert.strictEqual(t.ripetizione, 'transizione_riprodotta');
  assert.strictEqual(t.ripetizioneEsitiFallimento, 'F F F F F');
  assert.strictEqual(t.ripetizioneEsitiPrecedente, 'P P P P P');
  assert.strictEqual(finestraDi(a, 'inizio').ripetizione, 'fallimento_riprodotto');
  assert.strictEqual(finestraDi(a, 'ok').ripetizione, null);
  const r = F.aggrega(a.finestre).ripetizioni;
  assert.deepStrictEqual(r.transizioni, { finestre: 1, ripetute: 1, perVerdetto: { transizione_riprodotta: 1 } });
  assert.deepStrictEqual(r.falliti_dall_inizio, { finestre: 1, ripetute: 1, perVerdetto: { fallimento_riprodotto: 1 } });
});

test('caso DuckDuckGo: la stessa instabilita su entrambe le versioni da il verdetto instabile', () => {
  const a = F.analizzaApp(app(), { ripetizioni: ripetizioni('F P P P P', 'P P F P P') });
  assert.strictEqual(finestraDi(a, 'trans').ripetizione, 'instabile');
});

test('ripetizione bloccata (nessun tentativo utile) resta non_verificato', () => {
  const rip = [{ sha: sha(0), ruolo: 'fallimento', ids: ['trans'], tentativi: [{ k: 1, esito: 'bloccata', arresto: 'suite:report_assente' }] }];
  const a = F.analizzaApp(app(), { ripetizioni: rip });
  assert.strictEqual(finestraDi(a, 'trans').ripetizione, 'non_verificato');
});

test('scriviRisultati: imbuto con le ripetizioni, tabella delle transizioni e colonne del CSV', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-unione-'));
  F.scriviRisultati(dir, [F.analizzaApp(app(), { ripetizioni: ripetizioni('F P P P P', 'P P F P P') })]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.ok(!/non ancora implementate/.test(md));
  assert.match(md, /Transizioni con ripetizione eseguita \| 1 su 1 \(instabile 1\)/);
  assert.match(md, /Falliti dall'inizio con ripetizione eseguita \| 1 su 1 \(fallimento_riprodotto 1\)/);
  assert.match(md, /instabile \(fallisce: F P P P P; passava: P P F P P\)/);
  const csv = fs.readFileSync(path.join(dir, 'finestre.csv'), 'utf8').split('\n');
  assert.ok(csv[0].endsWith('ripetizione,ripetizioneEsitiFallimento,ripetizioneEsitiPrecedente,sintomo,remoto,senzaPassati,daData,aData,giorni,passiSoloDipendenze'));
  assert.ok(csv.some((l) => l.includes('instabile') && l.includes('F P P P P') && l.includes('P P F P P')));

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-unione-'));
  F.scriviRisultati(dir2, [F.analizzaApp(app())]);
  assert.match(fs.readFileSync(path.join(dir2, 'riepilogo-finestre.md'), 'utf8'), /nessuna: lanciare `ripeti`/);
});

test('leggiRipetizioni: legge i JSON della cartella, cartella assente = nessuna ripetizione', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-unione-'));
  fs.writeFileSync(path.join(dir, 'abc12345-fallimento.json'), JSON.stringify({ sha: 'abc', ruolo: 'fallimento', ids: ['x'], tentativi: [] }));
  assert.strictEqual(F.leggiRipetizioni(dir).length, 1);
  assert.deepStrictEqual(F.leggiRipetizioni(path.join(dir, 'assente')), []);
  assert.deepStrictEqual(F.leggiRipetizioni(null), []);
});

// ---------------------------------------------------------------------------------------------
// Piu campagne: una riga per applicazione
const { execFileSync } = require('node:child_process');
function scriviCampagna(radice, nome, applicazioni, versioneStrumento = '56.20 (2026-11-12)') {
  const dir = path.join(radice, nome);
  for (const [progetto, nVersioni] of Object.entries(applicazioni)) {
    const dirApp = path.join(dir, 'app', progetto.replace('/', '__'));
    fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
    const vs = [];
    for (let o = 0; o < nVersioni; o++) vs.push(versione(o, [T('t1', 'passato')]));
    vs.forEach((v) => fs.writeFileSync(path.join(dirApp, 'versioni', `${String(v.ordine).padStart(2, '0')}-${v.sha.slice(0, 8)}.json`), JSON.stringify(v)));
    fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto, classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: nVersioni - 1, complete: nVersioni - 1, bloccate: 0, versioni: [] }, arresto: null }));
  }
  fs.writeFileSync(path.join(dir, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento }));
  return dir;
}

test('raccogliApplicazioni: un\'applicazione in piu campagne si prende dalla campagna con piu versioni complete', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-agg-'));
  const A = scriviCampagna(radice, 'replay-20261111-100000', { 'o/x': 2, 'o/y': 3 });
  const B = scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 4, 'o/z': 2 });
  const { risultati, fonti } = F.raccogliApplicazioni([A, B]);
  assert.deepStrictEqual(risultati.map((r) => [r.app.esito.progetto, r.campagna]), [['o/x', 'replay-20261112-100000'], ['o/y', 'replay-20261111-100000'], ['o/z', 'replay-20261112-100000']]);
  const x = fonti.find((f) => f.progetto === 'o/x');
  assert.strictEqual(x.versioniComplete, 4);
  assert.deepStrictEqual(x.altre, [{ campagna: 'replay-20261111-100000', versioni: 2 }]);
  // a parita di versioni vince la campagna piu recente
  const C = scriviCampagna(radice, 'replay-20261113-100000', { 'o/y': 3 });
  assert.strictEqual(F.raccogliApplicazioni([A, B, C]).risultati.find((r) => r.app.esito.progetto === 'o/y').campagna, 'replay-20261113-100000');
});

test('campagneRecenti: solo le campagne replay-* prodotte da versioni che salvano l identificativo Git dei file di test', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-agg-'));
  scriviCampagna(radice, 'replay-20261108-100000', { 'o/x': 2 }, '56.5 (2026-11-09)');
  const nuova = scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 2 }, '56.20 (2026-11-12)');
  const dieci = scriviCampagna(radice, 'replay-20261112-110000', { 'o/x': 2 }, '56.10 (2026-11-12)');
  fs.mkdirSync(path.join(radice, 'replay-senza-config', 'app'), { recursive: true });
  fs.mkdirSync(path.join(radice, 'scelta-20261112-100000', 'app'), { recursive: true });
  assert.deepStrictEqual(F.campagneRecenti(radice), [nuova, dieci]);
  assert.deepStrictEqual(F.campagneRecenti(path.join(radice, 'assente')), []);
});

test('finestre con piu campagne: riepilogo unico con la tabella della provenienza', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-agg-'));
  const A = scriviCampagna(radice, 'replay-20261111-100000', { 'o/x': 2, 'o/y': 3 });
  const B = scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 4 });
  const out = path.join(radice, 'aggregato');
  const uscita = execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', A, B, '--out', out], { encoding: 'utf8' });
  assert.match(uscita, /Campagne unite: 2/);
  assert.match(uscita, /Applicazioni lette: 2/);
  const md = fs.readFileSync(path.join(out, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /Da quale campagna proviene ogni applicazione/);
  assert.match(md, /\| o\/x \| replay-20261112-100000 \| 4 \| replay-20261111-100000 \(2\) \|/);
  assert.match(md, /\| o\/y \| replay-20261111-100000 \| 3 \| - \|/);
  // --tutte equivale a elencarle
  const out2 = path.join(radice, 'aggregato2');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', '--tutte', radice, '--out', out2], { encoding: 'utf8' });
  assert.match(fs.readFileSync(path.join(out2, 'riepilogo-finestre.md'), 'utf8'), /\| o\/x \| replay-20261112-100000 \| 4 \|/);
  // una sola campagna: nessuna tabella di provenienza (comportamento di prima)
  const out3 = path.join(radice, 'singola');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', A, '--out', out3], { encoding: 'utf8' });
  assert.ok(!/Da quale campagna proviene/.test(fs.readFileSync(path.join(out3, 'riepilogo-finestre.md'), 'utf8')));
});

// ---------------------------------------------------------------------------------------------
test('falliti dall\'inizio: distingue chi resta fallito da chi viene corretto (caso Opencast: file di test invariato, versioni vecchie rosse, baseline verde)', () => {
  const vs = [
    versione(2, [T('resta', 'fallito'), T('corretto', 'fallito')]),
    versione(1, [T('resta', 'fallito'), T('corretto', 'fallito')]),
    versione(0, [T('resta', 'fallito'), T('corretto', 'passato')]),
  ];
  const a = F.analizzaApp({ esito: { progetto: 'o/app', classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: 2, complete: 2, bloccate: 0, versioni: [] }, arresto: null }, versioni: vs });
  assert.strictEqual(finestraDi(a, 'resta').motivo, 'resta_fallito');
  assert.strictEqual(finestraDi(a, 'corretto').motivo, 'poi_corretto');
  assert.deepStrictEqual(F.aggrega(a.finestre).fallitoDallInizio, { restaFallito: 1, poiCorretto: 1 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-unione-'));
  F.scriviRisultati(dir, [a]);
  assert.match(fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8'), /Dei 2 falliti dall'inizio: 1 restano falliti fino all'ultima osservazione, 1 passano nelle versioni piu recenti/);
});

test('finestre --tutte piu una campagna indicata (anche di una versione che non salva l identificativo Git)', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-agg-'));
  scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 3 }, '56.20 (2026-11-12)');
  scriviCampagna(radice, 'replay-20261108-100000', { 'o/vecchia': 4 }, '56.5 (2026-11-09)');
  const out = path.join(radice, 'agg');
  const uscita = execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', '--tutte', radice, path.join(radice, 'replay-20261108-100000'), '--out', out], { encoding: 'utf8' });
  assert.match(uscita, /Campagne unite: 2/);
  const md = fs.readFileSync(path.join(out, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /\| o\/vecchia \|/);
  assert.match(md, /\| o\/x \|/);
});

test('ricette: profonditaRicerca e un limite ammesso', () => {
  const { normalizza } = require('../src/ricette.cjs');
  assert.deepStrictEqual(normalizza('a/b', { budget: { profonditaRicerca: 3000 } }).budget, { profonditaRicerca: 3000 });
  assert.throws(() => normalizza('a/b', { budget: { profondita: 3000 } }), /chiave sconosciuta/);
});

// ---------------------------------------------------------------------------------------------
test('piu campagne: i casi noti (controllo positivo) sono esclusi dal campione; una campagna sola li analizza', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-agg-'));
  const A = scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 4 });
  const B = scriviCampagna(radice, 'replay-20261112-110000', { 'o/x': 5, 'o/caso': 4 });
  // marca l'applicazione o/caso come caso noto
  const esitoCaso = path.join(B, 'app', 'o__caso', 'esito.json');
  fs.writeFileSync(esitoCaso, JSON.stringify({ ...JSON.parse(fs.readFileSync(esitoCaso, 'utf8')), caso: 'mio-caso' }));
  const multi = F.raccogliApplicazioni([A, B], { escludiCasi: true });
  assert.deepStrictEqual(multi.risultati.map((r) => r.app.esito.progetto), ['o/x']);
  assert.deepStrictEqual(multi.esclusi, [{ progetto: 'o/caso', caso: 'mio-caso', campagna: 'replay-20261112-110000' }]);
  assert.deepStrictEqual(F.raccogliApplicazioni([B]).risultati.map((r) => r.app.esito.progetto), ['o/caso', 'o/x'], 'senza escludere (campagna singola) il caso c\'e');
  const out = path.join(radice, 'agg');
  const uscita = execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', A, B, '--out', out], { encoding: 'utf8' });
  assert.match(uscita, /Casi noti esclusi dal campione: mio-caso/);
  assert.match(fs.readFileSync(path.join(out, 'riepilogo-finestre.md'), 'utf8'), /Casi noti esclusi dal campione \(controllo positivo, da analizzare a parte\): mio-caso/);
  const singola = path.join(radice, 'singola');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', B, '--out', singola], { encoding: 'utf8' });
  assert.match(fs.readFileSync(path.join(singola, 'riepilogo-finestre.md'), 'utf8'), /\| o\/caso \|/);
});

test('tabella per applicazione: "Test distinti" e colonne di finestre dichiarate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-unione-'));
  F.scriviRisultati(dir, [F.analizzaApp(app())]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /\| Test distinti \| Finestre sempre passanti \| Finestre passa→fallisce \|/);
  assert.match(md, /la somma delle finestre puo superare il numero di test/);
});

// ---------------------------------------------------------------------------------------------
// "ultima" per finestre.cjs
test('finestre: "ultima" e la campagna piu recente nella cartella dei risultati (--radice), anche come percorso inesistente', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-ult-'));
  scriviCampagna(radice, 'replay-20261112-100000', { 'o/x': 3 });
  scriviCampagna(radice, 'replay-20261112-110000', { 'o/y': 3 });
  const out = path.join(radice, 'agg');
  const script = path.join(__dirname, '..', 'e2ereplay.cjs');
  execFileSync(process.execPath, [script, 'finestre', 'ultima', '--radice', radice, '--out', out], { encoding: 'utf8' });
  const md = fs.readFileSync(path.join(out, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /\| o\/y \|/);
  assert.ok(!/\| o\/x \|/.test(md), 'solo la campagna piu recente');
  // pagina HTML accanto al Markdown e puntatore (relativo alla cartella dei risultati) che E2EReplay.ps1 usa per aprirla
  assert.ok(fs.existsSync(path.join(out, 'riepilogo-finestre.html')), 'riepilogo-finestre.html');
  assert.strictEqual(fs.readFileSync(path.join(radice, 'ultimo-riepilogo.txt'), 'utf8').trim(), 'agg/riepilogo-finestre.html');
  const out2 = path.join(radice, 'agg2');
  execFileSync(process.execPath, [script, 'finestre', path.join(radice, 'ultima'), '--radice', radice, '--out', out2], { encoding: 'utf8' });
  assert.match(fs.readFileSync(path.join(out2, 'riepilogo-finestre.md'), 'utf8'), /\| o\/y \|/);
  // senza --radice "ultima" non si puo risolvere: errore chiaro
  assert.throws(() => execFileSync(process.execPath, [script, 'finestre', 'ultima'], { encoding: 'utf8', stdio: 'pipe' }), (e) => /ultima/.test(String(e.stderr)));
});


// ---------------------------------------------------------------------------------------------
// Caratterizzazione dei fallimenti e sottoinsieme su codice locale
test('caratterizzazione dei fallimenti: sintomo per gruppo (stabili, instabili, senza ripetizione, transizioni) e percentuali', () => {
  const S = (categoria, dettaglio) => ({ categoria, dettaglio });
  const Fall = (id, sint) => ({ ...T(id, 'fallito'), sintomo: sint });
  const vs = [2, 1, 0].map((o) => versione(o, [
    Fall('stab1', S('locatore', 'strict_mode_violation')), Fall('stab2', S('asserzione', 'expect_valore_diverso')), Fall('stab3', S('locatore', 'azione_su_elemento')),
    Fall('inst', S('timeout', 'timeout_del_test')), Fall('nonrip', S('altro', 'non_classificato')),
    o === 0 ? Fall('trans', S('asserzione', 'snapshot_visivo')) : T('trans', 'passato'), T('ok', 'passato')]));
  const a = F_analizza(vs);
  const rip = [{ sha: sha(2), ruolo: 'fallimento', ids: ['stab1', 'stab2', 'stab3', 'inst', 'nonrip'], tentativi: [
    ...tent('stab1', 'F F F F F').map((t, k) => ({ ...t, risultati: { ...t.risultati, ...tent('stab2', 'F F F F F')[k].risultati, ...tent('stab3', 'F F F F F')[k].risultati, ...tent('inst', 'P F P P P')[k].risultati, ...tent('nonrip', 'P P P P P')[k].risultati } }))] }];
  F.applicaRipetizioni(a.finestre, rip, sha(0));
  const car = F.aggrega(a.finestre).caratterizzazione;
  assert.deepStrictEqual(car.totali, { stabili: 3, instabili: 2, senza_ripetizione: 0, transizioni: 1 });
  const cat = Object.fromEntries(car.perCategoria.map((r) => [r.sintomo, r]));
  assert.strictEqual(cat.locatore.stabili, 2);
  assert.strictEqual(cat.asserzione.stabili, 1);
  assert.strictEqual(cat.asserzione.transizioni, 1);
  assert.strictEqual(cat.timeout.instabili, 1);
  assert.strictEqual(cat.altro.instabili, 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-sint-'));
  F.scriviRisultati(dir, [a]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /## Caratterizzazione dei fallimenti/);
  assert.match(md, /non e la causa/);
  assert.match(md, /Sui 3 falliti stabili: locatore 67%, asserzione 33%/);
  assert.match(md, /Non classificati \(altro, sconosciuto, senza messaggio\): 1 su 6/);
  assert.match(md, /\| locatore\/strict_mode_violation \| 1 \| 0 \| 0 \| 0 \| 1 \|/);
  const csv = fs.readFileSync(path.join(dir, 'finestre.csv'), 'utf8').split('\n');
  assert.ok(csv.some((l) => l.includes('stab1') && l.includes('locatore/strict_mode_violation')));
});

test('senza fallimenti non compare la sezione di caratterizzazione; sottoinsieme locale solo se ci sono applicazioni remote', () => {
  const buona = { esito: { progetto: 'o/buona', classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: 2, complete: 2, bloccate: 0, versioni: [] }, arresto: null }, versioni: [2, 1, 0].map((o) => versione(o, [T('ok', 'passato')])) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-sint-'));
  F.scriviRisultati(dir, [F.analizzaApp(buona)]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.ok(!/Caratterizzazione dei fallimenti/.test(md));
  assert.ok(!/Solo applicazioni su codice locale/.test(md));
  const remota = { esito: { ...buona.esito, progetto: 'o/remota', fasiRaggiunte: ['clone', 'baseline_valida'], motivi: [{ tipo: 'rischio', codice: 'url_remoto_nei_test' }] }, versioni: [2, 1, 0].map((o) => versione(o, [T('ok', 'passato'), T('rosso', 'fallito')])) };
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-sint-'));
  F.scriviRisultati(dir2, [F.analizzaApp(buona), F.analizzaApp(remota)]);
  const md2 = fs.readFileSync(path.join(dir2, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md2, /### Solo applicazioni su codice locale \(1 applicazioni, 1 finestre\)/);
  assert.match(md2, /\| sempre_passante \| 1 \| 1 \|\n\| passa_poi_fallisce \| 0 \| 0 \|\n\| fallito_dall_inizio \| 0 \| 0 \|/);
  const sl = F.soloCodiceLocale(F.analizzaApp(remota).finestre.concat(F.analizzaApp(buona).finestre));
  assert.strictEqual(sl.applicazioni, 1);
  // la regola e quella di riepilogo.cjs: remoto solo se la baseline e valida
  assert.strictEqual(F.baselineSuSitoRemoto({ fasiRaggiunte: ['clone'], motivi: [{ codice: 'url_remoto_nei_test' }] }), false);
  assert.strictEqual(F.baselineSuSitoRemoto({ fasiRaggiunte: ['baseline_valida'], motivi: [{ codice: 'url_remoto_nel_config' }] }), true);
  assert.strictEqual(F.baselineSuSitoRemoto({ fasiRaggiunte: ['baseline_valida'], motivi: [] }), false);
});


test('fallimenti non classificati: elenco con l\'inizio del messaggio e gruppo', () => {
  const NC = (id, msg) => ({ ...T(id, 'fallito'), sintomo: { categoria: 'altro', dettaglio: 'non_classificato' }, messaggio: msg });
  const vs = [2, 1, 0].map((o) => versione(o, [NC('strano', 'Error: qualcosa\ndi molto\n  strano | con pipe'), T('ok', 'passato')]));
  const a = F_analizza(vs);
  assert.strictEqual(finestraDi(a, 'strano').messaggio, 'Error: qualcosa di molto strano | con pipe');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-nc-'));
  F.scriviRisultati(dir, [a]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /### Fallimenti non classificati/);
  assert.match(md, /\| o\/app \| strano \| senza_ripetizione \| Error: qualcosa di molto strano \/ con pipe \|/);
  // senza non classificati la sezione non compare
  const ok = F_analizza([2, 1, 0].map((o) => versione(o, [{ ...T('r', 'fallito'), sintomo: { categoria: 'timeout', dettaglio: 'timeout_del_test' } }])));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-nc-'));
  F.scriviRisultati(dir2, [ok]);
  assert.ok(!/Fallimenti non classificati/.test(fs.readFileSync(path.join(dir2, 'riepilogo-finestre.md'), 'utf8')));
});

// Una sonda a piu worker non sostituisce i dati di base nel riepilogo unico
test('piu campagne: le campagne con un numero di worker diverso da uno sono escluse dal campione e lo dichiarano', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-w-'));
  const base = scriviCampagna(radice, 'replay-20261113-090000', { 'o/x': 6 }, '56.32 (2026-11-13)');
  const sonda = scriviCampagna(radice, 'replay-20261113-100000', { 'o/x': 6 }, '56.34 (2026-11-13)');
  fs.writeFileSync(path.join(base, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '56.32', workers: 1 }));
  fs.writeFileSync(path.join(sonda, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '56.34', workers: 4 }));
  const r = F.raccogliApplicazioni([base, sonda], { escludiCasi: true });
  assert.deepStrictEqual(r.risultati.map((x) => x.campagna), ['replay-20261113-090000'], 'a parita di versioni la piu recente avrebbe vinto: la sonda e esclusa');
  assert.deepStrictEqual(r.campagneEscluse, [{ campagna: 'replay-20261113-100000', workers: 4 }]);
  assert.strictEqual(F.raccogliApplicazioni([sonda]).risultati.length, 1, 'da sola la sonda si analizza');
  const out = path.join(radice, 'agg');
  const uscita = execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', base, sonda, '--out', out], { encoding: 'utf8' });
  assert.match(uscita, /Campagne escluse \(protocollo diverso da un worker\): replay-20261113-100000 \(4 worker\)/);
  assert.match(fs.readFileSync(path.join(out, 'riepilogo-finestre.md'), 'utf8'), /Campagne escluse dal campione \(protocollo diverso da un worker\): replay-20261113-100000 \(4 worker\)/);
  // ripetibilita: la campagna a 4 worker non entra nel confronto di una campagna a un worker contro tutte
  const C = require('../src/confronto.cjs');
  const altra = scriviCampagna(radice, 'replay-20261113-080000', { 'o/x': 6 }, '56.20 (2026-11-12)');
  fs.writeFileSync(path.join(altra, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '56.20', workers: 1 }));
  const rt = C.confrontaConTutte(base, radice);
  assert.deepStrictEqual(rt.righe.map((x) => x.campagnaB), ['replay-20261113-080000']);
});


test('finestre: i falliti non classificati nei dati vecchi vengono riclassificati dal messaggio (Opencast: contesto distrutto -> navigazione)', () => {
  const msg = 'Error: page.evaluate: Execution context was destroyed, most likely because of a navigation.';
  const Op = (id) => ({ ...T(id, 'fallito'), sintomo: { categoria: 'altro', dettaglio: 'non_classificato' }, messaggio: msg });
  const a = F_analizza([2, 1, 0].map((o) => versione(o, [Op('video'), T('ok', 'passato')])));
  assert.deepStrictEqual(finestraDi(a, 'video').sintomo, { categoria: 'navigazione', dettaglio: 'contesto_distrutto' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-nav-'));
  F.scriviRisultati(dir, [a]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /\| navigazione \| 0 \| 0 \| 1 \| 0 \| 1 \|/);
  assert.ok(!/Fallimenti non classificati/.test(md), 'dopo la riclassificazione non resta nulla da elencare');
});
