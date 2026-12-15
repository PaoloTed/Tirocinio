'use strict';
// Casi reali della campagna Linux del 12 novembre: Playwright installato solo nel pacchetto di un workspace
// (dotcom-rendering, chromium-dashboard) e build di un pacchetto che richiede prima quello da cui dipende (floating-ui).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Lavoro } = require('../src/app.cjs');
const { causaDaLog } = require('../src/processi.cjs');

function nuovoLavoro(piano, preparazione) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-mono-'));
  const ctx = {
    lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5, installazioneMin: 5 }, workers: 1, ci: true, browser: 'chromium' },
  };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  if (preparazione) preparazione(repo);
  return { lavoro: new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano }, ctx), repo, tmp };
}
const scrivi = (f, t = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };

test('cwdPw: se il comando playwright sta solo nel pacchetto, si lancia da li e la config e relativa al pacchetto', () => {
  const piano = { dirInstallazione: '', dirPackage: 'dotcom-rendering', config: 'dotcom-rendering/playwright.config.ts', dirConfig: 'dotcom-rendering' };
  const { lavoro, repo } = nuovoLavoro(piano, (r) => scrivi(path.join(r, 'dotcom-rendering', 'node_modules', '.bin', 'playwright')));
  assert.strictEqual(lavoro.cwdPw(), path.join(repo, 'dotcom-rendering'));
  assert.match(lavoro.argsPw('test', ['--list']), /playwright test -c playwright\.config\.ts --list$/);
});

test('cwdPw: se il comando c e alla radice dell installazione, non cambia nulla (comportamento invariato)', () => {
  const piano = { dirInstallazione: '', dirPackage: 'pkg', config: 'pkg/playwright.config.ts', dirConfig: 'pkg' };
  const { lavoro, repo } = nuovoLavoro(piano, (r) => { scrivi(path.join(r, 'node_modules', '.bin', 'playwright')); scrivi(path.join(r, 'pkg', 'node_modules', '.bin', 'playwright')); });
  assert.strictEqual(lavoro.cwdPw(), repo);
  assert.match(lavoro.argsPw('test'), /-c pkg\/playwright\.config\.ts$/);
});

test('cwdPw: se non c e da nessuna parte resta la radice (l errore vero lo mostra il log)', () => {
  const piano = { dirInstallazione: '', dirPackage: 'pkg', config: 'pkg/playwright.config.ts', dirConfig: 'pkg' };
  const { lavoro, repo } = nuovoLavoro(piano);
  assert.strictEqual(lavoro.cwdPw(), repo);
});

test('causaDaLog: ENOENT su un file e file_mancante, non comando_assente; il comando mancante resta comando_assente', () => {
  assert.strictEqual(causaDaLog("[!] Error: Could not load /r/packages/utils/dist/x.mjs (imported by src/index.ts): ENOENT: no such file or directory, open '/r/packages/utils/dist/x.mjs'"), 'file_mancante');
  assert.strictEqual(causaDaLog('sh: 1: playwright: not found'), 'comando_assente');
  assert.strictEqual(causaDaLog('Error: spawn npx ENOENT'), 'comando_assente');
});

