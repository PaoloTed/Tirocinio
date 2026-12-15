'use strict';
// Ricette per applicazione e riconoscimento di Yarn moderno.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { classifica } = require('../src/classifica.cjs');
const { caricaRicetta, normalizza, elencaRicette, impronta } = require('../src/ricette.cjs');
const { Lavoro, Arresto } = require('../src/app.cjs');

const CFG_WS = "export default { webServer: { command: 'npm run dev', url: 'http://localhost:3000' }, use: { baseURL: 'http://localhost:3000' } };";
const PKG = JSON.stringify({ scripts: { start: 'vite' }, devDependencies: { '@playwright/test': '1' } });
const cand = (files, contenuti = {}, ricetta = null) => classifica({ progetto: 'x/y', files, leggi: (p) => contenuti[p] ?? null, nodeMajor: 20, ricetta });

// ---- file di ricette
test('normalizza: prima come testo diventa elenco, config si normalizza, budget e env validati', () => {
  const r = normalizza('a/b', { config: './e2e\\playwright.config.ts', prima: ' make dev ', env: { A: '1' }, budget: { baselineMin: 40 }, note: 'x' });
  assert.deepStrictEqual(r, { config: 'e2e/playwright.config.ts', prima: ['make dev'], installazione: null, env: { A: '1' }, budget: { baselineMin: 40 }, note: 'x' });
});
test('normalizza: un refuso nelle chiavi o nei limiti e un errore, non viene ignorato', () => {
  assert.throws(() => normalizza('a/b', { confg: 'x' }), /chiave sconosciuta "confg"/);
  assert.throws(() => normalizza('a/b', { budget: { baselineMinuti: 5 } }), /budget: chiave sconosciuta/);
  assert.throws(() => normalizza('a/b', { budget: { appMin: -1 } }), /numero >= 0/);
  assert.throws(() => normalizza('a/b', { env: { A: 1 } }), /env deve essere/);
  assert.throws(() => normalizza('a/b', { prima: [''] }), /prima deve essere/);
});
test('caricaRicetta: nome senza distinzione tra maiuscole, file assente = nessuna ricetta, impronta stabile', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-ric-'));
  const file = path.join(dir, 'r.json');
  fs.writeFileSync(file, JSON.stringify({ ricette: { 'Owner/Repo': { config: 'a/playwright.config.ts' } } }));
  const r = caricaRicetta('owner/repo', file);
  assert.strictEqual(r.config, 'a/playwright.config.ts');
  assert.strictEqual(caricaRicetta('altro/repo', file), null);
  assert.strictEqual(caricaRicetta('owner/repo', path.join(dir, 'assente.json')), null);
  assert.deepStrictEqual(elencaRicette(file), ['Owner/Repo']);
  assert.strictEqual(impronta(r), impronta(caricaRicetta('OWNER/REPO', file)));
  assert.strictEqual(impronta(null), '');
});
test('il file dati/ricette.json distribuito e valido', () => {
  const nomi = elencaRicette(path.join(__dirname, '..', 'dati', 'ricette.json'));
  assert.ok(nomi.length >= 4);
});

