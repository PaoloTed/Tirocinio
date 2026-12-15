'use strict';
// Avvio del server Nextcloud per i test di pulsejet/memories, usato come webServer di Playwright (lo inserisce dati/nc-config.cjs).
// Playwright lo lancia a OGNI esecuzione dei test (la suite di una versione e ognuno dei tentativi di ripetizione) e lo ferma alla fine.
// Prima di avviare il server riporta Nextcloud allo stato preparato da dati/nc-prepara.cjs (cartella data con il database SQLite e le foto
// gia indicizzate, e config.php): i test della timeline cancellano immagini, e senza il ripristino un secondo giro parte da dati diversi.
// Il server e quello incorporato di PHP con 8 processi (come nella CI del progetto: PHP_CLI_SERVER_WORKERS=8), sulla porta 8080 che
// i test usano nei loro indirizzi. L'output del server va nel file server-<etichetta>.txt della cartella dei log della campagna.
// Non usa pacchetti esterni. Uso: node nc-avvio.cjs <cartella di Nextcloud, la stessa di nc-prepara.cjs>   (o variabile NC_BASE)
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const base = process.argv[2] || process.env.NC_BASE;
if (!base) {
  console.error('[e2ereplay] nc-avvio: manca la cartella di Nextcloud (primo argomento o NC_BASE)');
  process.exit(1);
}
const nc = path.join(base, 'nc');
const pristine = path.join(base, 'pristine');

for (const p of [path.join(nc, 'occ'), path.join(pristine, 'data'), path.join(pristine, 'config.php')]) {
  if (!fs.existsSync(p)) {
    console.error(`[e2ereplay] nc-avvio: manca ${p} (la ricetta non ha preparato Nextcloud)`);
    process.exit(1);
  }
}

// Un server rimasto acceso da un tentativo interrotto terrebbe occupata la porta (e i suoi dati): si ferma prima.
spawnSync('pkill', ['-f', '[p]hp -S localhost:8080'], { stdio: 'ignore' });

// cp -a conserva permessi e date (Nextcloud controlla il file .ocdata nella cartella dei dati).
fs.rmSync(path.join(nc, 'data'), { recursive: true, force: true });
const cp = spawnSync('cp', ['-a', path.join(pristine, 'data'), path.join(nc, 'data')], { stdio: 'inherit' });
if (cp.status !== 0) {
  console.error('[e2ereplay] nc-avvio: ripristino della cartella data non riuscito');
  process.exit(1);
}
fs.copyFileSync(path.join(pristine, 'config.php'), path.join(nc, 'config', 'config.php'));
const riga = '[e2ereplay] Nextcloud ripristinato da ' + pristine + '; avvio di php -S localhost:8080\n';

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

const figlio = spawn('php', ['-S', 'localhost:8080'], {
  cwd: nc,
  stdio: fd !== null ? ['ignore', fd, fd] : ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, PHP_CLI_SERVER_WORKERS: '8' },
});
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => figlio.kill(s));
figlio.on('exit', (codice, segnale) => process.exit(codice === null ? (segnale ? 1 : 0) : codice));
figlio.on('error', (e) => {
  console.error(`[e2ereplay] nc-avvio: ${e.message}`);
  process.exit(1);
});
