'use strict';
// Prepara la configurazione Playwright del viewer di Typebot (apps/viewer/playwright.config.ts) per l'avvio dello strumento.
// La lancia la ricetta di baptistearno/typebot.io, per ogni versione, dopo la compilazione. Fa due cose, senza pacchetti esterni:
//  1. all'inizio del file aggiunge un blocco che legge le variabili di .env (della cartella dell'app e della radice del repository):
//     negli script di Typebot le legge il programma dotenv-cli (dotenv -e ./.env -e ../../.env -- playwright test), mentre lo strumento
//     lancia Playwright direttamente, e senza DATABASE_URL e NEXT_PUBLIC_VIEWER_URL i test non trovano ne il database ne l'applicazione;
//  2. sostituisce il blocco webServer (nel repository e attivo solo con CI e avvia il viewer sulla porta sbagliata: il comando
//     "next start" senza -p usa la 3000) con due server: il builder sulla 3000 e il viewer sulla 3001. Servono entrambi: molti test
//     del viewer aprono pagine del builder (risultati, registro dell'esecuzione). Se il blocco manca lo inserisce all'inizio dell'oggetto.
// Playwright lancia i server a ogni esecuzione dei test e li ferma alla fine. Il database lo azzera il progetto "setup db" dei test
// (teardownDatabase e setupDatabase), che parte a ogni esecuzione: non serve altro tra un tentativo e l'altro.
// Idempotente: se il file ha gia il marcatore non fa nulla. Esce con 1 se non riesce (la ricetta si ferma e il motivo resta scritto).
// Uso: node tb-config.cjs <percorso della configurazione> [cartella-del-builder-relativa-alla-configurazione]
const fs = require('node:fs');

const MARCATORE = '// e2ereplay: tb-config';

const file = process.argv[2];
const dirBuilder = process.argv[3] || '../builder';
if (!file || !fs.existsSync(file)) {
  console.error(`[e2ereplay] tb-config: configurazione non trovata (${file || 'nessun percorso'})`);
  process.exit(1);
}
let testo = fs.readFileSync(file, 'utf8');
if (testo.includes(MARCATORE)) {
  console.log(`[e2ereplay] tb-config: ${file} gia preparata`);
  process.exit(0);
}

// Fine del valore di una proprieta: la prima virgola a profondita zero (fuori da parentesi, graffe, quadre e stringhe).
function fineValore(s, da) {
  let prof = 0;
  let q = null;
  for (let i = da; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '(' || c === '{' || c === '[') prof++;
    else if (c === ')' || c === '}' || c === ']') {
      if (prof === 0) return i; // fine dell'oggetto: la proprieta era l'ultima, senza virgola
      prof--;
    } else if (c === ',' && prof === 0) return i + 1;
  }
  return -1;
}

const server = [
  '  webServer: [',
  '    {',
  "      command: 'pnpm exec dotenv -e ./.env -e ../../.env -- next start -p 3000',",
  `      cwd: '${dirBuilder}',`,
  '      port: 3000,',
  '      timeout: 180_000,',
  '      reuseExistingServer: false,',
  '    },',
  '    {',
  "      command: 'pnpm exec dotenv -e ./.env -e ../../.env -- next start -p 3001',",
  '      port: 3001,',
  '      timeout: 180_000,',
  '      reuseExistingServer: false,',
  '    },',
  '  ],',
].join('\n');

const iniziale = /(^|\n)([ \t]*)webServer\s*:/.exec(testo);
if (iniziale) {
  const inizio = iniziale.index + iniziale[1].length; // inizio della riga (con il rientro) della proprieta
  const fine = fineValore(testo, iniziale.index + iniziale[0].length); // dopo la virgola, o sulla graffa se era l'ultima proprieta
  if (fine < 0) {
    console.error('[e2ereplay] tb-config: fine del blocco webServer non trovata');
    process.exit(1);
  }
  // il blocco nuovo finisce sempre con una virgola: va bene anche davanti alla graffa di chiusura
  testo = testo.slice(0, inizio) + server + testo.slice(fine);
} else {
  const d = /defineConfig\(\s*\{/.exec(testo);
  if (!d) {
    console.error('[e2ereplay] tb-config: defineConfig({ non trovato');
    process.exit(1);
  }
  const punto = d.index + d[0].length;
  testo = testo.slice(0, punto) + '\n' + server + testo.slice(punto);
}

const env = [
  MARCATORE + ' (variabili di .env: negli script di Typebot le legge dotenv-cli)',
  "(() => { try { const fs = require('fs'), path = require('path'); for (const f of [path.resolve(__dirname, '.env'), path.resolve(__dirname, '../../.env')]) { if (!fs.existsSync(f)) continue; for (const r of fs.readFileSync(f, 'utf8').split(/\\r?\\n/)) { const m = r.match(/^\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.*?)\\s*$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['\"])(.*)\\1$/, '$2'); } } } catch (e) {} })()",
  '',
].join('\n');
fs.writeFileSync(file, env + testo);
console.log(`[e2ereplay] tb-config: ${file} preparata (variabili di .env, webServer builder 3000 e viewer 3001)`);
