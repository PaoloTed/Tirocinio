'use strict';
// Ricetta di baptistearno/typebot.io (10 dicembre): suite del viewer (apps/viewer), PostgreSQL con Prisma, builder e viewer avviati da
// Playwright. dati/tb-config.cjs prepara la configurazione dei test: legge le variabili di .env e sostituisce il blocco webServer.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const radice = path.join(__dirname, '..');
const ricetta = JSON.parse(fs.readFileSync(path.join(radice, 'dati', 'ricette.json'), 'utf8')).ricette['baptistearno/typebot.io'];
const script = path.join(radice, 'dati', 'tb-config.cjs');

// Configurazione del viewer al commit del dataset (a0ba8c5c), invariata.
const ORIGINALE = `import { defineConfig, devices } from '@playwright/test'

process.env.SKIP_ENV_CHECK = 'true'

export default defineConfig({
  timeout: process.env.CI ? 50 * 1000 : 40 * 1000,
  expect: {
    timeout: process.env.CI ? 10 * 1000 : 5 * 1000,
  },
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : 3,
  retries: process.env.CI ? 2 : 0,
  maxFailures: process.env.CI ? 10 : undefined,
  webServer: process.env.CI
    ? {
        command: 'pnpm run start',
        timeout: 60_000,
        reuseExistingServer: true,
        port: 3001,
      }
    : undefined,
  outputDir: './src/test/results',
  use: {
    trace: 'on-first-retry',
    baseURL: process.env.NEXT_PUBLIC_VIEWER_URL,
  },
})
`;

function prepara(testo, estensione = '.mjs') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-cfg-'));
  const file = path.join(dir, 'playwright.config' + estensione);
  fs.writeFileSync(file, testo);
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  return { dir, file, r, dopo: fs.readFileSync(file, 'utf8') };
}
const pulisci = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test('typebot: la ricetta ha i 7 comandi attesi (database ricreato a ogni versione, E2E attivo, due app compilate, configurazione preparata)', () => {
  assert.strictEqual(ricetta.config, 'apps/viewer/playwright.config.ts');
  assert.strictEqual(ricetta.prima.length, 7);
  assert.ok(/dropdb --if-exists --force typebot/.test(ricetta.prima[2]) && /createdb typebot/.test(ricetta.prima[2]), 'database ricreato');
  assert.ok(/NEXT_PUBLIC_E2E_TEST=true/.test(ricetta.prima[3]), 'variabile che fa usare agli script un utente simulato');
  assert.ok(/\\n/.test(ricetta.prima[3]) && /printf/.test(ricetta.prima[3]), 'la variabile va su una riga propria (con un a capo prima)');
  assert.ok(/db:generate/.test(ricetta.prima[4]) && /db:migrate/.test(ricetta.prima[4]));
  assert.ok(/--filter=viewer\.\.\./.test(ricetta.prima[5]) && /--filter=builder\.\.\./.test(ricetta.prima[5]) && /--concurrency=1/.test(ricetta.prima[5]));
  assert.ok(/node \/app\/dati\/tb-config\.cjs apps\/viewer\/playwright\.config\.ts/.test(ricetta.prima[6]));
  assert.ok(!ricetta.prima.some((c) => /setsid|nohup/.test(c)), 'nessun server avviato a mano dalla ricetta: lo fa Playwright');
  assert.ok(!/[^\x00-\x7F]/.test(fs.readFileSync(script, 'utf8')), 'script solo ASCII');
});

