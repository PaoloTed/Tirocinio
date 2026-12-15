'use strict';
// Ripetizione dei fallimenti: funzioni pure e orchestrazione completa con un Playwright finto.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const R = require('../src/ripetizioni.cjs');

// ---------------------------------------------------------------------------------------------
test('riassumiLato: conta solo passato e fallito', () => {
  assert.deepStrictEqual(R.riassumiLato(['passato', 'passato', 'saltato']), { stato: 'tutti_passati', tentativi: 2, passati: 2, falliti: 0 });
  assert.strictEqual(R.riassumiLato(['fallito', 'fallito']).stato, 'tutti_falliti');
  assert.strictEqual(R.riassumiLato(['fallito', 'passato']).stato, 'misto');
  assert.strictEqual(R.riassumiLato([]).stato, 'nessuno');
});

test('verdettoTransizione: tutti i casi', () => {
  const L = (...e) => R.riassumiLato(e);
  assert.strictEqual(R.verdettoTransizione(L('fallito', 'fallito'), L('passato', 'passato')), 'transizione_riprodotta');
  assert.strictEqual(R.verdettoTransizione(L('fallito', 'fallito'), null), 'fallimento_riprodotto_precedente_non_verificato');
  assert.strictEqual(R.verdettoTransizione(L('fallito', 'fallito'), L('passato', 'fallito')), 'precedente_instabile');
  assert.strictEqual(R.verdettoTransizione(L('fallito', 'fallito'), L('fallito', 'fallito')), 'precedente_gia_fallisce');
  assert.strictEqual(R.verdettoTransizione(L('fallito', 'passato'), L('passato')), 'instabile');
  assert.strictEqual(R.verdettoTransizione(L('passato', 'passato'), L('passato')), 'non_riprodotta');
  assert.strictEqual(R.verdettoTransizione(L(), L('passato')), 'non_verificata');
  assert.strictEqual(R.verdettoFallimento(L('fallito', 'fallito')), 'fallimento_riprodotto');
  assert.strictEqual(R.verdettoFallimento(L('passato', 'passato')), 'non_riprodotto');
  assert.strictEqual(R.verdettoFallimento(L()), 'non_verificato');
});

test('selezionaBersagli: transizioni su due versioni, fallimenti alla baseline, niente doppioni', () => {
  const analisi = {
    finestre: [
      { test: 'T1', classe: 'passa_poi_fallisce', primaTransizione: { daVersione: 'shaV', aVersione: 'shaF' } },
      { test: 'T2', classe: 'sempre_passante', primaTransizione: null },
    ],
    osservazioni: [
      { test: 'T1', ordine: 0, sha: 'shaF', stato: 'fallito' },
      { test: 'B1', ordine: 0, sha: 'shaF', stato: 'fallito' },
      { test: 'B1', ordine: 1, sha: 'shaV', stato: 'fallito' },
      { test: 'T2', ordine: 0, sha: 'shaF', stato: 'passato' },
    ],
  };
  const t = R.selezionaBersagli(analisi);
  assert.deepStrictEqual(t.coppie.map((c) => [c.test, c.tipo]), [['T1', 'transizione']]);
  assert.deepStrictEqual([...t.bersagli.keys()].sort(), ['shaF|fallimento', 'shaV|precedente']);
  const tutti = R.selezionaBersagli(analisi, { cosa: 'tutti' });
  assert.deepStrictEqual(tutti.coppie.map((c) => [c.test, c.tipo]), [['T1', 'transizione'], ['B1', 'baseline']]);
  assert.deepStrictEqual([...tutti.bersagli.get('shaF|fallimento').ids].sort(), ['B1', 'T1']);
  // "baseline" ripete tutto cio che fallisce alla baseline, anche un test che li e arrivato con una transizione
  assert.deepStrictEqual(R.selezionaBersagli(analisi, { cosa: 'baseline' }).coppie.map((c) => c.test), ['T1', 'B1']);
});

