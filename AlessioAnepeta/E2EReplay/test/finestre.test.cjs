'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const F = require('../src/finestre.cjs');

const o = (stato, ordine) => ({ stato, ordine, sha: `sha${ordine}` });

test('finestra: sempre passante', () => {
  const r = F.classificaFinestra([o('passato', 3), o('passato', 2), o('passato', 1), o('passato', 0)]);
  assert.equal(r.classe, 'sempre_passante');
});
test('finestra: passa poi fallisce a gradino', () => {
  const r = F.classificaFinestra([o('passato', 3), o('passato', 2), o('fallito', 1), o('fallito', 0)]);
  assert.equal(r.classe, 'passa_poi_fallisce');
  assert.equal(r.andamento.tipo, 'gradino');
  assert.equal(r.transizioni.length, 1);
});
test('finestra: alternante', () => {
  const r = F.classificaFinestra([o('passato', 3), o('fallito', 2), o('passato', 1), o('fallito', 0)]);
  assert.equal(r.classe, 'passa_poi_fallisce');
  assert.equal(r.andamento.tipo, 'alternante');
  assert.equal(r.transizioni.length, 2);
});
test('finestra: fallito dall inizio, resta fallito o poi corretto', () => {
  assert.deepEqual(
    (({ classe, motivo }) => ({ classe, motivo }))(F.classificaFinestra([o('fallito', 2), o('fallito', 1), o('fallito', 0)])),
    { classe: 'fallito_dall_inizio', motivo: 'resta_fallito' },
  );
  assert.deepEqual(
    (({ classe, motivo }) => ({ classe, motivo }))(F.classificaFinestra([o('fallito', 2), o('passato', 1), o('passato', 0)])),
    { classe: 'fallito_dall_inizio', motivo: 'poi_corretto' },
  );
});
test('finestra: una sola osservazione, saltati e file non verificato sono non valutabili', () => {
  assert.equal(F.classificaFinestra([o('passato', 0)]).motivo, 'una_sola_osservazione');
  assert.equal(F.classificaFinestra([o('saltato', 1), o('saltato', 0)]).motivo, 'nessuna_osservazione_utile');
  assert.equal(F.classificaFinestra([o('passato', 1), o('passato', 0)], { fileVerificato: false }).motivo, 'file_non_verificato');
});
test('ripetizioni: non verificato, riprodotto, instabile, non riprodotto', () => {
  assert.equal(F.classificaRipetizioni([]).stato, 'non_verificato');
  assert.deepEqual(F.classificaRipetizioni(['fallito', 'fallito', 'fallito', 'fallito', 'fallito']), { stato: 'riprodotto', tentativi: 5, passati: 0, falliti: 5 });
  assert.equal(F.classificaRipetizioni(['fallito', 'passato', 'fallito']).stato, 'instabile');
  assert.equal(F.classificaRipetizioni(['passato', 'passato']).stato, 'non_riprodotto');
});

// --- app sintetica: 6 versioni, ordine 5 (piu vecchia) ... 0 (baseline); la versione 2 e bloccata ---
const T = (id, stato, file = 'e2e/a.spec.ts') => ({ id, file, titolo: id, progetto: 'chromium', stato, durataMs: 100, sintomo: stato === 'fallito' ? { categoria: 'timeout', dettaglio: 'timeout_del_test' } : null, messaggio: '' });
function versione(ordine, test, blobs, cfg = 'c1') {
  return { sha: `s${ordine}`.padEnd(40, '0'), ordine, test, blobTest: blobs, blobConfig: cfg };
}
function appSintetica() {
  const A = { 'e2e/a.spec.ts': 'A1' };
  const verE = [
    // ordine 5..0 ; manca la 2 (bloccata)
    versione(5, [T('sempre', 'passato'), T('gradino', 'passato'), T('inizio', 'fallito'), T('unico', 'passato'), T('cambia', 'passato', 'e2e/b.spec.ts')], { ...A, 'e2e/b.spec.ts': 'B1' }),
    versione(4, [T('sempre', 'passato'), T('gradino', 'passato'), T('inizio', 'fallito'), T('cambia', 'passato', 'e2e/b.spec.ts')], { ...A, 'e2e/b.spec.ts': 'B1' }),
    versione(3, [T('sempre', 'passato'), T('gradino', 'passato'), T('inizio', 'fallito'), T('cambia', 'fallito', 'e2e/b.spec.ts')], { ...A, 'e2e/b.spec.ts': 'B2' }),
    versione(1, [T('sempre', 'passato'), T('gradino', 'fallito'), T('inizio', 'fallito'), T('cambia', 'fallito', 'e2e/b.spec.ts')], { ...A, 'e2e/b.spec.ts': 'B2' }, 'c2'),
    versione(0, [T('sempre', 'passato'), T('gradino', 'fallito'), T('inizio', 'fallito'), T('cambia', 'fallito', 'e2e/b.spec.ts')], { ...A, 'e2e/b.spec.ts': 'B2' }, 'c2'),
  ];
  const esito = {
    progetto: 'o/app', classe: 'facile', baseline: { sha: verE[4].sha },
    storico: { considerate: 5, complete: 4, bloccate: 1, arrestoStorico: 'budget_esaurito', versioni: [{ sha: 's2', ordine: 2, esito: 'bloccata', arresto: { fase: 'installazione', causa: 'rete' } }] },
    arresto: null,
  };
  return { esito, versioni: verE };
}

