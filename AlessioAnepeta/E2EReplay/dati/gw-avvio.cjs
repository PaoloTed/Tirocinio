'use strict';
// Avvio del server di Graphweaver per i test, usato come webServer di Playwright (lo inserisce la ricetta di exogee-technology/graphweaver).
// Playwright lo lancia a OGNI esecuzione dei test (la suite di una versione e ognuno dei tentativi di ripetizione) e lo ferma alla fine.
// Prima di avviare il server riporta il database SQLite allo stato originale del repository (packages/end-to-end/databases/database.sqlite,
// lo stesso file da cui lo crea "pnpm import-database-sqlite"), cosi ogni esecuzione parte da dati puliti: senza, i test che creano o
// modificano record lasciano dati che fanno fallire i giri successivi sullo stesso database (strict mode violation, timeout).
// Si lancia dalla cartella packages/end-to-end (e quella della configurazione dei test, la cartella di lavoro predefinita del webServer).
// L'output del server va nel file server-<etichetta>.txt della cartella dei log della campagna (la stessa dove il motore scrive suite-<etichetta>.txt):
// il reporter JSON di Playwright scarta l'output di un webServer, e senza questo log un test che non trova l'interfaccia resta senza spiegazione.
// Non usa pacchetti esterni. Uso: node gw-avvio.cjs
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const radice = process.cwd();
const originale = path.join(radice, 'databases', 'database.sqlite');
const app = path.join(radice, 'app');
const copia = path.join(app, 'databases', 'database.sqlite');

if (!fs.existsSync(originale) || !fs.existsSync(app)) {
  console.error(`[e2ereplay] gw-avvio: manca ${fs.existsSync(originale) ? app : originale} (cartella di lavoro: ${radice})`);
  process.exit(1);
}

// Un server rimasto acceso da un tentativo interrotto terrebbe occupata la porta (e i suoi dati): si ferma prima.
spawnSync('pkill', ['-f', '[g]w-bin.js start'], { stdio: 'ignore' });

for (const suffisso of ['-wal', '-shm', '-journal']) fs.rmSync(copia + suffisso, { force: true });
fs.copyFileSync(originale, copia);
const impronta = crypto.createHash('sha1').update(fs.readFileSync(copia)).digest('hex').slice(0, 8);
const riga = `[e2ereplay] database ripristinato da databases/database.sqlite (${fs.statSync(copia).size} byte, sha1 ${impronta}); avvio del server\n`;

// Il motore passa il percorso del report (<campagna>/app/<app>/tmp/report-<etichetta>.json): il log va in <campagna>/app/<app>/log/.
let fd = null;
const rep = process.env.PLAYWRIGHT_JSON_OUTPUT_NAME;
if (rep) {
  try {
    const etichetta = path.basename(rep).replace(/^report-/, '').replace(/\.json$/, '');
    const dirLog = path.join(path.dirname(path.dirname(rep)), 'log');
    fs.mkdirSync(dirLog, { recursive: true });
    fd = fs.openSync(path.join(dirLog, `server-${etichetta}.txt`), 'a');
  } catch {
    fd = null;
  }
}
if (fd !== null) fs.writeSync(fd, riga);
else process.stdout.write(riga);

const figlio = spawn('pnpm', ['start'], { cwd: app, stdio: fd !== null ? ['ignore', fd, fd] : ['ignore', 'inherit', 'inherit'], env: process.env });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => figlio.kill(s));
figlio.on('exit', (codice, segnale) => process.exit(codice === null ? (segnale ? 1 : 0) : codice));
figlio.on('error', (e) => {
  console.error(`[e2ereplay] gw-avvio: ${e.message}`);
  process.exit(1);
});