test('filtriPer: file:riga; senza riga si ripete la suite intera', () => {
  const pos = new Map([['A', { file: 'e2e/a.spec.ts', riga: 12 }], ['B', { file: 'e2e/a.spec.ts', riga: 12 }], ['C', { file: 'e2e/c.spec.ts', riga: null }]]);
  assert.deepStrictEqual(R.filtriPer(new Set(['A', 'B']), pos), ['e2e/a.spec.ts:12']);
  assert.strictEqual(R.filtriPer(new Set(['A', 'C']), pos), null);
  assert.strictEqual(R.filtriPer(new Set(['X']), pos), null);
});

// ---------------------------------------------------------------------------------------------
// Orchestrazione completa: repository git vero con due commit, npm e npx finti.
const NPX_FINTO = `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
const i = a.indexOf('playwright');
if (a[i + 1] === 'install') process.exit(0);
const lista = a.includes('--list');
if (process.env.FAKE_DIST && !fs.existsSync('dist')) {
  fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify({ config: { rootDir: process.cwd(), projects: [{ name: 'chromium' }] }, suites: [], errors: [{ message: "Error: Cannot find module '" + process.cwd() + "/dist/index.node.cjs'" }] }));
  process.exit(1);
}
if (!lista && process.env.FAKE_NIENTE_REPORT) { console.error('Error: http://localhost:3000 is already used'); process.exit(1); }
const rotto = fs.readFileSync('estado.txt', 'utf8').trim() === 'ROTTO';
const filtri = [];
const progetti = [];
for (let k = i + 2; k < a.length; k++) {
  const x = a[k];
  if (x === '-c' || x === '--output') { k++; continue; }
  // come Playwright: "--project" e variadico, consuma tutti i valori successivi che non cominciano per "-"
  if (x === '--project') { while (a[k + 1] !== undefined && !a[k + 1].startsWith('-')) progetti.push(a[++k]); continue; }
  if (x.startsWith('--project=')) { progetti.push(x.slice(10)); continue; }
  if (x.startsWith('-')) continue;
  filtri.push(x);
}
if (progetti.some((p) => p !== 'chromium')) {
  fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify({ config: { rootDir: process.cwd(), projects: [{ name: 'chromium' }] }, suites: [], errors: [{ message: 'Error: Project(s) "' + progetti.filter((p) => p !== 'chromium').join('", "') + '" not found. Available named projects: "chromium"' }] }));
  process.exit(1);
}
const specs = [
  { title: 'regressione', line: 10, esito: rotto ? 'failed' : 'passed' },
  { title: 'sempre rosso', line: 20, esito: 'failed' },
  { title: 'sempre verde', line: 30, esito: 'passed' },
];
const scelti = lista || !filtri.length ? specs : specs.filter((s) => filtri.includes('a.spec.ts:' + s.line));
const rep = { config: { rootDir: process.cwd(), projects: [{ name: 'chromium' }] }, suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: scelti.map((s) => ({
  title: s.title, file: 'a.spec.ts', line: s.line,
  tests: [lista ? { projectName: 'chromium', results: [] } : { projectName: 'chromium', status: s.esito === 'passed' ? 'expected' : 'unexpected',
    results: [{ status: s.esito, duration: 5, error: s.esito === 'failed' ? { message: 'Test timeout of 30000ms exceeded.' } : undefined }] }],
})), suites: [] }] };
fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify(rep));
if (!lista) fs.appendFileSync(process.env.TRACCIA_CHIAMATE, JSON.stringify(a.slice(i)) + '\\n');
`;

