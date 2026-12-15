'use strict';
// Casi reali del lotto "restanti11" (12 novembre): server orfano sulla porta dopo un timeout (Netlify) e canale Google Chrome mancante (Opencast).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { terminaProcessiInAscolto } = require('../src/processi.cjs');
const { Lavoro, Arresto } = require('../src/app.cjs');

const portaLibera = () => new Promise((ok) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const inAscolto = (porta) => new Promise((ok) => { const c = net.connect(porta, '127.0.0.1'); c.on('connect', () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); });
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
async function orfano(porta) {
  const figlio = spawn(process.execPath, ['-e', `require('net').createServer().listen(${porta},'127.0.0.1');setInterval(()=>{},1000)`], { detached: true, stdio: 'ignore' });
  figlio.unref();
  for (let i = 0; i < 50 && !(await inAscolto(porta)); i++) await attendi(100);
  return figlio;
}

test('terminaProcessiInAscolto: termina il server rimasto sulla porta e libera la porta', { skip: process.platform !== 'linux' }, async () => {
  const porta = await portaLibera();
  const figlio = await orfano(porta);
  assert.ok(await inAscolto(porta), 'la porta e occupata');
  const pids = terminaProcessiInAscolto(porta);
  assert.ok(pids.includes(figlio.pid), 'il processo in ascolto e stato terminato');
  await attendi(300);
  assert.ok(!(await inAscolto(porta)), 'la porta e libera');
  assert.deepStrictEqual(terminaProcessiInAscolto(porta), [], 'nessun processo rimasto');
});

const NPX = `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
const i = a.indexOf('playwright');
const sotto = a[i + 1];
if (sotto === 'install') { if (process.env.FAKE_INSTALL_FALLISCE) { console.error('E: impossibile installare ' + a[i + 2]); process.exit(1); } fs.writeFileSync('.canale-ok', a[i + 2]); process.exit(0); }
const manca = process.env.FAKE_CANALE && !fs.existsSync('.canale-ok') && !a.includes('--list');
const test = (esito, msg) => ({ projectName: 'chromium', status: esito === 'passed' ? 'expected' : 'unexpected', results: [{ status: esito, duration: 5, error: msg ? { message: msg } : undefined }] });
const t = manca ? test('failed', "browserType.launch: Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome\\nRun \\"npx playwright install chrome\\"") : test('passed');
const rep = { config: { rootDir: process.cwd(), projects: [{ name: 'chromium' }] }, suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [{ title: 'carica', file: 'a.spec.ts', line: 3, tests: [t] }], suites: [] }] };
fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify(rep));
`;
function lavoro({ porta = null, liberaPorte = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-stab-'));
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npx'), NPX, { mode: 0o755 });
  const major = Number(process.versions.node.split('.')[0]);
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map([[major, { dir: bin, versione: process.versions.node, major, exe: path.join(bin, 'node') }]]), runtimePreferito: major,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5, installazioneMin: 5, browserMin: 5, baselineMin: 10, versioneMin: 5, serverMin: 3, massimoVersioni: 5 }, workers: 1, ci: true, browser: 'chromium', xvfb: false, liberaPorte } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  const l = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '', porta, avvio: 'webServer' } }, ctx);
  return { l, repo };
}

test('suite: con liberaPorte il server orfano sulla porta del piano viene terminato prima della prova (caso Netlify dopo PWABuilder)', { skip: process.platform !== 'linux' }, async () => {
  const porta = await portaLibera();
  const figlio = await orfano(porta);
  const { l } = lavoro({ porta, liberaPorte: true });
  const s = await l.suite('b'.repeat(40), { tutti: true, nomi: [] }, 5, { etichetta: 'prova', senzaValidita: true });
  assert.strictEqual(s.letto.test[0].stato, 'passato');
  await attendi(300);
  assert.ok(!(await inAscolto(porta)), 'la porta e stata liberata');
  assert.match(fs.readFileSync(l.log('porte-prova.txt'), 'utf8'), /terminati 1 processi in ascolto sulla porta/);
  try { process.kill(figlio.pid, 0); assert.fail('il processo e ancora vivo'); } catch (e) { assert.notStrictEqual(e.name, 'AssertionError'); }
});

test('suite: senza liberaPorte (predefinito) non si tocca nessun processo', { skip: process.platform !== 'linux' }, async () => {
  const porta = await portaLibera();
  const figlio = await orfano(porta);
  try {
    const { l } = lavoro({ porta, liberaPorte: false });
    await l.suite('b'.repeat(40), { tutti: true, nomi: [] }, 5, { etichetta: 'prova', senzaValidita: true });
    assert.ok(await inAscolto(porta), 'il processo e rimasto');
  } finally { try { process.kill(figlio.pid, 'SIGKILL'); } catch { /* gia terminato */ } }
});

test('suite: canale Google Chrome mancante -> playwright install chrome e nuovo tentativo (caso Opencast)', async () => {
  process.env.FAKE_CANALE = '1';
  try {
    const { l, repo } = lavoro();
    fs.writeFileSync(path.join(repo, '.git', 'x'), '');
    const s = await l.suite('b'.repeat(40), { tutti: true, nomi: [] }, 5, { etichetta: 'prova' });
    assert.strictEqual(s.letto.test[0].stato, 'passato', 'dopo l\'installazione la prova passa');
    assert.ok(fs.existsSync(l.log('canale-chrome.txt')), 'installazione registrata nei log');
  } finally { delete process.env.FAKE_CANALE; }
});

test('suite: se il canale non si puo installare l\'arresto lo dice (browser:canale_non_installabile)', async () => {
  process.env.FAKE_CANALE = '1';
  process.env.FAKE_INSTALL_FALLISCE = '1';
  try {
    const { l } = lavoro();
    await assert.rejects(() => l.suite('b'.repeat(40), { tutti: true, nomi: [] }, 5, { etichetta: 'prova' }), (e) => e instanceof Arresto && e.fase === 'browser' && e.causa === 'canale_non_installabile');
  } finally { delete process.env.FAKE_CANALE; delete process.env.FAKE_INSTALL_FALLISCE; }
});
