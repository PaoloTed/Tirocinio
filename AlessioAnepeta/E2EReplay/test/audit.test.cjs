'use strict';
// Controllo dei file costruiti: il caso Fabric.js generalizzato.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const A = require('../src/audit.cjs');

const sha = (n) => `s${n}`.padEnd(40, '0');
function clone(lavoroDir, progetto, { scripts = {}, ignorati = [], altroIgnorato = [] } = {}) {
  const repo = path.join(lavoroDir, progetto.replace('/', '__'), 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
  g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'dist/\nbuild/\nnode_modules/\ncache-x/\n');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'x', scripts }));
  g('add', '-A'); g('commit', '-q', '-m', 'uno');
  for (const d of ignorati) { fs.mkdirSync(path.join(repo, d), { recursive: true }); fs.writeFileSync(path.join(repo, d, 'f.js'), '1'); }
  for (const d of altroIgnorato) { fs.mkdirSync(path.join(repo, d), { recursive: true }); fs.writeFileSync(path.join(repo, d, 'f.js'), '1'); }
  return repo;
}
function campagna(radice, nome, apps) {
  const dir = path.join(radice, nome);
  for (const [progetto, { versioni, logBuild = 0, ricetta = null, caso = null }] of Object.entries(apps)) {
    const dirApp = path.join(dir, 'app', progetto.replace('/', '__'));
    fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
    fs.mkdirSync(path.join(dirApp, 'log'), { recursive: true });
    for (let o = 0; o < versioni; o++) fs.writeFileSync(path.join(dirApp, 'versioni', `0${o}-${sha(o).slice(0, 8)}.json`), JSON.stringify({ sha: sha(o), ordine: o, test: [{ id: 't', file: 'a.ts', titolo: 't', progetto: 'chromium', stato: 'passato' }], blobTest: { 'a.ts': 'B' }, blobConfig: 'C' }));
    for (let i = 0; i < logBuild; i++) fs.writeFileSync(path.join(dirApp, 'log', `build-${String(i).padStart(8, '0')}.txt`), 'ok');
    fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto, classe: 'facile', baseline: { sha: sha(0) }, piano: { dirInstallazione: '', dirPackage: '' }, ricetta, caso, storico: { versioni: [] } }));
  }
  fs.writeFileSync(path.join(dir, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '1.0.0 (2026-11-12)' }));
  return dir;
}

test('artefattiIgnorati: cartelle generate ignorate da Git, esclusa node_modules; clone assente = null', () => {
  const lavoro = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-audit-'));
  const repo = clone(lavoro, 'o/x', { ignorati: ['dist', 'node_modules/pkg'], altroIgnorato: ['cache-x'] });
  assert.deepStrictEqual(A.artefattiIgnorati(repo), ['dist']);
  assert.strictEqual(A.artefattiIgnorati(path.join(lavoro, 'non-esiste')), null);
});

test('audit: i sei esiti (rischio, costruzione per versione, ricetta, nessun artefatto, da verificare, senza storico) e il caso noto escluso', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-audit-'));
  const lavoro = path.join(tmp, 'lavoro');
  clone(lavoro, 'o/rischio', { scripts: { build: 'x' }, ignorati: ['dist'] });
  clone(lavoro, 'o/costruita', { scripts: { build: 'x' }, ignorati: ['dist'] });
  clone(lavoro, 'o/ricetta', { scripts: { build: 'x' }, ignorati: ['dist'] });
  clone(lavoro, 'o/pulita', { scripts: {} });
  clone(lavoro, 'o/prepare', { scripts: { prepare: 'npm run build' } });
  clone(lavoro, 'o/sola', { scripts: { build: 'x' }, ignorati: ['dist'] });
  clone(lavoro, 'o/caso', { scripts: { build: 'x' }, ignorati: ['dist'] });
  const c = campagna(path.join(tmp, 'risultati'), 'replay-20261112-100000', {
    'o/rischio': { versioni: 6 }, 'o/costruita': { versioni: 6, logBuild: 6 }, 'o/ricetta': { versioni: 6, ricetta: { prima: ['npm run build'] } },
    'o/pulita': { versioni: 6 }, 'o/prepare': { versioni: 6 }, 'o/sola': { versioni: 1 }, 'o/caso': { versioni: 4, caso: 'mio' },
  });
  const righe = A.auditCostruzione([c], lavoro);
  const per = Object.fromEntries(righe.map((r) => [r.progetto, r.esito]));
  assert.deepStrictEqual(per, { 'o/costruita': 'costruzione_per_versione', 'o/pulita': 'nessun_artefatto_rilevato', 'o/prepare': 'da_verificare', 'o/ricetta': 'costruzione_per_versione', 'o/rischio': 'rischio_artefatti_non_ricostruiti', 'o/sola': 'senza_storico' });
  assert.ok(!('o/caso' in per), 'i casi noti non sono campione');
  const dir = path.join(tmp, 'out');
  const conta = A.scriviAudit(dir, righe);
  assert.strictEqual(conta.rischio_artefatti_non_ricostruiti, 1);
  const md = fs.readFileSync(path.join(dir, 'audit-costruzione.md'), 'utf8');
  assert.match(md, /\| o\/rischio \| 6 \| 0 \| no \| si \| - \| dist \| rischio_artefatti_non_ricostruiti \|/);
  assert.match(fs.readFileSync(path.join(dir, 'audit-costruzione.csv'), 'utf8'), /o\/rischio,.*rischio_artefatti_non_ricostruiti/);
});

test('valuta: senza clone leggibile non si pronuncia', () => {
  assert.strictEqual(A.valuta({ versioniComplete: 6, logBuild: 0, ricettaPrima: false, scripts: null, artefatti: null }).esito, 'non_verificabile');
  assert.strictEqual(A.valuta({ versioniComplete: 6, logBuild: 5, ricettaPrima: false, scripts: null, artefatti: null }).esito, 'costruzione_per_versione');
});