function costruisciCampagna() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-rip-'));
  const lavoroDir = path.join(tmp, 'lavoro');
  const repo = path.join(lavoroDir, 'o__app', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
  g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'core.autocrlf', 'false');
  const scrivi = (n, t) => fs.writeFileSync(path.join(repo, n), t);
  scrivi('package.json', JSON.stringify({ name: 'app', scripts: { build: 'echo build' } })); scrivi('package-lock.json', '{}'); scrivi('playwright.config.ts', 'export default {};'); scrivi('a.spec.ts', '// test');
  scrivi('estado.txt', 'OK'); g('add', '-A'); g('commit', '-q', '-m', 'buono');
  const shaBuono = g('rev-parse', 'HEAD');
  scrivi('estado.txt', 'ROTTO'); g('add', '-A'); g('commit', '-q', '-m', 'rotto');
  const shaRotto = g('rev-parse', 'HEAD');

  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\nmkdir -p node_modules\nif [ "$1" = "run" ] && [ "$2" = "build" ]; then mkdir -p dist; echo build >> .costruzioni; fi\nexit 0\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'npx'), NPX_FINTO, { mode: 0o755 });
  const traccia = path.join(tmp, 'chiamate.jsonl');
  process.env.TRACCIA_CHIAMATE = traccia;

  const campagna = path.join(tmp, 'risultati', 'replay-prova');
  const dirApp = path.join(campagna, 'app', 'o__app');
  fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
  const T = (titolo, stato, riga) => ({ id: `a.spec.ts > ${titolo} > chromium`, file: 'a.spec.ts', titolo, progetto: 'chromium', stato, durataMs: 5, sintomo: stato === 'fallito' ? { categoria: 'timeout', dettaglio: 'timeout_del_test' } : null, messaggio: '', riga });
  const versione = (ordine, sha, regressione) => ({ sha, ordine, test: [T('regressione', regressione, 10), T('sempre rosso', 'fallito', 20), T('sempre verde', 'passato', 30)], blobTest: { 'a.spec.ts': 'BLOB1' }, blobConfig: 'CFG1' });
  fs.writeFileSync(path.join(dirApp, 'versioni', `01-${shaBuono.slice(0, 8)}.json`), JSON.stringify(versione(1, shaBuono, 'passato')));
  fs.writeFileSync(path.join(dirApp, 'versioni', `00-${shaRotto.slice(0, 8)}.json`), JSON.stringify(versione(0, shaRotto, 'fallito')));
  fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({
    progetto: 'o/app', commit: shaRotto, classe: 'facile', baseline: { sha: shaRotto }, arresto: null, ambiente: {},
    piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '', engineNode: null },
    storico: { considerate: 1, complete: 1, bloccate: 0, versioni: [] },
  }));
  // report originale solo della versione che fallisce: li si legge la riga dei test (per la precedente si ripete la suite intera)
  fs.mkdirSync(path.join(dirApp, 'report'), { recursive: true });
  const spec = (title, line, esito) => ({ title, file: 'a.spec.ts', line, tests: [{ projectName: 'chromium', status: esito === 'passed' ? 'expected' : 'unexpected', results: [{ status: esito, duration: 5 }] }] });
  const rep = { config: { rootDir: repo, projects: [{ name: 'chromium' }] }, suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [spec('regressione', 10, 'failed'), spec('sempre rosso', 20, 'failed'), spec('sempre verde', 30, 'passed')], suites: [] }] };
  fs.writeFileSync(path.join(dirApp, 'report', `report-${shaRotto.slice(0, 8)}.json.gz`), zlib.gzipSync(JSON.stringify(rep)));

  const cfg = { base: tmp, massimoTest: 100, browser: 'chromium', workers: 1, ci: true, xvfb: false, installaBrowser: true, pulisciDipendenze: false, 
    budget: { totaleOre: 1, appMin: 30, installazioneMin: 5, browserMin: 5, baselineMin: 10, versioneMin: 5, buildMin: 5, serverMin: 3, massimoVersioni: 5, profonditaRicerca: 50, minimoPerNuovaAppMin: 1 } };
  const major = Number(process.versions.node.split('.')[0]);
  const runtime = new Map([[major, { dir: bin, versione: process.versions.node, major, exe: path.join(bin, 'node') }]]);
  return { tmp, campagna, cfg, runtime, major, shaBuono, shaRotto, traccia };
}