// ---- classificazione con ricetta
test('ricetta.config: sceglie tra configurazioni alla stessa profondita (niente config_ambigua)', () => {
  const f = ['package.json', 'package-lock.json', 'a/playwright.config.ts', 'b/playwright.config.ts'];
  assert.strictEqual(cand(f, { 'a/playwright.config.ts': CFG_WS, 'package.json': PKG }).motivi[0].codice, 'config_ambigua');
  const r = cand(f, { 'a/playwright.config.ts': CFG_WS, 'b/playwright.config.ts': CFG_WS, 'package.json': PKG }, normalizza('x/y', { config: 'b/playwright.config.ts' }));
  assert.ok(r.piano, 'classificazione completata');
  assert.strictEqual(r.piano.config, 'b/playwright.config.ts');
  assert.ok(r.motivi.some((m) => m.codice === 'ricetta'));
});
test('ricetta.config: vale anche dentro examples/, che altrimenti si scarta', () => {
  const f = ['package.json', 'package-lock.json', 'apps/examples/e2e/playwright.config.ts'];
  assert.strictEqual(cand(f).motivi[0].codice, 'config_assente');
  const r = cand(f, { 'apps/examples/e2e/playwright.config.ts': CFG_WS, 'package.json': PKG }, normalizza('x/y', { config: 'apps/examples/e2e/playwright.config.ts' }));
  assert.ok(r.piano);
  assert.strictEqual(r.piano.config, 'apps/examples/e2e/playwright.config.ts');
});
test('ricetta.config assente al commit: blocco ricetta_config_non_trovata', () => {
  const r = cand(['package.json', 'package-lock.json'], {}, normalizza('x/y', { config: 'nope/playwright.config.ts' }));
  assert.strictEqual(r.classe, 'escluso');
  assert.strictEqual(r.motivi.find((m) => m.tipo === 'blocco').codice, 'ricetta_config_non_trovata');
});
test('Yarn moderno: bloccato senza ricetta.installazione, rischio con la ricetta', () => {
  const f = ['package.json', 'yarn.lock', '.yarnrc.yml', 'playwright.config.ts'];
  const c = { 'playwright.config.ts': CFG_WS, 'package.json': PKG, '.yarnrc.yml': 'nodeLinker: node-modules\n' };
  assert.strictEqual(cand(f, c).motivi.find((m) => m.tipo === 'blocco').codice, 'yarn_moderno');
  const r = cand(f, c, normalizza('x/y', { installazione: 'yarn install --immutable' }));
  assert.ok(r.piano && r.classe === 'da_provare');
});
test('.yarnrc.yml che fissa solo Yarn Classic (yarnPath yarn-1.22.x) non e Yarn moderno (caso ng-bootstrap)', () => {
  const f = ['package.json', 'yarn.lock', '.yarnrc.yml', 'playwright.config.ts'];
  const r = cand(f, { 'playwright.config.ts': CFG_WS, 'package.json': PKG, '.yarnrc.yml': 'yarnPath: .yarn/releases/yarn-1.22.4.js\n' });
  assert.ok(r.piano && !r.motivi.some((m) => m.codice === 'yarn_moderno'));
});

// ---- esecuzione: comandi prima della raccolta, ambiente, limiti
function lavoroConRicetta(ricetta) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-ricl-'));
  const file = path.join(tmp, 'ricette.json');
  fs.writeFileSync(file, JSON.stringify({ ricette: { 'o/r': ricetta } }));
  process.env.E2EREPLAY_RICETTE = file;
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null, scadenzaTotale: Date.now() + 3600000,
    cfg: { budget: { buildMin: 5, installazioneMin: 8, baselineMin: 10, versioneMin: 10, appMin: 30, serverMin: 3, massimoVersioni: 20 }, workers: 1, ci: true, browser: 'chromium' } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  const lavoro = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '' } }, ctx);
  return { lavoro, repo, finally: () => { delete process.env.E2EREPLAY_RICETTE; } };
}

test('preparaRicetta: esegue i comandi nella cartella di installazione con le variabili della ricetta', async () => {
  const x = lavoroConRicetta({ prima: ["node -e \"require('fs').writeFileSync('prodotto.txt', process.env.MIA_VAR)\""], env: { MIA_VAR: 'ciao' } });
  try {
    await x.lavoro.preparaRicetta('b'.repeat(40));
    assert.strictEqual(fs.readFileSync(path.join(x.repo, 'prodotto.txt'), 'utf8'), 'ciao');
  } finally { x.finally(); }
});
test('preparaRicetta: un comando che fallisce ferma la versione con causa ricetta_fallita', async () => {
  const x = lavoroConRicetta({ prima: ['node -e "process.exit(3)"'] });
  try {
    await assert.rejects(() => x.lavoro.preparaRicetta('b'.repeat(40)), (e) => e instanceof Arresto && e.causa === 'ricetta_fallita' && e.fase === 'preparazione');
  } finally { x.finally(); }
});
test('bud: i limiti della ricetta hanno la precedenza su quelli della configurazione', () => {
  const x = lavoroConRicetta({ budget: { baselineMin: 40, massimoVersioni: 3 } });
  try {
    assert.strictEqual(x.lavoro.bud('baselineMin'), 40);
    assert.strictEqual(x.lavoro.bud('massimoVersioni'), 3);
    assert.strictEqual(x.lavoro.bud('versioneMin'), 10);
  } finally { x.finally(); }
});