test('analizzaApp: classi, lacune e finestre multiple', () => {
  const { sintesi, finestre } = F.analizzaApp(appSintetica());
  const f = (id) => finestre.filter((x) => x.test === id);
  assert.equal(f('sempre').length, 1);
  assert.equal(f('sempre')[0].classe, 'sempre_passante');
  assert.equal(f('sempre')[0].versioniBloccateDentro, 1); // la versione 2 non e stata eseguita
  const g = f('gradino')[0];
  assert.equal(g.classe, 'passa_poi_fallisce');
  assert.equal(g.andamento, 'gradino');
  assert.equal(g.primaTransizione.adiacente, false); // tra le versioni 3 e 1 c'e la 2, bloccata
  assert.equal(g.primaTransizione.versioniBloccateTra, 1);
  assert.equal(g.configCambiata, true);
  assert.equal(g.ripetizione, 'non_verificato');
  assert.equal(f('inizio')[0].classe, 'fallito_dall_inizio');
  assert.equal(f('unico')[0].motivo, 'una_sola_osservazione');
  // il file b.spec.ts cambia da B1 a B2: due finestre, nessuna transizione dentro la finestra
  const c = f('cambia');
  assert.equal(c.length, 2);
  assert.equal(c[0].classe, 'non_valutabile'.replace('non_valutabile', 'sempre_passante')); // 5-4: passato, passato
  assert.equal(c[1].classe, 'fallito_dall_inizio'); // 3,1,0: fallito, fallito, fallito
  assert.equal(c.some((x) => x.classe === 'passa_poi_fallisce'), false); // il passa->fallisce e fuori finestra
  assert.equal(sintesi.versioniComplete, 5);
  assert.equal(sintesi.versioniBloccate, 1);
  assert.deepEqual(sintesi.arrestiVersioniBloccate, { 'installazione:rete': 1 });
});

test('analizzaApp: risultati vecchi senza blobTest sono non valutabili, con ripiego da clone sono valutabili', () => {
  const app = appSintetica();
  const vecchi = { ...app, versioni: app.versioni.map(({ blobTest, blobConfig, ...r }) => r) };
  const senza = F.analizzaApp(vecchi).finestre;
  assert.ok(senza.every((x) => x.classe === 'non_valutabile' && x.motivo === 'file_non_verificato'));
  const con = F.analizzaApp(vecchi, { risolviBlob: () => 'X' }).finestre;
  assert.ok(con.some((x) => x.classe === 'passa_poi_fallisce'));
});

test('un test assente in una versione interrompe la finestra', () => {
  const A = { 'e2e/a.spec.ts': 'A1' };
  const app = {
    esito: { progetto: 'o/x', storico: { versioni: [] } },
    versioni: [versione(2, [T('t', 'passato')], A), versione(1, [], A), versione(0, [T('t', 'passato')], A)],
  };
  const fin = F.analizzaApp(app).finestre;
  assert.equal(fin.length, 2);
  assert.ok(fin.every((x) => x.motivo === 'una_sola_osservazione'));
});

test('blobDaClone legge l identificativo da un clone vero', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', dir]);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'uno');
  g('add', '.'); g('commit', '-q', '-m', 'uno');
  const c1 = g('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'a.txt'), 'due');
  g('commit', '-q', '-am', 'due');
  const c2 = g('rev-parse', 'HEAD').trim();
  const b1 = F.blobDaClone(dir, c1, 'a.txt');
  const b2 = F.blobDaClone(dir, c2, 'a.txt');
  assert.match(b1, /^[0-9a-f]{40}$/);
  assert.notEqual(b1, b2);
  assert.equal(F.blobDaClone(dir, c2, 'non-esiste.txt'), null);
  assert.equal(F.blobDaClone(path.join(dir, 'nessuna'), c1, 'a.txt'), null);
});