test('ripeti: transizione e fallimento alla baseline, con file:riga dove il report c\'e e suite intera dove manca', async () => {
  const x = costruisciCampagna();
  const log = console.log;
  console.log = () => {};
  try {
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 3, cosa: 'tutti' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; }

  const righe = fs.readFileSync(path.join(x.campagna, 'ripetizioni.csv'), 'utf8').trim().split('\n');
  const intest = righe[0].split(',');
  const riga = (nome) => { const r = righe.find((l) => l.includes(nome)); const v = r.split(','); return Object.fromEntries(intest.map((c, i) => [c, v[i]])); };
  const reg = riga('regressione');
  assert.strictEqual(reg.tipo, 'transizione');
  assert.strictEqual(reg.verdetto, 'transizione_riprodotta');
  assert.strictEqual(reg.esitiFallimento, 'F F F');
  assert.strictEqual(reg.esitiPrecedente, 'P P P');
  const rosso = riga('sempre rosso');
  assert.strictEqual(rosso.tipo, 'baseline');
  assert.strictEqual(rosso.verdetto, 'fallimento_riprodotto');
  assert.strictEqual(righe.length - 1, 2, 'il test sempre verde non viene ripetuto');

  // versione che fallisce: report originale disponibile -> si selezionano solo i due test (file:riga); precedente: suite intera
  const chiamate = fs.readFileSync(x.traccia, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const conFiltri = chiamate.filter((a) => a.some((s) => /^a\.spec\.ts:\d+$/.test(s)));
  const senzaFiltri = chiamate.filter((a) => !a.some((s) => /^a\.spec\.ts:\d+$/.test(s)));
  assert.strictEqual(conFiltri.length, 3);
  assert.deepStrictEqual(conFiltri[0].filter((s) => /^a\.spec\.ts:\d+$/.test(s)).sort(), ['a.spec.ts:10', 'a.spec.ts:20']);
  assert.strictEqual(senzaFiltri.length, 3);
  assert.ok(conFiltri[0].includes('--workers=1') && conFiltri[0].includes('--retries=0') && conFiltri[0].some((s) => s.startsWith('--project=')));

  const md = fs.readFileSync(path.join(x.campagna, 'ripetizioni.md'), 'utf8');
  assert.match(md, /transizione_riprodotta \| 1/);
  const fin = fs.readFileSync(path.join(x.campagna, 'finestre', 'riepilogo-finestre.md'), 'utf8');
  assert.match(fin, /transizioni riprodotte 1/);
  assert.match(fin, /transizione_riprodotta \(fallisce: F F F; passava: P P P\)/);
  assert.ok(fs.existsSync(path.join(x.campagna, 'ripetizioni', 'o__app', `${x.shaRotto.slice(0, 8)}-fallimento.json`)));
  assert.ok(fs.existsSync(path.join(x.campagna, 'ripetizioni', 'o__app', `${x.shaBuono.slice(0, 8)}-precedente.json`)));
  delete process.env.TRACCIA_CHIAMATE;
});

test('ripeti: senza transizioni ne fallimenti nei criteri non scrive nulla e non fallisce', async () => {
  const x = costruisciCampagna();
  const log = console.log;
  console.log = () => {};
  try {
    // "baseline" ripete solo i falliti alla baseline: qui "sempre rosso"; con --solo di un'altra applicazione non c'e niente
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 2, cosa: 'transizioni', solo: 'altro/progetto' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; }
  assert.ok(!fs.existsSync(path.join(x.campagna, 'ripetizioni.csv')));
  delete process.env.TRACCIA_CHIAMATE;
});

test('ripeti: se i tentativi non producono risultato, il riepilogo dice perche e si interrompe dopo due blocchi uguali', async () => {
  const x = costruisciCampagna();
  const log = console.log;
  console.log = () => {};
  process.env.FAKE_NIENTE_REPORT = '1';
  try {
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 5, cosa: 'transizioni' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; delete process.env.FAKE_NIENTE_REPORT; }
  const csvTesto = fs.readFileSync(path.join(x.campagna, 'ripetizioni.csv'), 'utf8');
  assert.match(csvTesto, /non_verificata/);
  assert.match(csvTesto, /bloccata \(suite:report_assente\)/);
  assert.match(csvTesto, /interrotta/);
  const json = JSON.parse(fs.readFileSync(path.join(x.campagna, 'ripetizioni', 'o__app', `${x.shaRotto.slice(0, 8)}-fallimento.json`), 'utf8'));
  assert.strictEqual(json.tentativi.length, 2, 'si ferma dopo due tentativi uguali, non cinque');
  assert.match(json.interrotto, /due tentativi consecutivi/);
  assert.match(fs.readFileSync(path.join(x.campagna, 'ripetizioni.md'), 'utf8'), /Cosa e successo/);
  delete process.env.TRACCIA_CHIAMATE;
});

// ---------------------------------------------------------------------------------------------
// Con Playwright vero (serve il registro npm, nessun browser): il comando costruito da suite() con i filtri seleziona davvero il test.
test('suite() con filtri file:riga e --project: il test cercato compare nel report (Playwright 1.41.2 reale)', async (t) => {
  const { spawnSync } = require('node:child_process');
  const { Lavoro } = require('../src/app.cjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-pwreale-'));
  const repo = path.join(tmp, 'lavoro', 'o__app', 'repo');
  fs.mkdirSync(path.join(repo, 'integration-test'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'app', type: 'module', devDependencies: { '@playwright/test': '1.41.2' } }));
  fs.writeFileSync(path.join(repo, 'playwright.config.js'), "import { defineConfig } from '@playwright/test'\nexport default defineConfig({ testDir: './integration-test', projects: [{ name: 'chromium' }] })\n");
  fs.writeFileSync(path.join(repo, 'integration-test', 'fire-button.spec.js'), [
    "import { test, expect } from '@playwright/test'", '', "test.describe('Fire Button', () => {", "    test.describe('burn', () => {",
    "        test('clears all browser storage', async () => { expect(1).toBe(1) })", "        test('clears tabs', async () => { expect(1).toBe(1) })", '    })', '})', ''].join('\n'));
  const inst = spawnSync('npm install --no-audit --no-fund', { cwd: repo, shell: true, encoding: 'utf8', timeout: 180000 });
  if (inst.status !== 0) return t.skip('registro npm non raggiungibile');
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null, scadenzaTotale: Date.now() + 3600000,
    cfg: { budget: { buildMin: 5, installazioneMin: 5, browserMin: 5, baselineMin: 10, versioneMin: 5, serverMin: 3, massimoVersioni: 5 }, workers: 1, ci: true, browser: 'chromium', xvfb: false } };
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__app', 'log'), { recursive: true });
  const lavoro = new Lavoro({ progetto: 'o/app', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'playwright.config.js', dirConfig: '' } }, ctx);
  const s = await lavoro.suite('b'.repeat(40), { tutti: false, nomi: ['chromium'] }, 5, { filtri: ['integration-test/fire-button.spec.js:5'], etichetta: 'prova', senzaValidita: true });
  const titoli = s.letto.test.map((x) => x.titolo);
  assert.deepStrictEqual(titoli, ['Fire Button > burn > clears all browser storage'], 'solo il test selezionato, e presente nel report');
  assert.strictEqual(s.letto.test[0].stato, 'passato');
});

