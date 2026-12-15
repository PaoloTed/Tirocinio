'use strict';
// Peso di ogni applicazione nel riepilogo delle finestre e file fallimenti.csv.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('../src/finestre.cjs');

// n test, ognuno con lo stato indicato in tutte e tre le versioni
const app = (progetto, stati) => ({
  esito: { progetto, classe: 'facile', baseline: { sha: `${progetto}-0`, conteggi: {} }, storico: { versioni: [] }, ricetta: null },
  versioni: [2, 1, 0].map((ordine) => ({
    sha: `${progetto}-${ordine}`, ordine, blobTest: { 'a.spec.ts': 'blob1' },
    test: stati.map((stato, i) => ({ id: `t${i}`, file: 'a.spec.ts', titolo: `t${i}`, progetto: 'chromium', stato, messaggio: stato === 'fallito' ? 'Error: expect(received).toBe(expected)\nexpected 1, received 2' : '' })),
  })),
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'replay-peso-'));
const passati = (n) => Array(n).fill('passato');

test('peso: quota di ogni applicazione, senza le due con piu finestre, quota per applicazione', () => {
  const analisi = [
    F.analizzaApp(app('x/grande1', passati(10))),
    F.analizzaApp(app('x/grande2', passati(6))),
    F.analizzaApp(app('x/mista', ['passato', 'fallito', 'saltato'])),
    F.analizzaApp(app('x/piccola1', passati(2))),
    F.analizzaApp(app('x/piccola2', passati(1))),
  ];
  const dir = tmp();
  F.scriviRisultati(dir, analisi);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /## Peso di ogni applicazione/);
  assert.match(md, /\| x\/grande1 \| 10 \| 45% \| 10 \(100%\) \| 0 \(0%\) \|/);
  assert.match(md, /\| x\/mista \| 3 \| 14% \| 1 \(33%\) \| 1 \(33%\) \|/);
  assert.match(md, /Con tutte le 5 applicazioni: 22 finestre, sempre passanti 20 \(91%\), non valutabili 1 \(5%\)\./);
  assert.match(md, /Le due applicazioni con piu finestre \(x\/grande1, x\/grande2\) pesano 73% delle finestre\. \*\*Senza di esse\*\*: 6 finestre, sempre passanti 4 \(67%\), passa→fallisce 0, gia falliti 1, non valutabili 1 \(17%\)\./);
  assert.match(md, /4 su 5 hanno tutte le finestre sempre passanti; quota mediana 100%, media 87%, minima 33% \(x\/mista\)/);
});

test('peso: con meno di quattro applicazioni non si calcola il "senza le due piu grandi"', () => {
  const dir = tmp();
  F.scriviRisultati(dir, [F.analizzaApp(app('x/a', passati(3))), F.analizzaApp(app('x/b', passati(2)))]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /## Peso di ogni applicazione/);
  assert.doesNotMatch(md, /Senza di esse/);
});

test('peso: le applicazioni senza test passati restano fuori dal peso e dalle quote', () => {
  const dir = tmp();
  F.scriviRisultati(dir, [F.analizzaApp(app('x/ok', passati(2))), F.analizzaApp(app('x/nessuno', ['fallito', 'fallito', 'fallito', 'fallito']))]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  const sezione = md.slice(md.indexOf('## Peso di ogni applicazione'));
  assert.match(sezione, /Con tutte le 1 applicazioni: 2 finestre/);
  assert.doesNotMatch(sezione.slice(0, sezione.indexOf('## ', 5) > 0 ? sezione.indexOf('## ', 5) : undefined), /x\/nessuno/);
});

test('fallimenti.csv: un fallimento per riga con messaggio e due colonne vuote; solo falliti dall inizio e transizioni delle applicazioni nei conteggi', () => {
  const rotta = app('x/rotta', ['passato']);
  rotta.versioni = [{ ordine: 2, stato: 'passato' }, { ordine: 1, stato: 'passato' }, { ordine: 0, stato: 'fallito' }].map(({ ordine, stato }) => ({
    sha: `x/rotta-${ordine}`, ordine, blobTest: { 'a.spec.ts': 'blob1' },
    test: [{ id: 't0', file: 'a.spec.ts', titolo: 'con "virgolette", e virgole', progetto: 'chromium', stato, messaggio: stato === 'fallito' ? 'Error: Timeout 30000ms exceeded.' : '' }],
  }));
  const analisi = [
    F.analizzaApp(app('x/ok', ['passato', 'fallito'])),
    F.analizzaApp(rotta),
    F.analizzaApp(app('x/nessuno', ['fallito', 'fallito'])),
  ];
  const dir = tmp();
  F.scriviRisultati(dir, analisi);
  const righe = fs.readFileSync(path.join(dir, 'fallimenti.csv'), 'utf8').trim().split('\n');
  assert.equal(righe[0], 'progetto,test,file,titolo,finestra,classe,gruppo,sintomoAutomatico,ripetizione,messaggio,giudizioManuale,nota');
  assert.equal(righe.length, 3, 'intestazione, un fallito dall inizio (x/ok) e una transizione (x/rotta); x/nessuno e a parte');
  assert.ok(righe[1].startsWith('x/ok,t1,') && righe[1].includes('fallito_dall_inizio,senza_ripetizione,'));
  assert.ok(righe[1].includes('expect(received).toBe(expected) expected 1, received 2'), 'il messaggio e su una riga');
  assert.ok(righe[2].startsWith('x/rotta,t0,a.spec.ts,"con ""virgolette"", e virgole",'));
  assert.ok(righe[2].includes('passa_poi_fallisce,transizioni,') && righe[2].includes('Timeout 30000ms exceeded.'));
  assert.ok(righe[1].endsWith(',,') && righe[2].endsWith(',,'), 'giudizioManuale e nota vuoti');
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /`fallimenti\.csv` elenca i 2 fallimenti/);
});