// ---- Se anche l'installazione senza script fallisce, l'arresto riporta entrambe le cause
test('installa: ripiego senza script fallito -> arresto con "senza script" e "con script"', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-inst-'));
  const shim = path.join(tmp, 'bin');
  fs.mkdirSync(shim);
  fs.writeFileSync(path.join(shim, 'npm'), `#!/bin/sh
case "$*" in
  *--ignore-scripts*) echo "npm ERR! SECONDO_ERRORE senza script"; exit 1;;
  *) printf '%s\\n' '> pkgx@1.0.0 prepare' '> build' 'sh: 1: webpack: not found' 'npm ERR! code 127' 'npm ERR! command failed'; exit 127;;
esac
`, { mode: 0o755 });
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map([[20, { dir: shim, versione: '20.11.1', major: 20, exe: path.join(shim, 'node') }]]), runtimePreferito: 20,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5, installazioneMin: 5, baselineMin: 10, versioneMin: 10, appMin: 30, serverMin: 3, massimoVersioni: 20 }, workers: 1, ci: true, browser: 'chromium' } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'pkgx' }));
  fs.writeFileSync(path.join(repo, 'package-lock.json'), '{}');
  const lavoro = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '' } }, ctx);
  await assert.rejects(() => lavoro.installa('b'.repeat(40)), (e) => {
    assert.ok(e instanceof Arresto && e.fase === 'installazione');
    assert.match(e.dettaglio, /senza script:.*SECONDO_ERRORE/s);
    assert.match(e.dettaglio, /con script:/);
    return true;
  });
  assert.ok(fs.readdirSync(path.join(lavoro.dirApp, 'log')).some((f) => f.startsWith('installazione-senza-script-')), 'il ripiego e stato tentato');
});

// ---- Motivo per cui il ripiego senza script non si applica (caso openmct)
const { diagnosiScriptRadice } = require('../src/processi.cjs');
test('diagnosiScriptRadice: intestazione dello script che fallisce ed errore di npm riconosciuti sul testo reale di openmct', () => {
  const t = ['$ npm ci --no-audit --no-fund --loglevel=error --foreground-scripts', '> @percy/core@1.27.4 postinstall', '> node ./post-install', '> openmct@4.0.0-next prepare',
    '> npm run build:prod && npx tsc', '> openmct@4.0.0-next build:prod', '> webpack --config ./.webpack/webpack.prod.mjs', 'sh: 1: webpack: not found', 'npm ERR! code 127', 'npm ERR! command failed'].join('\n');
  const d = diagnosiScriptRadice(t, { gestore: 'npm', nomeRadice: 'openmct' });
  assert.strictEqual(d.ultimaIntestazione, 'openmct');
  assert.strictEqual(d.erroreNpm, true);
  assert.strictEqual(diagnosiScriptRadice('', { gestore: 'npm', nomeRadice: 'x' }).ultimaIntestazione, null);
});

test('installa: se il ripiego senza script non si applica, l\'arresto ne riporta il motivo', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-inst2-'));
  const shim = path.join(tmp, 'bin');
  fs.mkdirSync(shim);
  fs.writeFileSync(path.join(shim, 'npm'), '#!/bin/sh\nprintf \'%s\\n\' \'sh: 1: webpack: not found\' \'npm ERR! code 127\'\nexit 127\n', { mode: 0o755 }); // nessuna intestazione di script: il ripiego non si applica
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map([[20, { dir: shim, versione: '20.11.1', major: 20, exe: path.join(shim, 'node') }]]), runtimePreferito: 20,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5, installazioneMin: 5, baselineMin: 10, versioneMin: 10, appMin: 30, serverMin: 3, massimoVersioni: 20 }, workers: 1, ci: true, browser: 'chromium' } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'pkgx' }));
  fs.writeFileSync(path.join(repo, 'package-lock.json'), '{}');
  const lavoro = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '' } }, ctx);
  await assert.rejects(() => lavoro.installa('b'.repeat(40)), (e) => {
    assert.ok(e instanceof Arresto && e.fase === 'installazione');
    assert.match(e.dettaglio, /ripiego senza script non applicato/);
    assert.match(e.dettaglio, /"nomeRadice":"pkgx"/);
    assert.match(e.dettaglio, /"ultimaIntestazione":null/);
    return true;
  });
  assert.ok(!fs.readdirSync(path.join(lavoro.dirApp, 'log')).some((f) => f.startsWith('installazione-senza-script-')), 'il ripiego non e stato tentato');
});