// ---------------------------------------------------------------------------------------------
test('ripeti --modo suite: nessun filtro file:riga, si ripete l\'intera suite e si leggono solo i test cercati', async () => {
  const x = costruisciCampagna();
  const log = console.log;
  console.log = () => {};
  try {
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 2, cosa: 'transizioni', modo: 'suite' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; }
  const chiamate = fs.readFileSync(x.traccia, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.strictEqual(chiamate.length, 4, 'due versioni, due tentativi ciascuna');
  assert.ok(chiamate.every((a) => !a.some((s) => /^a\.spec\.ts:\d+$/.test(s))), 'nessun filtro');
  const csvTesto = fs.readFileSync(path.join(x.campagna, 'ripetizioni.csv'), 'utf8');
  assert.match(csvTesto, /transizione_riprodotta/);
  assert.match(csvTesto, /suite_intera/);
  const rip = JSON.parse(fs.readFileSync(path.join(x.campagna, 'ripetizioni', 'o__app', `${x.shaRotto.slice(0, 8)}-fallimento.json`), 'utf8'));
  assert.deepStrictEqual(Object.keys(rip.tentativi[0].risultati), ['a.spec.ts > regressione > chromium'], 'solo il test cercato nel risultato');
  delete process.env.TRACCIA_CHIAMATE;
});

test('trovaCampagna: "ultima" come parola chiave e anche come percorso inesistente (/risultati/ultima)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-tc-'));
  for (const n of ['replay-20261112-100000', 'replay-20261112-110000']) fs.mkdirSync(path.join(tmp, 'risultati', n, 'app'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'risultati', 'scelta-x', 'app'), { recursive: true });
  const cfg = { base: tmp };
  const ultima = path.join(tmp, 'risultati', 'replay-20261112-110000');
  assert.strictEqual(R.trovaCampagna(cfg, 'ultima', 'uso'), ultima);
  assert.strictEqual(R.trovaCampagna(cfg, path.join(tmp, 'risultati', 'ultima'), 'uso'), ultima);
  assert.strictEqual(R.trovaCampagna(cfg, 'replay-20261112-100000', 'uso'), path.join(tmp, 'risultati', 'replay-20261112-100000'));
  assert.throws(() => R.trovaCampagna(cfg, undefined, 'uso'), /uso/);
});