// Prova con pnpm reale (serve la rete: registro npm). Si salta se pnpm non e raggiungibile.
test('preparaBuild: pnpm workspace, il build del pacchetto fallisce senza le dipendenze e riesce con --filter <pacchetto>...', async (t) => {
  const prova = spawnSync('npx --yes pnpm@8 --version', { shell: true, encoding: 'utf8', timeout: 120000 });
  if (prova.status !== 0) return t.skip('pnpm non raggiungibile');
  const piano = { gestore: 'pnpm', pnpmMajor: '8', dirInstallazione: '', dirPackage: 'packages/dom', buildPrima: true, dirConfig: 'packages/dom', config: 'packages/dom/playwright.config.ts' };
  const { lavoro, repo } = nuovoLavoro(piano, (r) => {
    scrivi(path.join(r, 'package.json'), JSON.stringify({ name: 'root', private: true }));
    scrivi(path.join(r, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    scrivi(path.join(r, 'packages/utils/package.json'), JSON.stringify({ name: '@t/utils', version: '1.0.0', scripts: { build: "node -e \"require('fs').mkdirSync('dist',{recursive:true});require('fs').writeFileSync('dist/u.js','x')\"" } }));
    scrivi(path.join(r, 'packages/dom/package.json'), JSON.stringify({ name: '@t/dom', version: '1.0.0', dependencies: { '@t/utils': 'workspace:*' }, scripts: { build: "node -e \"require('fs').readFileSync('../utils/dist/u.js')\"" } }));
  });
  const inst = spawnSync('npx --yes pnpm@8 install', { cwd: repo, shell: true, encoding: 'utf8', timeout: 180000 });
  assert.strictEqual(inst.status, 0, inst.stderr);
  // senza il ripiego il build del pacchetto fallirebbe: lo confermiamo
  const diretto = spawnSync('npx --yes pnpm@8 run build', { cwd: path.join(repo, 'packages/dom'), shell: true, encoding: 'utf8', timeout: 120000 });
  assert.notStrictEqual(diretto.status, 0);
  await lavoro.preparaBuild('b'.repeat(40));
  assert.ok(fs.existsSync(path.join(repo, 'packages/utils/dist/u.js')), 'le dipendenze del workspace devono essere state costruite');
  assert.ok(fs.readdirSync(path.join(lavoro.dirApp, 'log')).some((f) => f.startsWith('build-dipendenze-')));
});

// ---------------------------------------------------------------------------------------------
// Browser con finestra senza display (casi altair e DuckDuckGo del 12 novembre)
const { sintomo, valuta } = require('../src/playwright.cjs');
const MSG_X = "browserType.launch: Looks like you launched a headed browser without having a XServer running.\n[pid=2793][err] Missing X server or $DISPLAY";

test('sintomo: browser con finestra senza display e display_assente, non un test fallito', () => {
  assert.deepStrictEqual(sintomo(MSG_X), { categoria: 'ambiente', dettaglio: 'display_assente' });
  assert.deepStrictEqual(sintomo("browserType.launchPersistentContext: Looks like you launched a headed browser without having a XServer running."), { categoria: 'ambiente', dettaglio: 'display_assente' });
  // il messaggio di browser mancante resta quello di prima
  assert.deepStrictEqual(sintomo("browserType.launch: Executable doesn't exist at /x/chrome"), { categoria: 'ambiente', dettaglio: 'browser_non_avviabile' });
});

test('valuta: 62 test su 63 falliti per display assente non sono una baseline avviata, anche se uno passa (caso DuckDuckGo)', () => {
  const falliti = Array(62).fill({ sintomo: sintomo(MSG_X) });
  const letto = { conteggi: { passati: 1, falliti: 62, instabili: 0 }, test: [{ sintomo: null }, ...falliti] };
  assert.deepStrictEqual(valuta(letto), { valida: false, avvisi: ['display_assente'] });
});

test('valuta: pochi fallimenti di avvio del browser tra molti test non invalidano la baseline', () => {
  const letto = { conteggi: { passati: 30, falliti: 10, instabili: 0 }, test: [...Array(2).fill({ sintomo: sintomo(MSG_X) }), ...Array(8).fill({ sintomo: { categoria: 'asserzione', dettaglio: 'assert_generica' } })] };
  assert.ok(valuta(letto).valida);
});

test('argsPw: xvfb-run solo per la suite, solo su Linux e solo se l opzione xvfb e attiva', () => {
  const piano = { dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '' };
  const { lavoro } = nuovoLavoro(piano);
  const linux = process.platform === 'linux';
  lavoro.ctx.cfg.xvfb = true;
  assert.strictEqual(/^xvfb-run -a -s "-screen 0 1280x1024x24" npx --no-install playwright test /.test(lavoro.argsPw('test', ['--reporter=json'])), linux);
  assert.ok(lavoro.argsPw('test', ['--list', '--reporter=json']).startsWith('npx --no-install playwright test'), 'la raccolta non usa il display');
  assert.ok(lavoro.argsPw('install', ['chromium']).startsWith('npx --no-install playwright install'));
  lavoro.ctx.cfg.xvfb = false;
  assert.ok(lavoro.argsPw('test', ['--reporter=json']).startsWith('npx --no-install playwright test'));
});

// ---------------------------------------------------------------------------------------------
// Xvfb-run senza xauth (errore reale del 12 novembre) e controllo preliminare
const { controllaXvfb } = require('../src/runtime.cjs');

function finto(corpo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-xvfb-'));
  fs.writeFileSync(path.join(dir, 'xvfb-run'), `#!/bin/sh\n${corpo}\n`, { mode: 0o755 });
  return { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` };
}

test('causaDaLog: xvfb-run senza xauth e display_virtuale_non_disponibile, non report_assente', () => {
  assert.strictEqual(causaDaLog('$ xvfb-run -a npx playwright test\nxvfb-run: error: xauth command not found\n[fine comando: codice=3]'), 'display_virtuale_non_disponibile');
});

test('controllaXvfb: segnala xvfb-run che fallisce, con il messaggio; ok se funziona; saltato se non richiesto', { skip: process.platform !== 'linux' }, () => {
  const rotto = controllaXvfb({ xvfb: true }, { env: finto('echo "xvfb-run: error: xauth command not found" >&2; exit 3') });
  assert.strictEqual(rotto.ok, false);
  assert.match(rotto.dettaglio, /xauth command not found/);
  const buono = controllaXvfb({ xvfb: true }, { env: finto('exit 0') });
  assert.deepStrictEqual([buono.ok, buono.saltato], [true, false]);
  assert.deepStrictEqual(controllaXvfb({ xvfb: false }, { env: finto('exit 9') }), { ok: true, saltato: true, dettaglio: 'non richiesto' });
  assert.strictEqual(controllaXvfb({ xvfb: true }, { platform: 'win32' }).saltato, true);
});

// ---------------------------------------------------------------------------------------------
// SenzaCommenti non deve scambiare per commento il "/*" dentro una stringa glob (difetto corretto: openmct risultava senza webServer)
const { senzaCommenti, leggiConfig } = require('../src/classifica.cjs');

test('senzaCommenti: un glob con "/*" non apre un commento e il webServer resta visibile (config reale di openmct)', () => {
  const t = `import { devices } from '@playwright/test';
/** @type {import('@playwright/test').PlaywrightTestConfig} */
const config = {
  retries: 2, //Retries 2 times
  testDir: 'tests',
  grepInvert: /@mobile/, //Ignore mobile tests
  testIgnore: '**/*.perf.spec.js', //Ignore performance tests
  timeout: 60 * 1000,
  webServer: {
    command: 'npm run start:coverage',
    url: 'http://localhost:8080/#',
    reuseExistingServer: true //This was originally disabled
  },
};`;
  const c = leggiConfig(t);
  assert.strictEqual(c.webServer, true);
  assert.deepStrictEqual(c.comandi, ['npm run start:coverage']);
  assert.strictEqual(c.porta, 8080);
  assert.strictEqual(c.testDir, 'tests');
  assert.ok(!/Ignore performance tests|Retries 2/.test(senzaCommenti(t)), 'i commenti veri vengono tolti');
});

test('senzaCommenti: stringhe, template, URL e regex restano intatti; i commenti veri spariscono', () => {
  const t = [
    "const a = 'http://x.test/a//b'; // commento",
    'const b = `/* non e un commento ${1} */`;',
    'const c = "**/*.spec.ts"; /* blocco */ const d = 1;',
    'const e = /\\/\\*[a-z]*/g; // regex con "/*" dentro',
    'const f = 10 / 2; // divisione',
  ].join('\n');
  const o = senzaCommenti(t);
  assert.ok(o.includes("'http://x.test/a//b'"));
  assert.ok(o.includes('`/* non e un commento ${1} */`'));
  assert.ok(o.includes('"**/*.spec.ts"') && o.includes('const d = 1;'));
  assert.ok(o.includes('/\\/\\*[a-z]*/g'));
  assert.ok(o.includes('10 / 2;'));
  assert.ok(!/commento\s*$|blocco|divisione|regex con/m.test(o.replace('non e un commento', '')), 'nessun commento vero rimasto');
});
