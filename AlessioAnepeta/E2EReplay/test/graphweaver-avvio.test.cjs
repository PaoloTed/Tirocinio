'use strict';
// Ricetta di exogee-technology/graphweaver (10 dicembre): il server lo avvia Playwright (webServer) a ogni esecuzione dei test e
// dati/gw-avvio.cjs ripristina prima il database SQLite originale, cosi i tentativi di ripetizione non ereditano i dati del tentativo prima.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const radice = path.join(__dirname, '..');
const ricetta = JSON.parse(fs.readFileSync(path.join(radice, 'dati', 'ricette.json'), 'utf8')).ricette['exogee-technology/graphweaver'];
const avvio = path.join(radice, 'dati', 'gw-avvio.cjs');

test('graphweaver: il server non e avviato dalla ricetta ma da un webServer di Playwright con dati/gw-avvio.cjs', () => {
  assert.strictEqual(ricetta.prima.length, 6);
  assert.ok(!ricetta.prima.some((c) => /setsid|nohup|curl/.test(c)), 'nessun server avviato a mano dalla ricetta');
  const ultimo = ricetta.prima[ricetta.prima.length - 1];
  assert.ok(/webServer: \{/.test(ultimo) && /node \/app\/dati\/gw-avvio\.cjs/.test(ultimo), 'blocco webServer con gw-avvio.cjs');
  assert.ok(/url: "http:\/\/localhost:9001"/.test(ultimo), 'porta 9001');
  assert.ok(/reuseExistingServer: false/.test(ultimo), 'un server rimasto acceso non si riusa');
  assert.ok(/grep -q 'webServer: \{'/.test(ultimo), 'il comando fallisce se il blocco non e stato inserito');
  assert.ok(fs.existsSync(avvio), 'dati/gw-avvio.cjs');
  assert.ok(!/[^\x00-\x7F]/.test(fs.readFileSync(avvio, 'utf8')), 'script solo ASCII');
});

test('graphweaver: il sed della ricetta inserisce il webServer accanto al globalTimeout gia azzerato', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-sed-'));
  try {
    fs.mkdirSync(path.join(dir, 'packages', 'end-to-end'), { recursive: true });
    const cfg = path.join(dir, 'packages', 'end-to-end', 'playwright.config.ts');
    fs.writeFileSync(cfg, "export default defineConfig({\n\ttimeout: 20 * 1000,\n\t/* Just in case all goes wrong */\n\tglobalTimeout: 3 * 60 * 1000,\n});\n");
    for (const i of [2, 5]) {
      const r = spawnSync('sh', ['-c', ricetta.prima[i]], { cwd: dir, encoding: 'utf8' });
      assert.strictEqual(r.status, 0, `comando ${i + 1}: ${r.stderr}`);
    }
    const t = fs.readFileSync(cfg, 'utf8');
    assert.ok(/globalTimeout: 0, webServer: \{ command: "node \/app\/dati\/gw-avvio\.cjs", url: "http:\/\/localhost:9001", reuseExistingServer: false, timeout: 180000 \},/.test(t), t);
    // senza la riga del globalTimeout il blocco non viene inserito e il comando fallisce (la storia si ferma li, con il motivo scritto)
    fs.writeFileSync(cfg, 'export default defineConfig({});\n');
    const r2 = spawnSync('sh', ['-c', ricetta.prima[5]], { cwd: dir, encoding: 'utf8' });
    assert.notStrictEqual(r2.status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gw-avvio.cjs: prima di ogni avvio ripristina il database originale e scrive il log del server nella cartella dei log della campagna', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-avvio-'));
  try {
    const e2e = path.join(dir, 'packages', 'end-to-end');
    fs.mkdirSync(path.join(e2e, 'databases'), { recursive: true });
    fs.mkdirSync(path.join(e2e, 'app', 'databases'), { recursive: true });
    fs.writeFileSync(path.join(e2e, 'databases', 'database.sqlite'), 'ORIGINALE');
    // il tentativo prima ha lasciato dati nel database e un file di journal
    fs.writeFileSync(path.join(e2e, 'app', 'databases', 'database.sqlite'), 'MODIFICATO DAI TEST');
    fs.writeFileSync(path.join(e2e, 'app', 'databases', 'database.sqlite-journal'), 'x');
    // finto pnpm: scrive su standard output ed esce
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pnpm'), '#!/bin/sh\necho "server finto: $@"\n', { mode: 0o755 });
    // finto pkill: quello vero fermerebbe qualunque server di Graphweaver acceso sulla macchina (anche quello di una campagna in corso)
    fs.writeFileSync(path.join(bin, 'pkill'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const rep = path.join(dir, 'campagna', 'app', 'x__y', 'tmp', 'report-abcd1234-r2.json');
    const r = spawnSync(process.execPath, [avvio], { cwd: e2e, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PLAYWRIGHT_JSON_OUTPUT_NAME: rep } });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(fs.readFileSync(path.join(e2e, 'app', 'databases', 'database.sqlite'), 'utf8'), 'ORIGINALE');
    assert.ok(!fs.existsSync(path.join(e2e, 'app', 'databases', 'database.sqlite-journal')), 'journal rimosso');
    const log = fs.readFileSync(path.join(dir, 'campagna', 'app', 'x__y', 'log', 'server-abcd1234-r2.txt'), 'utf8');
    assert.ok(/database ripristinato da databases\/database\.sqlite \(9 byte, sha1 [0-9a-f]{8}\)/.test(log), log);
    assert.ok(/server finto: start/.test(log), log);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gw-avvio.cjs: senza il database originale o senza la cartella app esce con errore e non avvia nulla', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-avvio-'));
  try {
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pkill'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const r = spawnSync(process.execPath, [avvio], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    assert.notStrictEqual(r.status, 0);
    assert.ok(/gw-avvio: manca /.test(r.stderr), r.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