// ---------------------------------------------------------------------------------------------
test('selezionaBersagli --cosa iniziali: ogni finestra fallito_dall_inizio sulla sua prima osservazione', () => {
  const analisi = {
    finestre: [
      { test: 'A', classe: 'fallito_dall_inizio', daVersione: 'shaVecchia', aVersione: 'shaNuova' },
      { test: 'B', classe: 'fallito_dall_inizio', daVersione: 'shaVecchia', aVersione: 'shaNuova' },
      { test: 'C', classe: 'fallito_dall_inizio', daVersione: 'shaMedia', aVersione: 'shaNuova' },
      { test: 'T', classe: 'passa_poi_fallisce', primaTransizione: { daVersione: 'shaV', aVersione: 'shaF' } },
    ],
    osservazioni: [],
  };
  const r = R.selezionaBersagli(analisi, { cosa: 'iniziali' });
  assert.deepStrictEqual(r.coppie.map((c) => [c.test, c.tipo, c.shaFallimento]), [['A', 'iniziale', 'shaVecchia'], ['B', 'iniziale', 'shaVecchia'], ['C', 'iniziale', 'shaMedia']]);
  assert.deepStrictEqual([...r.bersagli.keys()].sort(), ['shaMedia|fallimento', 'shaVecchia|fallimento']);
  assert.deepStrictEqual([...r.bersagli.get('shaVecchia|fallimento').ids].sort(), ['A', 'B']);
});