test('tb-config.cjs: sostituisce solo il blocco webServer (builder 3000, viewer 3001) e aggiunge la lettura di .env', () => {
  const { dir, r, dopo } = prepara(ORIGINALE);
  try {
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(dopo.startsWith('// e2ereplay: tb-config'));
    assert.ok(!/process\.env\.CI\s*\n?\s*\? \{/.test(dopo), 'blocco vecchio tolto');
    assert.ok(/webServer: \[/.test(dopo) && /next start -p 3000/.test(dopo) && /next start -p 3001/.test(dopo));
    assert.ok(/cwd: '\.\.\/builder'/.test(dopo) && /reuseExistingServer: false/.test(dopo));
    // il resto della configurazione e invariato: togliendo il blocco nuovo e il preambolo si ottiene l'originale tranne il webServer
    const senzaPreambolo = dopo.split('\n').slice(2).join('\n');
    const prima = ORIGINALE.replace(/  webServer: process\.env\.CI[\s\S]*?: undefined,\n/, '');
    const dopoSenza = senzaPreambolo.replace(/  webServer: \[[\s\S]*?\n  \],\n/, '');
    assert.strictEqual(dopoSenza, prima);
    // la sintassi resta valida
    const sint = spawnSync(process.execPath, ['--check', path.join(dir, 'playwright.config.mjs')], { encoding: 'utf8' });
    assert.strictEqual(sint.status, 0, sint.stderr);
  } finally {
    pulisci(dir);
  }
});

test('tb-config.cjs: e idempotente, inserisce il blocco se manca e funziona se il webServer e l ultima proprieta', () => {
  const uno = prepara(ORIGINALE);
  try {
    const di_nuovo = spawnSync(process.execPath, [script, uno.file], { encoding: 'utf8' });
    assert.strictEqual(di_nuovo.status, 0);
    assert.strictEqual(fs.readFileSync(uno.file, 'utf8'), uno.dopo, 'seconda esecuzione: nessun cambiamento');
  } finally {
    pulisci(uno.dir);
  }
  const senza = prepara("import { defineConfig } from '@playwright/test'\nexport default defineConfig({\n  timeout: 1,\n})\n");
  try {
    assert.strictEqual(senza.r.status, 0, senza.r.stderr);
    assert.ok(/defineConfig\(\{\n  webServer: \[/.test(senza.dopo), senza.dopo);
    assert.strictEqual(spawnSync(process.execPath, ['--check', senza.file], { encoding: 'utf8' }).status, 0);
  } finally {
    pulisci(senza.dir);
  }
  const ultima = prepara("import { defineConfig } from '@playwright/test'\nexport default defineConfig({\n  timeout: 1,\n  webServer: { command: 'x, y', port: 1 }\n})\n");
  try {
    assert.strictEqual(ultima.r.status, 0, ultima.r.stderr);
    assert.ok(!/command: 'x, y'/.test(ultima.dopo), 'blocco vecchio tolto anche con una virgola dentro una stringa');
    assert.strictEqual(spawnSync(process.execPath, ['--check', ultima.file], { encoding: 'utf8' }).status, 0);
  } finally {
    pulisci(ultima.dir);
  }
});

test('tb-config.cjs: il preambolo carica le variabili di .env senza sovrascrivere quelle gia impostate', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-env-'));
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'viewer'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.env'), '# commento\nDATABASE_URL=postgresql://x\nNEXT_PUBLIC_VIEWER_URL="http://localhost:3001"\nGIA_IMPOSTATA=dal_file\n');
    // configurazione minima in CommonJS: il preambolo usa __dirname e require, come quando la compila Playwright
    const file = path.join(dir, 'apps', 'viewer', 'playwright.config.js');
    fs.writeFileSync(file, 'const defineConfig = (c) => c\nmodule.exports = defineConfig({\n  timeout: 1,\n})\n');
    const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    const out = spawnSync(process.execPath, ['-e', `process.env.GIA_IMPOSTATA = 'gia'; const c = require(${JSON.stringify(file)}); console.log(JSON.stringify([process.env.DATABASE_URL, process.env.NEXT_PUBLIC_VIEWER_URL, process.env.GIA_IMPOSTATA, c.webServer.length]))`], { encoding: 'utf8' });
    assert.strictEqual(out.status, 0, out.stderr);
    assert.deepStrictEqual(JSON.parse(out.stdout), ['postgresql://x', 'http://localhost:3001', 'gia', 2]);
  } finally {
    pulisci(dir);
  }
});

test('tb-config.cjs: senza configurazione o senza defineConfig esce con errore', () => {
  const r1 = spawnSync(process.execPath, [script, path.join(os.tmpdir(), 'non-esiste-tb.ts')], { encoding: 'utf8' });
  assert.strictEqual(r1.status, 1);
  const { dir, r } = prepara('export default { timeout: 1 }\n');
  try {
    assert.strictEqual(r.status, 1);
  } finally {
    pulisci(dir);
  }
});