test('comando finestre: scrive riepilogo, csv e json', () => {
  const camp = fs.mkdtempSync(path.join(os.tmpdir(), 'camp-'));
  const app = appSintetica();
  const d = path.join(camp, 'app', 'o__app');
  fs.mkdirSync(path.join(d, 'versioni'), { recursive: true });
  fs.writeFileSync(path.join(d, 'esito.json'), JSON.stringify(app.esito));
  for (const v of app.versioni) fs.writeFileSync(path.join(d, 'versioni', `${String(v.ordine).padStart(2, '0')}-${v.sha.slice(0, 8)}.json`), JSON.stringify(v));
  const out = execFileSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', camp], { encoding: 'utf8' });
  assert.match(out, /Applicazioni lette: 1/);
  const dirOut = path.join(camp, 'finestre');
  for (const f of ['riepilogo-finestre.md', 'finestre.csv', 'osservazioni.csv', 'finestre.json']) assert.ok(fs.existsSync(path.join(dirOut, f)), f);
  const md = fs.readFileSync(path.join(dirOut, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /Fallimenti riprodotti \| non verificato/);
  assert.match(md, /passa_poi_fallisce \| 1 \| 1/);
  const righe = fs.readFileSync(path.join(dirOut, 'finestre.csv'), 'utf8').trim().split('\n');
  assert.equal(righe.length, 1 + 6); // intestazione + 6 finestre
});

test('classifica: Dockerfile e Compose rilevati anche per i candidati esclusi', () => {
  const { classifica, rilevaDocker } = require('../src/classifica.cjs');
  const d = rilevaDocker(['Dockerfile', 'docker/Dockerfile.e2e', 'docker-compose.yml', 'deploy/compose.prod.yaml', 'node_modules/x/Dockerfile', 'src/dockerfile-parser.ts']);
  assert.deepEqual(d.dockerfile, ['Dockerfile', 'docker/Dockerfile.e2e']);
  assert.deepEqual(d.compose, ['docker-compose.yml', 'deploy/compose.prod.yaml']);
  const r = classifica({ progetto: 'o/senza-config', files: ['package.json', 'Dockerfile', 'docker-compose.yml'], leggi: () => null });
  assert.equal(r.classe, 'escluso'); // nessuna config Playwright
  assert.deepEqual(r.docker, { dockerfile: ['Dockerfile'], compose: ['docker-compose.yml'] });
});

test('impronte: identificativo Git del file di test e della config a ogni commit', () => {
  const { impronte } = require('../src/app.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', dir]);
  fs.mkdirSync(path.join(dir, 'e2e'));
  fs.writeFileSync(path.join(dir, 'e2e', 'a.spec.ts'), 'v1');
  fs.writeFileSync(path.join(dir, 'playwright.config.ts'), 'c1');
  g('add', '.'); g('commit', '-q', '-m', '1');
  const c1 = g('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'playwright.config.ts'), 'c2');
  g('commit', '-q', '-am', '2');
  const c2 = g('rev-parse', 'HEAD').trim();
  const test = [{ file: 'e2e/a.spec.ts' }, { file: 'e2e/a.spec.ts' }, { file: 'e2e/manca.spec.ts' }];
  const i1 = impronte(dir, { config: 'playwright.config.ts' }, c1, test);
  const i2 = impronte(dir, { config: 'playwright.config.ts' }, c2, test);
  assert.equal(i1.blobTest['e2e/a.spec.ts'], i2.blobTest['e2e/a.spec.ts']); // file di test invariato
  assert.notEqual(i1.blobConfig, i2.blobConfig); // config cambiata
  assert.equal(i1.blobTest['e2e/manca.spec.ts'], null);
  assert.deepEqual(Object.keys(i1.blobTest).sort(), ['e2e/a.spec.ts', 'e2e/manca.spec.ts']);
});

// ---- Applicazioni assistite e sezione "solo senza ricetta"
const { appAssistita, soloSenzaRicetta } = require('../src/finestre.cjs');
test('appAssistita: ricetta con comandi o variabili si, solo budget no; lockfile aggiornato, senza script, oltre 100 esecuzioni si', () => {
  assert.strictEqual(appAssistita({}), false);
  assert.strictEqual(appAssistita({ ricetta: { config: null, prima: [], installazione: null, env: {}, budget: { appMin: 60 } } }), false, 'solo budget: non assistita');
  assert.strictEqual(appAssistita({ ricetta: { config: null, prima: ['npm run build'], installazione: null, env: {}, budget: {} } }), true);
  assert.strictEqual(appAssistita({ ricetta: { config: null, prima: [], installazione: null, env: { CI: '' }, budget: {} } }), true);
  assert.strictEqual(appAssistita({ ricetta: { config: 'e2e/playwright.config.ts', prima: [], installazione: null, env: {}, budget: {} } }), true);
  assert.strictEqual(appAssistita({ installazioneLockfileAggiornato: { comando: 'npm install' } }), true);
  assert.strictEqual(appAssistita({ installazioneSenzaScript: true }), true);
  assert.strictEqual(appAssistita({ dimensioneSuite: { esecuzioni: 100 } }), false);
  assert.strictEqual(appAssistita({ dimensioneSuite: { esecuzioni: 101 } }), true);
});
test('soloSenzaRicetta: null se nessuna finestra e assistita, altrimenti le classi sulle sole app semplici', () => {
  const f = (progetto, classe, assistita) => ({ progetto, test: 't', classe, assistita });
  assert.strictEqual(soloSenzaRicetta([f('a/a', 'sempre_passante', false), f('b/b', 'sempre_passante', false)]), null);
  const r = soloSenzaRicetta([f('a/a', 'sempre_passante', false), f('b/b', 'fallito_dall_inizio', true), f('b/b', 'sempre_passante', true)]);
  assert.strictEqual(r.applicazioni, 1);
  assert.strictEqual(r.finestre, 1);
  assert.strictEqual(r.perClasse.sempre_passante, 1);
  assert.strictEqual(r.perClasse.fallito_dall_inizio, 0);
});

// ---- Applicazioni senza alcun test passato, riportate a parte; sezione "senza ricetta" vuota
const appFinta = (progetto, esiti, ricetta = null) => ({
  esito: { progetto, classe: 'facile', baseline: { sha: `${progetto}-0`, conteggi: {} }, storico: { versioni: [] }, ricetta },
  versioni: esiti.map((stati, ordine) => ({ sha: `${progetto}-${ordine}`, ordine, blobTest: { 'a.spec.ts': 'blob1' }, test: stati.map((stato, i) => ({ id: `t${i}`, file: 'a.spec.ts', titolo: `t${i}`, progetto: 'chromium', stato })) })),
});
test('senzaPassati: vero solo se nessun test passa in nessuna versione; un test che passava e ora fallisce non la fa scattare', () => {
  const nessuno = F.analizzaApp(appFinta('b/nessuno', [['fallito', 'fallito'], ['fallito', 'fallito'], ['fallito', 'fallito']]));
  assert.strictEqual(nessuno.sintesi.senzaPassati, true);
  assert.ok(nessuno.finestre.length > 0 && nessuno.finestre.every((f) => f.senzaPassati === true));
  // baseline (ordine 0) fallita ma le versioni vecchie passavano: e proprio una transizione, non va nascosta
  const rotta = F.analizzaApp(appFinta('c/rotta', [['fallito', 'fallito'], ['passato', 'passato'], ['passato', 'passato']]));
  assert.strictEqual(rotta.sintesi.senzaPassati, false);
  assert.ok(rotta.finestre.some((f) => f.classe === 'passa_poi_fallisce'));
  assert.strictEqual(F.analizzaApp(appFinta('a/ok', [['passato'], ['passato']])).sintesi.senzaPassati, false);
});
test('riepilogo finestre: le app senza test passati stanno a parte, fuori dai conteggi e dai sintomi; sezione senza ricetta vuota in una riga', () => {
  const ricetta = { prima: ['npm run build'] };
  const analisi = [
    F.analizzaApp(appFinta('a/ok', [['passato', 'passato'], ['passato', 'passato'], ['passato', 'passato']], ricetta)),
    F.analizzaApp(appFinta('b/nessuno', [['fallito', 'fallito'], ['fallito', 'fallito'], ['fallito', 'fallito']], ricetta)),
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-senza-'));
  const agg = F.scriviRisultati(dir, analisi);
  assert.strictEqual(agg.perClasse.fallito_dall_inizio, 0, 'i fallimenti di b/nessuno non entrano nei conteggi principali');
  assert.strictEqual(agg.perClasse.sempre_passante, 2);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /### Applicazioni senza alcun test passato \(1\): fuori dai conteggi/);
  assert.match(md, /\| b\/nessuno \| 3 \| 2 \| 2 \| 0 \|/);
  assert.match(md, /di cui senza alcun test passato in nessuna versione \(riportate a parte, fuori dai conteggi\) \| 1 \|/);
  assert.match(md, /\| b\/nessuno \| avviata, nessun test passato \|/);
  assert.match(md, /### Solo applicazioni senza ricetta\n\nNessuna: in questo campione/, 'una riga, non una tabella di zeri');
  assert.doesNotMatch(md, /Solo applicazioni senza ricetta \(0 applicazioni/);
  const csv = fs.readFileSync(path.join(dir, 'finestre.csv'), 'utf8').split('\n');
  assert.match(csv[0], /,senzaPassati,daData,aData,giorni,passiSoloDipendenze$/);
  assert.ok(csv.some((r) => r.startsWith('b/nessuno,') && r.includes(',si,')), 'le finestre restano nel CSV, marcate');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'finestre.json'), 'utf8')).senzaPassati, ['b/nessuno']);
});