test('ripeti --cosa iniziali: ripete sulla prima osservazione, scrive il verdetto e lo associa alla finestra', async () => {
  const x = costruisciCampagna();
  const log = console.log;
  console.log = () => {};
  try {
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 2, cosa: 'iniziali' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; }
  const csvTesto = fs.readFileSync(path.join(x.campagna, 'ripetizioni.csv'), 'utf8').trim().split('\n');
  assert.strictEqual(csvTesto.length, 2, 'una sola riga: "sempre rosso" (fallisce in tutte le versioni)');
  assert.match(csvTesto[1], /sempre rosso/);
  assert.match(csvTesto[1], /,iniziale,/);
  assert.ok(csvTesto[1].includes(x.shaBuono), 'ripetuto sulla prima osservazione (la versione piu vecchia)');
  assert.match(csvTesto[1], /fallimento_riprodotto/);
  const fin = fs.readFileSync(path.join(x.campagna, 'finestre', 'riepilogo-finestre.md'), 'utf8');
  assert.match(fin, /Falliti dall'inizio con ripetizione eseguita \| 1 su 1 \(fallimento_riprodotto 1\)/);
  delete process.env.TRACCIA_CHIAMATE;
});

test('checkout con puliziaVersione: rimuove file non tracciati, ignorati (dist) e node_modules e azzera lo stato dell\'installazione; senza l\'opzione non tocca nulla', () => {
  const { Lavoro } = require('../src/app.cjs');
  const crea = (puliziaVersione) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-pulizia-'));
    const repo = path.join(tmp, 'lavoro', 'o__r', 'repo');
    fs.mkdirSync(repo, { recursive: true });
    const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    fs.writeFileSync(path.join(repo, '.gitignore'), 'dist/\nnode_modules/\n');
    fs.writeFileSync(path.join(repo, 'a.txt'), '1'); g('add', '-A'); g('commit', '-q', '-m', 'uno');
    const sha = g('rev-parse', 'HEAD');
    for (const d of ['dist', 'node_modules/pkg']) { fs.mkdirSync(path.join(repo, d), { recursive: true }); fs.writeFileSync(path.join(repo, d, 'x.js'), 'x'); }
    fs.writeFileSync(path.join(repo, 'non-tracciato.txt'), 'u');
    fs.writeFileSync(path.join(repo, '.git', 'e2ereplay-installazione.json'), '{"impronta":"abc"}');
    const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null, scadenzaTotale: Date.now() + 3600000, cfg: { budget: {}, puliziaVersione } };
    const l = new Lavoro({ progetto: 'o/r', commit: sha }, { piano: { dirInstallazione: '', dirPackage: '', config: 'c.ts', dirConfig: '' } }, ctx);
    l.checkout(sha);
    return repo;
  };
  const con = crea(true);
  assert.ok(!fs.existsSync(path.join(con, 'dist')), 'dist (ignorata) rimossa');
  assert.ok(!fs.existsSync(path.join(con, 'non-tracciato.txt')), 'file non tracciato rimosso');
  assert.ok(!fs.existsSync(path.join(con, 'node_modules')), 'node_modules rimossa: si reinstalla');
  assert.ok(!fs.existsSync(path.join(con, '.git', 'e2ereplay-installazione.json')), 'stato dell\'installazione azzerato');
  assert.ok(fs.existsSync(path.join(con, 'a.txt')) && fs.existsSync(path.join(con, '.git')));
  const senza = crea(false);
  assert.ok(fs.existsSync(path.join(senza, 'dist', 'x.js')) && fs.existsSync(path.join(senza, 'non-tracciato.txt')) && fs.existsSync(path.join(senza, '.git', 'e2ereplay-installazione.json')), 'senza opzione resta tutto');
});

// ---------------------------------------------------------------------------------------------
// Costruire PRIMA della raccolta (caso Fabric.js con --pulisci-versione: storico 0/5, "Cannot find module .../dist/index.node.cjs")
test('ripeti con puliziaVersione e una libreria che richiede dist: la costruzione precede la raccolta su ogni versione', async () => {
  const x = costruisciCampagna();
  process.env.FAKE_DIST = '1';
  x.cfg.puliziaVersione = true;
  const log = console.log;
  console.log = () => {};
  try {
    await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 2, cosa: 'transizioni' }, x.cfg, x.runtime, x.major);
  } finally { console.log = log; delete process.env.FAKE_DIST; }
  const csvTesto = fs.readFileSync(path.join(x.campagna, 'ripetizioni.csv'), 'utf8');
  assert.match(csvTesto, /transizione_riprodotta/, 'entrambe le versioni sono state eseguite nonostante la pulizia di dist');
  assert.ok(!/non_verificata/.test(csvTesto));
  delete process.env.TRACCIA_CHIAMATE;
});

test('preparaBuild: una volta per versione, anche se chiamata piu volte; dopo il checkout si rifa', async () => {
  const { Lavoro } = require('../src/app.cjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-build-'));
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\necho "$@" >> "$FILE_COSTRUZIONI"\nexit 0\n', { mode: 0o755 });
  process.env.FILE_COSTRUZIONI = path.join(tmp, 'costruzioni.txt');
  const major = Number(process.versions.node.split('.')[0]);
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map([[major, { dir: bin, versione: process.versions.node, major, exe: path.join(bin, 'node') }]]), runtimePreferito: major,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5 }, puliziaVersione: false } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'a', scripts: { build: 'x' } }));
  const l = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', buildPrima: true, lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'c.ts', dirConfig: '' } }, ctx);
  try {
    await l.preparaBuild('b'.repeat(40));
    await l.preparaBuild('b'.repeat(40));
    assert.strictEqual(fs.readFileSync(process.env.FILE_COSTRUZIONI, 'utf8').trim().split('\n').length, 1, 'una sola costruzione per la stessa versione');
    await l.preparaBuild('c'.repeat(40));
    assert.strictEqual(fs.readFileSync(process.env.FILE_COSTRUZIONI, 'utf8').trim().split('\n').length, 2, 'un\'altra versione si ricostruisce');
    l.costruitaPer = null; // come dopo un checkout
    await l.preparaBuild('c'.repeat(40));
    assert.strictEqual(fs.readFileSync(process.env.FILE_COSTRUZIONI, 'utf8').trim().split('\n').length, 3);
  } finally { delete process.env.FILE_COSTRUZIONI; }
});

