'use strict';
// Ricetta di exogee-technology/graphweaver (14 dicembre): il comando 5 (pnpm import-database-sqlite) puo non terminare dopo "Build complete!"
// (10 dicembre: una versione su 24 esecuzioni; 14 dicembre: la baseline di un nuovo lancio). Il comando ora si chiude da solo se il risultato
// della build c'e (app/.graphweaver/admin-ui/index.html) e il processo resta vivo per piu di 60 secondi, e riesce solo se il risultato esiste.
// Qui "pnpm" e finto (uno script nel PATH) e il comando e eseguito con la stessa esegui() del motore, quindi con la stessa shell e lo stesso log.
// Il test del blocco dura circa 65 secondi: e il tempo reale del controllo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const radice = path.join(__dirname, '..');
const { esegui } = require(path.join(radice, 'src', 'processi.cjs'));
const ricetta = JSON.parse(fs.readFileSync(path.join(radice, 'dati', 'ricette.json'), 'utf8')).ricette['exogee-technology/graphweaver'];
const comando = ricetta.prima[4];
const saltare = process.platform === 'win32';

const RISULTATO = 'mkdir -p app/.graphweaver/admin-ui app/.graphweaver/backend; echo x > app/.graphweaver/admin-ui/index.html; echo x > app/.graphweaver/backend/index.js';

// Esegue il comando della ricetta con un finto pnpm (corpo dello script) in una cartella temporanea; restituisce esito e log.
async function prova(corpoPnpm, timeoutMs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-imp-'));
  try {
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.mkdirSync(path.join(dir, 'lavoro', 'packages', 'end-to-end'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'bin', 'pnpm'), `#!/bin/sh\n${corpoPnpm}\n`, { mode: 0o755 });
    const log = path.join(dir, 'log.txt');
    const r = await esegui(comando, { cwd: path.join(dir, 'lavoro'), env: { PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` }, timeoutMs, log });
    return { r, testo: fs.readFileSync(log, 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('graphweaver: il comando 5 e solo ASCII e conserva pnpm import-database-sqlite', () => {
  assert.ok(!/[^\x00-\x7F]/.test(comando));
  assert.ok(/^cd packages\/end-to-end && \{ pnpm import-database-sqlite & P=\$!;/.test(comando));
  assert.strictEqual(ricetta.prima.length, 6);
  // I pkill con le parentesi quadre non trovano la shell che contiene il comando stesso (la ucciderebbero).
  assert.ok(/pkill -f '\[e\]sbuild'/.test(comando) && /pkill -f '\[i\]mport-sqlite\.ts'/.test(comando));
});

test('graphweaver: comando 5, build normale: esce subito con codice 0', { skip: saltare }, async () => {
  const { r, testo } = await prova(`sleep 2; ${RISULTATO}; echo "Build complete!"`, 60000);
  assert.strictEqual(r.codice, 0);
  assert.ok(!r.scaduto);
  assert.ok(r.durataMs < 15000, `durata ${r.durataMs} ms`);
  // La prima riga del log e il comando stesso ('$ ...'), che contiene la frase: si cerca solo la riga scritta dal controllo.
  assert.ok(!/^\[e2ereplay\] import-database-sqlite non termina/m.test(testo));
});

test('graphweaver: comando 5, pnpm fallisce senza risultato: il comando fallisce (nessun falso successo)', { skip: saltare }, async () => {
  const { r, testo } = await prova('echo "ERR_PNPM_FETCH_404"; exit 1', 60000);
  assert.notStrictEqual(r.codice, 0);
  assert.ok(!r.scaduto);
  assert.ok(/ERR_PNPM_FETCH_404/.test(testo));
});

test('graphweaver: comando 5, pnpm esce con codice 0 ma il risultato non c\'e: il comando fallisce lo stesso', { skip: saltare }, async () => {
  const { r } = await prova('echo "Build complete!"; exit 0', 60000);
  assert.notStrictEqual(r.codice, 0);
});

test('graphweaver: comando 5, blocco prima della build: resta un timeout (il controllo non lo nasconde)', { skip: saltare }, async () => {
  const { r } = await prova('echo partito; exec sleep 3000', 12000);
  assert.ok(r.scaduto, 'il motore chiude per timeout');
});

test('graphweaver: comando 5, processo vivo dopo "Build complete!": chiuso dopo circa 60 secondi, con codice 0 e una riga nel log', { skip: saltare }, async () => {
  const { r, testo } = await prova(`${RISULTATO}; echo "Build complete!"; exec sleep 3000`, 150000);
  assert.strictEqual(r.codice, 0);
  assert.ok(!r.scaduto);
  assert.ok(r.durataMs >= 55000 && r.durataMs < 100000, `durata ${r.durataMs} ms`);
  assert.ok(/^\[e2ereplay\] import-database-sqlite non termina dopo la build: chiuso dopo 60 secondi/m.test(testo));
});
