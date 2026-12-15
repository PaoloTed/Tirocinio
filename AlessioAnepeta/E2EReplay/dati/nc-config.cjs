'use strict';
// Prepara la configurazione Playwright di pulsejet/memories (playwright.config.ts) per l'avvio dello strumento.
// La lancia la ricetta di pulsejet/memories, per ogni versione, dopo dati/nc-prepara.cjs. Nel repository la configurazione non ha un
// webServer (la CI avvia Nextcloud con "php -S localhost:8080 &" prima dei test): qui se ne inserisce uno che lancia dati/nc-avvio.cjs, cosi
// Playwright avvia il server a ogni esecuzione dei test (suite di ogni versione e ogni tentativo di ripetizione), lo ferma alla fine e,
// prima di avviarlo, ripristina i dati di Nextcloud. Il blocco va subito dopo la riga testDir. Non usa pacchetti esterni.
// Idempotente: se il file ha gia il marcatore non fa nulla. Esce con 1 se non riesce (la ricetta si ferma e il motivo resta scritto).
// La cartella di Nextcloud e quella di dati/nc-prepara.cjs: <cartella del repository>/../nextcloud (la cartella corrente e il repository).
// Uso: node nc-config.cjs <percorso della configurazione> [cartella di Nextcloud] [percorso di nc-avvio.cjs]
const fs = require('node:fs');
const path = require('node:path');

const MARCATORE = '// e2ereplay: nc-config';

const file = process.argv[2];
const base = process.argv[3] || path.join(path.dirname(process.cwd()), 'nextcloud');
const avvio = process.argv[4] || path.join(__dirname, 'nc-avvio.cjs');
if (!file || !fs.existsSync(file)) {
  console.error(`[e2ereplay] nc-config: configurazione non trovata (${file || 'nessun percorso'})`);
  process.exit(1);
}
let testo = fs.readFileSync(file, 'utf8');
if (testo.includes(MARCATORE)) {
  console.log(`[e2ereplay] nc-config: ${file} gia preparata`);
  process.exit(0);
}
if (/^\s*webServer\s*:/m.test(testo)) {
  console.error(`[e2ereplay] nc-config: ${file} ha gia un webServer: la ricetta non lo conosce`);
  process.exit(1);
}
const m = /^([ \t]*)testDir[ \t]*:[^\n]*\n/m.exec(testo);
if (!m) {
  console.error(`[e2ereplay] nc-config: riga testDir non trovata in ${file}`);
  process.exit(1);
}
const r = m[1];
const blocco = [
  `${r}${MARCATORE} (webServer: Nextcloud, ripristinato a ogni esecuzione dei test)`,
  `${r}webServer: {`,
  `${r}  command: ${JSON.stringify(`node "${avvio.replace(/\\/g, '/')}" "${base.replace(/\\/g, '/')}"`)},`,
  `${r}  url: 'http://localhost:8080/index.php/login',`,
  `${r}  timeout: 120_000,`,
  `${r}  reuseExistingServer: false,`,
  `${r}},`,
  '',
].join('\n');
const fine = m.index + m[0].length;
testo = testo.slice(0, fine) + blocco + testo.slice(fine);
fs.writeFileSync(file, testo);
console.log(`[e2ereplay] nc-config: webServer inserito in ${file}`);
