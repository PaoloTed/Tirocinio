'use strict';
// Ricetta di pulsejet/memories (10 dicembre): app di Nextcloud con database SQLite. Il server (Nextcloud 28 con il PHP incorporato) lo avvia
// Playwright (webServer) a ogni esecuzione dei test; dati/nc-avvio.cjs ripristina prima i dati preparati da dati/nc-prepara.cjs, perche i test
// della timeline cancellano immagini. dati/nc-config.cjs inserisce il webServer nella configurazione dei test del repository.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const radice = path.join(__dirname, '..');
const ricetta = JSON.parse(fs.readFileSync(path.join(radice, 'dati', 'ricette.json'), 'utf8')).ricette['pulsejet/memories'];
const config = path.join(radice, 'dati', 'nc-config.cjs');
const avvio = path.join(radice, 'dati', 'nc-avvio.cjs');
const prepara = path.join(radice, 'dati', 'nc-prepara.cjs');

// Configurazione dei test al commit del dataset (49e32fe6), invariata.
const ORIGINALE = `import { PlaywrightTestConfig } from '@playwright/test';

const config: PlaywrightTestConfig = {
  testDir: './e2e',
  timeout: 600 * 1000,
  expect: {
    timeout: 30 * 1000,
  },
  reporter: 'html',
};

export default config;
`;

function applica(testo, argomenti = [], cwd) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-cfg-'));
  const file = path.join(dir, 'playwright.config.ts');
  fs.writeFileSync(file, testo);
  const r = spawnSync(process.execPath, [config, file, ...argomenti], { encoding: 'utf8', cwd: cwd || dir });
  return { dir, file, r, dopo: fs.readFileSync(file, 'utf8') };
}
const pulisci = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test('memories: la ricetta compila l app, prepara Nextcloud e la configurazione; nessun server avviato a mano', () => {
  assert.ok(ricetta.prima.length >= 5);
  assert.ok(/make patch-external build-js-production/.test(ricetta.prima.join('\n')), 'compilazione di js/');
  assert.ok(/node \/app\/dati\/nc-prepara\.cjs/.test(ricetta.prima.join('\n')));
  assert.ok(/node \/app\/dati\/nc-config\.cjs playwright\.config\.ts/.test(ricetta.prima[ricetta.prima.length - 1]), 'la configurazione si prepara per ultima');
  assert.ok(!ricetta.prima.some((c) => /setsid|nohup|php -S/.test(c)), 'il server lo avvia Playwright, non la ricetta');
  assert.ok(/php-sqlite3/.test(ricetta.prima.join('\n')), 'PHP con SQLite');
  for (const f of [config, avvio, prepara]) assert.ok(!/[^\x00-\x7F]/.test(fs.readFileSync(f, 'utf8')), `${path.basename(f)}: solo ASCII`);
  assert.ok(!/[^\x00-\x7F]/.test(ricetta.note), 'nota solo ASCII');
});

test('nc-config.cjs: inserisce il webServer subito dopo testDir, con le due cartelle tra virgolette, e lascia il resto invariato', () => {
  const { dir, r, dopo } = applica(ORIGINALE, ['/dati/lavoro/pulsejet__memories/nextcloud', '/app/dati/nc-avvio.cjs']);
  try {
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(/testDir: '\.\/e2e',\n  \/\/ e2ereplay: nc-config[^\n]*\n  webServer: \{\n/.test(dopo), dopo);
    assert.ok(/command: "node \\"\/app\/dati\/nc-avvio\.cjs\\" \\"\/dati\/lavoro\/pulsejet__memories\/nextcloud\\"",/.test(dopo), dopo);
    assert.ok(/url: 'http:\/\/localhost:8080\/index\.php\/login'/.test(dopo) && /reuseExistingServer: false/.test(dopo));
    const senza = dopo.replace(/  \/\/ e2ereplay: nc-config[\s\S]*?\n  \},\n/, '');
    assert.strictEqual(senza, ORIGINALE, 'tolto il blocco si ottiene la configurazione originale');
  } finally {
    pulisci(dir);
  }
});

test('nc-config.cjs: senza cartella indicata usa <cartella del repository>/../nextcloud; e idempotente', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-repo-'));
  try {
    const attesa = path.join(path.dirname(fs.realpathSync(repo)), 'nextcloud').replace(/\\/g, '/');
    const uno = applica(ORIGINALE, [], repo);
    assert.strictEqual(uno.r.status, 0, uno.r.stderr);
    assert.ok(uno.dopo.includes(`\\" \\"${attesa}\\"`), uno.dopo);
    const di_nuovo = spawnSync(process.execPath, [config, uno.file], { encoding: 'utf8', cwd: repo });
    assert.strictEqual(di_nuovo.status, 0);
    assert.strictEqual(fs.readFileSync(uno.file, 'utf8'), uno.dopo, 'seconda esecuzione: nessun cambiamento');
    pulisci(uno.dir);
  } finally {
    pulisci(repo);
  }
});

