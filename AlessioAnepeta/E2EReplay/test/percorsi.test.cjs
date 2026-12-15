'use strict';
// Nomi condivisi (src/percorsi.cjs) e pagine HTML dei riepiloghi (src/html.cjs).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const P = require('../src/percorsi.cjs');
const H = require('../src/html.cjs');

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `replay-${n}-`));

test('percorsi: prefissi delle campagne (replay-* nuovo, facile-* del vecchio strumento)', () => {
  assert.strictEqual(P.PREFISSO_CAMPAGNA, 'replay-');
  assert.ok(P.eNomeCampagna('replay-20261114-100000') && P.eNomeCampagna('facile-20261113-090000'));
  assert.ok(!P.eNomeCampagna('scelta-20261114-100000') && !P.eNomeCampagna('confronto-replay-A-replay-B') && !P.eNomeCampagna('finestre'));
});

test('percorsi: cartelleCampagna elenca in ordine di nome le cartelle con la sottocartella app, vecchie comprese', () => {
  const r = tmp('camp');
  for (const n of ['replay-20261114-100000', 'facile-20261113-090000', 'replay-20261112-080000']) fs.mkdirSync(path.join(r, n, 'app'), { recursive: true });
  fs.mkdirSync(path.join(r, 'replay-20261115-000000'), { recursive: true }); // senza app: non e una campagna
  fs.mkdirSync(path.join(r, 'altro', 'app'), { recursive: true });
  assert.deepStrictEqual(P.cartelleCampagna(r), ['facile-20261113-090000', 'replay-20261112-080000', 'replay-20261114-100000']);
  assert.deepStrictEqual(P.cartelleCampagna(path.join(r, 'assente')), []);
});

test('percorsi: cartellaLavoro usa "lavoro"; se esiste solo la vecchia "lavoro-facile" (volume della versione precedente) usa quella', () => {
  const b = tmp('lav');
  assert.strictEqual(P.cartellaLavoro(b), path.join(b, 'lavoro'), 'volume nuovo: lavoro');
  fs.mkdirSync(path.join(b, 'lavoro-facile'));
  assert.strictEqual(P.cartellaLavoro(b), path.join(b, 'lavoro-facile'), 'solo la vecchia: si riusa');
  fs.mkdirSync(path.join(b, 'lavoro'));
  assert.strictEqual(P.cartellaLavoro(b), path.join(b, 'lavoro'), 'esistono entrambe: vince la nuova');
});

test('percorsi: versioneRiconosciuta accetta le versioni che salvano l identificativo Git dei file di test e quelle di E2EReplay, scarta le anteriori e i valori vuoti', () => {
  for (const v of ['56.8 (2026-11-09)', '56.40 (2026-11-14)', '1.0.0 (2026-11-14)', '1.2.0', '2.0.1 (2027-01-10)']) assert.ok(P.versioneRiconosciuta(v), v);
  for (const v of ['56.7', '56.5 (2026-11-09)', '', undefined, null, 'x']) assert.ok(!P.versioneRiconosciuta(v), String(v));
  assert.ok(P.versioneRiconosciuta('56.20', 20) && !P.versioneRiconosciuta('56.19', 20), 'minimo configurabile');
});

test('html: titoli, elenchi, grassetto e codice; il testo si protegge dai caratteri speciali', () => {
  const h = H.mdToHtml('# Titolo <b>\n\nUn **grassetto** e `codice <x>` & fine.\n\n- uno\n- due\n\n1. primo\n2. secondo\n\n```\nriga <1>\n```');
  assert.match(h, /<h1>Titolo &lt;b&gt;<\/h1>/);
  assert.match(h, /<strong>grassetto<\/strong>/);
  assert.match(h, /<code>codice &lt;x&gt;<\/code> &amp; fine/);
  assert.match(h, /<ul><li>uno<\/li><li>due<\/li><\/ul>/);
  assert.match(h, /<ol><li>primo<\/li><li>secondo<\/li><\/ol>/);
  assert.match(h, /<pre>riga &lt;1&gt;<\/pre>/);
  assert.ok(!/<b>|<x>/.test(h), 'nessun tag arrivato dal testo');
});

test('html: tabelle con allineamento, barra verticale protetta e classi colorate', () => {
  const md = '| Applicazione | Test | Classe |\n| --- | ---: | :---: |\n| o/x | 12 | sempre_passante |\n| o/y | 3 | passa_poi_fallisce |\n| o/z | 1 | fallito_dall_inizio |\n| o/w | 0 | non_valutabile |\n| a\\|b | 7 | altro |\n';
  const h = H.mdToHtml(md);
  assert.strictEqual((h.match(/<table>/g) || []).length, 1);
  assert.match(h, /<th class="right">Test<\/th>/);
  assert.match(h, /<td class="right">12<\/td>/);
  assert.match(h, /<span class="e e-ok">sempre_passante<\/span>/);
  assert.match(h, /<span class="e e-ko">passa_poi_fallisce<\/span>/);
  assert.match(h, /<span class="e e-ko2">fallito_dall_inizio<\/span>/);
  assert.match(h, /<span class="e e-nd">non_valutabile<\/span>/);
  assert.match(h, /<td class="left">a\|b<\/td>/, 'la barra verticale protetta resta nella cella');
  assert.ok(!/e-ok">altro/.test(h));
});

test('html: pagina completa con titolo dal primo titolo, tema chiaro/scuro e nessuna risorsa esterna; scriviHtml scrive accanto al .md', () => {
  const d = tmp('html');
  const md = path.join(d, 'riepilogo-finestre.md');
  fs.writeFileSync(md, '# Riepilogo campagna\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n');
  const out = H.scriviHtml(md);
  assert.strictEqual(out, path.join(d, 'riepilogo-finestre.html'));
  const h = fs.readFileSync(out, 'utf8');
  assert.match(h, /^<!doctype html>/);
  assert.match(h, /<title>Riepilogo campagna<\/title>/);
  assert.match(h, /prefers-color-scheme:dark/);
  assert.ok(!/(src|href)=["']https?:/.test(h) && !/<script/.test(h), 'pagina autonoma: niente script ne risorse da internet');
  assert.strictEqual(H.scriviHtml(path.join(d, 'non-esiste.md')), null, 'un errore non interrompe mai un\'analisi');
});