// ---- Ripiego sul lockfile non allineato e script del pacchetto radice di un workspace
function ambienteInstalla(scriptNpm, { dirInst = '', radice = null } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-inst3-'));
  const shim = path.join(tmp, 'bin');
  fs.mkdirSync(shim);
  fs.writeFileSync(path.join(shim, 'npm'), scriptNpm, { mode: 0o755 });
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map([[20, { dir: shim, versione: '20.11.1', major: 20, exe: path.join(shim, 'node') }]]), runtimePreferito: 20,
    scadenzaTotale: Date.now() + 3600000, cfg: { budget: { buildMin: 5, installazioneMin: 5, baselineMin: 10, versioneMin: 10, appMin: 30, serverMin: 3, massimoVersioni: 20 }, workers: 1, ci: true, browser: 'chromium' } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(ctx.outDir, 'app', 'o__r', 'log'), { recursive: true });
  const dir = path.join(repo, dirInst);
  fs.mkdirSync(dir, { recursive: true });
  if (radice) fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: radice }));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: dirInst ? 'pkg-interno' : 'pkgx' }));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{}');
  const lavoro = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'npm', lockfile: 'package-lock.json', dirInstallazione: dirInst, dirPackage: '', config: 'playwright.config.ts', dirConfig: '' } }, ctx);
  return { lavoro, dir, tmp };
}

test('installa: lockfile non allineato, ripiego con npm install, dichiarato nello stato e nell\'esito', async () => {
  const sh = '#!/bin/sh\nif [ "$1" = "ci" ]; then printf \'%s\\n\' \'npm ERR! code EUSAGE\' \'npm ERR! `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.\' \'npm ERR! Missing: micromatch@4.0.8 from lock file\'; exit 1; fi\nif [ "$1" = "install" ]; then echo added; exit 0; fi\nexit 2\n';
  const { lavoro } = ambienteInstalla(sh);
  const r = await lavoro.installa('b'.repeat(40));
  assert.strictEqual(r.riusata, false);
  assert.ok(r.lockfileAggiornato, 'il ripiego e dichiarato');
  assert.match(r.lockfileAggiornato.comando, /^npm install /);
  assert.strictEqual(r.lockfileAggiornato.esito, 'riuscito');
  const stato = JSON.parse(fs.readFileSync(lavoro.statoInst, 'utf8'));
  assert.ok(stato.lockfileAggiornato, 'lo stato lo conserva');
  assert.ok(fs.readdirSync(path.join(lavoro.dirApp, 'log')).some((f) => f.startsWith('installazione-lockfile-aggiornato-')), 'log del ripiego');
  const di_nuovo = await lavoro.installa('b'.repeat(40)); // installazione riusata: il flag non si perde
  assert.ok(di_nuovo.riusata === false || di_nuovo.lockfileAggiornato, 'senza node_modules si reinstalla; con node_modules il flag resta');
});

test('installa: il ripiego sul lockfile non scatta con installazione di ricetta ne per altre cause', async () => {
  const sh = '#!/bin/sh\nprintf \'%s\\n\' \'npm ERR! code ERESOLVE\' \'npm ERR! ERESOLVE could not resolve\'\nexit 1\n';
  const { lavoro } = ambienteInstalla(sh);
  await assert.rejects(() => lavoro.installa('b'.repeat(40)), (e) => e instanceof Arresto && e.fase === 'installazione' && e.causa === 'dipendenze_incompatibili');
  assert.ok(!fs.readdirSync(path.join(lavoro.dirApp, 'log')).some((f) => f.startsWith('installazione-lockfile-aggiornato-')), 'ripiego non tentato');
});