// ---------------------------------------------------------------------------------------------
// "stesso assetto della campagna" vale anche per i worker
test('ripeti usa il numero di worker della campagna (configurazione-usata.json); --workers lo cambia', async () => {
  const lanciaCon = async (args, workersCampagna) => {
    const x = costruisciCampagna();
    if (args.workers !== undefined) x.cfg.workers = args.workers; // come fa facile.cjs con --workers: il valore va in cfg prima di ripetere
    if (workersCampagna !== null) fs.writeFileSync(path.join(x.campagna, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '1.0.0', workers: workersCampagna }));
    const log = console.log;
    console.log = () => {};
    try {
      await R.ripetiCampagna({ _: ['ripeti', x.campagna], volte: 1, cosa: 'transizioni', ...args }, x.cfg, x.runtime, x.major);
    } finally { console.log = log; }
    const chiamate = fs.readFileSync(x.traccia, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    delete process.env.TRACCIA_CHIAMATE;
    return [...new Set(chiamate.flatMap((a) => a.filter((s) => /^--workers=/.test(s))))];
  };
  assert.deepStrictEqual(await lanciaCon({}, 4), ['--workers=4'], 'campagna a 4 worker: la ripetizione usa 4 worker');
  assert.deepStrictEqual(await lanciaCon({}, null), ['--workers=1'], 'senza configurazione-usata.json resta il predefinito');
  assert.deepStrictEqual(await lanciaCon({ workers: 2 }, 4), ['--workers=2'], '--workers esplicito vince');
});

// 1.0.0: i cloni creati dalla versione precedente ("Facile E2EGit") hanno lo stato dell'installazione in facile-installazione.json: lo si adotta, cosi non si reinstalla tutto
test('stato dell\'installazione: il vecchio facile-installazione.json si adotta con il nuovo nome (e un file gia nuovo non si tocca)', () => {
  const { Lavoro } = require('../src/app.cjs');
  const crea = (vecchio, nuovo) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-stato-'));
    const repo = path.join(tmp, 'lavoro', 'o__r', 'repo');
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    if (vecchio) fs.writeFileSync(path.join(repo, '.git', 'facile-installazione.json'), vecchio);
    if (nuovo) fs.writeFileSync(path.join(repo, '.git', 'e2ereplay-installazione.json'), nuovo);
    const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null, scadenzaTotale: Date.now() + 3600000, cfg: { budget: {} } };
    new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { dirInstallazione: '', dirPackage: '', config: 'c.ts', dirConfig: '' } }, ctx);
    return path.join(repo, '.git');
  };
  const g1 = crea('{"impronta":"vecchia"}', null);
  assert.ok(!fs.existsSync(path.join(g1, 'facile-installazione.json')));
  assert.strictEqual(fs.readFileSync(path.join(g1, 'e2ereplay-installazione.json'), 'utf8'), '{"impronta":"vecchia"}');
  const g2 = crea('{"impronta":"vecchia"}', '{"impronta":"nuova"}');
  assert.strictEqual(fs.readFileSync(path.join(g2, 'e2ereplay-installazione.json'), 'utf8'), '{"impronta":"nuova"}');
  assert.ok(fs.existsSync(path.join(g2, 'facile-installazione.json')), 'se esistono entrambi non si tocca niente');
  assert.doesNotThrow(() => crea(null, null), 'nessun clone ancora: nessun errore');
});