test('nc-config.cjs: esce con errore se manca il file, la riga testDir o c e gia un webServer', () => {
  assert.strictEqual(spawnSync(process.execPath, [config, path.join(os.tmpdir(), 'non-esiste-nc.ts')], { encoding: 'utf8' }).status, 1);
  const senza = applica('export default { timeout: 1 };\n');
  const gia = applica(ORIGINALE.replace("  timeout: 600", "  webServer: { command: 'x' },\n  timeout: 600"));
  try {
    assert.strictEqual(senza.r.status, 1);
    assert.strictEqual(gia.r.status, 1);
  } finally {
    pulisci(senza.dir);
    pulisci(gia.dir);
  }
});

test('nc-avvio.cjs: ripristina data e config.php, avvia php -S localhost:8080 con 8 processi e scrive il log del server nella cartella dei log', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-avvio-'));
  try {
    const base = path.join(dir, 'nextcloud');
    fs.mkdirSync(path.join(base, 'nc', 'data', 'admin'), { recursive: true });
    fs.mkdirSync(path.join(base, 'nc', 'config'), { recursive: true });
    fs.mkdirSync(path.join(base, 'pristine', 'data', 'admin'), { recursive: true });
    fs.writeFileSync(path.join(base, 'nc', 'occ'), '');
    fs.writeFileSync(path.join(base, 'pristine', 'data', 'admin', 'foto.txt'), 'ORIGINALE');
    fs.writeFileSync(path.join(base, 'pristine', 'config.php'), 'CONFIG ORIGINALE');
    // il tentativo prima ha cancellato la foto, lasciato un file nuovo e cambiato la configurazione
    fs.writeFileSync(path.join(base, 'nc', 'data', 'admin', 'altro.txt'), 'RESTO');
    fs.writeFileSync(path.join(base, 'nc', 'config', 'config.php'), 'CONFIG MODIFICATA');
    // finti php e pkill: php scrive come e stato chiamato e con quali variabili, pkill non fa nulla (non ferma il php vero di chi esegue i test)
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'php'), '#!/bin/sh\necho "php $* workers=$PHP_CLI_SERVER_WORKERS cwd=$(pwd)"\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'pkill'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const rep = path.join(dir, 'campagna', 'app', 'x', 'tmp', 'report-abc.json');
    const r = spawnSync(process.execPath, [avvio, base], {
      encoding: 'utf8',
      env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, PLAYWRIGHT_JSON_OUTPUT_NAME: rep },
    });
    assert.strictEqual(r.status, 0, r.stderr + r.stdout);
    assert.strictEqual(fs.readFileSync(path.join(base, 'nc', 'data', 'admin', 'foto.txt'), 'utf8'), 'ORIGINALE');
    assert.ok(!fs.existsSync(path.join(base, 'nc', 'data', 'admin', 'altro.txt')), 'i file lasciati dai test sono tolti');
    assert.strictEqual(fs.readFileSync(path.join(base, 'nc', 'config', 'config.php'), 'utf8'), 'CONFIG ORIGINALE');
    const log = fs.readFileSync(path.join(dir, 'campagna', 'app', 'x', 'log', 'server-abc.txt'), 'utf8');
    assert.ok(/ripristinato/.test(log) && /php -S localhost:8080 workers=8 cwd=.*nextcloud\/nc/.test(log), log);
  } finally {
    pulisci(dir);
  }
});

test('nc-avvio.cjs: senza cartella o senza Nextcloud preparato esce con errore', () => {
  const senza = spawnSync(process.execPath, [avvio], { encoding: 'utf8', env: { ...process.env, NC_BASE: '' } });
  assert.strictEqual(senza.status, 1);
  const vuota = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-vuota-'));
  try {
    const r = spawnSync(process.execPath, [avvio, vuota], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.ok(/manca/.test(r.stderr), r.stderr);
  } finally {
    pulisci(vuota);
  }
});

test('nc-prepara.cjs: si ferma se la cartella corrente non e il repository di memories compilato', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-prep-'));
  try {
    const r = spawnSync(process.execPath, [prepara, path.join(dir, 'nextcloud')], { encoding: 'utf8', cwd: dir });
    assert.strictEqual(r.status, 1);
    assert.ok(/non sembra il repository di memories compilato/.test(r.stderr), r.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'nextcloud')), 'non crea nulla se il controllo fallisce');
  } finally {
    pulisci(dir);
  }
});