test('installa: workspace npm (openmct), lo script prepare e della radice: si ripiega senza script', async () => {
  const sh = '#!/bin/sh\ncase "$*" in *--ignore-scripts*) echo added; exit 0;; esac\nprintf \'%s\\n\' \'> openmct@4.0.0-next prepare\' \'> npm run build:prod\' \'sh: 1: webpack: not found\' \'npm ERR! code 127\' \'npm ERR! command failed\'\nexit 127\n';
  const { lavoro } = ambienteInstalla(sh, { dirInst: 'e2e', radice: 'openmct' });
  const r = await lavoro.installa('b'.repeat(40));
  assert.strictEqual(r.senzaScript, true, 'il nome della radice (openmct) e riconosciuto anche se la cartella di installazione e un altro pacchetto');
});

test('installa: lockfile aggiornato dichiarato anche quando serve il ripiego senza script (difetto trovato su Magick)', async () => {
  const sh = '#!/bin/sh\nif [ "$1" = "ci" ]; then printf \'%s\\n\' \'npm ERR! code EUSAGE\' \'npm ERR! `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.\'; exit 1; fi\ncase "$*" in *--ignore-scripts*) echo added; exit 0;; esac\nprintf \'%s\\n\' \'> pkgx@1.0.0 prepare\' \'sh: 1: webpack: not found\' \'npm ERR! code 127\' \'npm ERR! command failed\'\nexit 127\n';
  const { lavoro } = ambienteInstalla(sh);
  const r = await lavoro.installa('b'.repeat(40));
  assert.strictEqual(r.senzaScript, true);
  assert.ok(r.lockfileAggiornato, 'il lockfile aggiornato resta dichiarato');
  assert.match(r.lockfileAggiornato.comando, /^npm install .*--ignore-scripts$/);
});

test('installa: ENOTEMPTY (installazione interrotta): si tolgono le node_modules e si riprova', async () => {
  // il primo "npm ci" fallisce con ENOTEMPTY finche esiste la cartella node_modules/residuo; poi riesce
  const sh = '#!/bin/sh\nif [ -d node_modules/residuo ]; then printf \'%s\\n\' \'npm ERR! code ENOTEMPTY\' "npm ERR! ENOTEMPTY: directory not empty, rename x to y"; exit 217; fi\necho added; exit 0\n';
  const { lavoro, dir } = ambienteInstalla(sh);
  fs.mkdirSync(path.join(dir, 'node_modules', 'residuo'), { recursive: true });
  const r = await lavoro.installa('b'.repeat(40));
  assert.strictEqual(r.riusata, false);
  assert.ok(!fs.existsSync(path.join(dir, 'node_modules', 'residuo')), 'cartella residua tolta');
});

test('pnpm: il comando "pnpm" nel PATH esegue la versione del lockfile (nx e spacedrive, 14 novembre)', () => {
  if (process.platform !== 'linux') return;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-pnpm-'));
  const ctx = { lavoroDir: path.join(tmp, 'lavoro'), outDir: path.join(tmp, 'out'), base: tmp, runtime: new Map(), runtimePreferito: null, scadenzaTotale: Date.now() + 3600000, cfg: { budget: {}, workers: 1, ci: true, browser: 'chromium' } };
  const repo = path.join(ctx.lavoroDir, 'o__r', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  fs.writeFileSync(path.join(repo, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  const lavoro = new Lavoro({ progetto: 'o/r', commit: 'a'.repeat(40) }, { piano: { gestore: 'pnpm', lockfile: 'pnpm-lock.yaml', dirInstallazione: '', dirPackage: '', config: 'playwright.config.ts', dirConfig: '', pnpmMajor: null } }, ctx);
  const e = lavoro.amb();
  const chiave = Object.keys(e).find((k) => k.toLowerCase() === 'path');
  const primo = e[chiave].split(path.delimiter)[0];
  assert.strictEqual(path.basename(primo), 'shim-pnpm-9', 'lockfileVersion 9 -> pnpm 9');
  assert.match(fs.readFileSync(path.join(primo, 'pnpm'), 'utf8'), /exec npx --yes pnpm@9 "\$@"/);
  assert.ok((fs.statSync(path.join(primo, 'pnpm')).mode & 0o111) !== 0, 'eseguibile');
  fs.writeFileSync(path.join(repo, 'pnpm-lock.yaml'), "lockfileVersion: '6.0'\n");
  assert.strictEqual(path.basename(lavoro.amb()[chiave].split(path.delimiter)[0]), 'shim-pnpm-8', 'lockfileVersion 6 -> pnpm 8');
});
