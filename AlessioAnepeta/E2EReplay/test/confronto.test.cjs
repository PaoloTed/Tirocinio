'use strict';
// Confronto tra campagne.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../src/confronto.cjs');

const sha = (n) => `s${n}`.padEnd(40, '0');
const T = (id, stato) => ({ id, file: 'a.ts', titolo: id, progetto: 'chromium', stato });
function campagna(radice, nome, apps) {
  const dir = path.join(radice, nome);
  for (const [progetto, versioni] of Object.entries(apps)) {
    const dirApp = path.join(dir, 'app', progetto.replace('/', '__'));
    fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
    for (const [ordine, test_] of Object.entries(versioni)) fs.writeFileSync(path.join(dirApp, 'versioni', `0${ordine}-${sha(ordine).slice(0, 8)}.json`), JSON.stringify({ sha: sha(ordine), ordine: Number(ordine), test: test_, blobTest: { 'a.ts': 'B' }, blobConfig: 'C' }));
    fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto, classe: 'facile', baseline: { sha: sha(0) }, storico: { versioni: [] } }));
  }
  return dir;
}

test('confrontaCampagne: stessi risultati, risultati diversi, versioni e applicazioni non in comune', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-conf-'));
  const A = campagna(radice, 'replay-A', {
    'o/uguale': { 0: [T('x', 'passato'), T('y', 'fallito')], 1: [T('x', 'passato'), T('y', 'fallito')] },
    'o/diversa': { 0: [T('x', 'passato')], 1: [T('x', 'passato')], 2: [T('x', 'passato')] },
    'o/soloA': { 0: [T('x', 'passato')] },
  });
  const B = campagna(radice, 'replay-B', {
    'o/uguale': { 0: [T('x', 'passato'), T('y', 'fallito'), T('nuovo', 'passato')], 1: [T('x', 'passato'), T('y', 'fallito')] },
    'o/diversa': { 0: [T('x', 'passato')], 1: [T('x', 'fallito')], 3: [T('x', 'passato')] },
    'o/soloB': { 0: [T('x', 'passato')] },
  });
  const r = C.confrontaCampagne(A, B);
  const per = Object.fromEntries(r.apps.map((x) => [x.progetto, x]));
  assert.strictEqual(per['o/uguale'].esito, 'stessi_risultati');
  assert.strictEqual(per['o/uguale'].celle, 4, 'il test "nuovo" presente solo in B non si confronta');
  assert.strictEqual(per['o/uguale'].uguali, 4);
  assert.strictEqual(per['o/diversa'].esito, 'risultati_diversi');
  assert.deepStrictEqual(per['o/diversa'].diverse, [{ test: 'x', sha: sha(1), a: 'passato', b: 'fallito', sintomoA: '', sintomoB: '', sintomoLato: '', direzione: 'A_passa_B_fallisce' }]);
  assert.strictEqual(per['o/diversa'].versioniComuni, 2);
  assert.deepStrictEqual(per['o/diversa'].soloA, [sha(2).slice(0, 8)]);
  assert.deepStrictEqual(per['o/diversa'].soloB, [sha(3).slice(0, 8)]);
  assert.deepStrictEqual([r.soloA, r.soloB], [['o/soloa'], ['o/solob']]);
  const nome = C.scriviConfronto(path.join(radice, 'out'), r);
  assert.strictEqual(nome, 'confronto-replay-A-replay-B');
  const md = fs.readFileSync(path.join(radice, 'out', `${nome}.md`), 'utf8');
  assert.match(md, /\| o\/uguale \| 2 \/ 2 \/ 2 \| 4 \| 4 \| 0 \| stessi_risultati \|/);
  assert.match(md, /\| o\/diversa \| 3 \/ 3 \/ 2 \| 2 \| 1 \| 1 \| risultati_diversi \|/);
  assert.match(md, /## Differenze: o\/diversa/);
  assert.match(md, /\| x \| s1000000 \| passato \| fallito \|/);
  assert.match(md, /solo in A: o\/soloa/);
});

test('versione senza versioni in comune: nessuna_versione_in_comune', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-conf-'));
  const A = campagna(radice, 'replay-A', { 'o/x': { 0: [T('t', 'passato')] } });
  const B = campagna(radice, 'replay-B', { 'o/x': { 5: [T('t', 'passato')] } });
  assert.strictEqual(C.confrontaCampagne(A, B).apps[0].esito, 'nessuna_versione_in_comune');
});

// ---------------------------------------------------------------------------------------------
// Una campagna contro tutte le altre
test('confrontaConTutte: per applicazione e campagna precedente, esclusi i casi noti e le campagne con meno di due versioni in comune', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-conf-'));
  const scrivi = (nome, apps, versione = '1.0.0 (2026-11-12)') => {
    const dir = campagna(radice, nome, apps);
    fs.writeFileSync(path.join(dir, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: versione }));
    return dir;
  };
  const prec1 = scrivi('replay-20261112-100000', { 'o/x': { 0: [T('a', 'passato'), T('b', 'fallito')], 1: [T('a', 'passato'), T('b', 'fallito')], 2: [T('a', 'passato')] }, 'o/y': { 0: [T('a', 'passato')], 1: [T('a', 'passato')] } }, '1.0.1 (2026-11-12)');
  scrivi('replay-20261112-110000', { 'o/x': { 0: [T('a', 'passato')] } }); // una sola versione in comune: scartata
  const caso = scrivi('replay-20261112-120000', { 'o/x': { 0: [T('a', 'fallito')], 1: [T('a', 'fallito')] } });
  const esitoCaso = path.join(caso, 'app', 'o__x', 'esito.json');
  fs.writeFileSync(esitoCaso, JSON.stringify({ ...JSON.parse(fs.readFileSync(esitoCaso, 'utf8')), caso: 'mio-caso' }));
  const A = scrivi('replay-20261113-090000', { 'o/x': { 0: [T('a', 'passato'), T('b', 'fallito')], 1: [T('a', 'fallito'), T('b', 'fallito')], 2: [T('a', 'passato')] }, 'o/y': { 0: [T('a', 'passato')], 1: [T('a', 'passato')] }, 'o/nuova': { 0: [T('a', 'passato')], 1: [T('a', 'passato')] } }, '1.0.2 (2026-11-13)');
  const r = C.confrontaConTutte(A, radice);
  assert.strictEqual(r.versioneA, '1.0.2');
  assert.deepStrictEqual(r.righe.map((x) => [x.progetto, x.campagnaB, x.versioneB, x.celle, x.uguali]), [['o/x', 'replay-20261112-100000', '1.0.1', 5, 4], ['o/y', 'replay-20261112-100000', '1.0.1', 2, 2]]);
  assert.deepStrictEqual(r.righe[0].diverse, [{ test: 'a', sha: sha(1), a: 'fallito', b: 'passato', sintomoA: '', sintomoB: '', sintomoLato: '', direzione: 'A_fallisce_B_passa' }]);
  assert.deepStrictEqual(r.totali, { confronti: 2, celle: 7, uguali: 6, diversi: 1 });
  const nome = C.scriviConfrontoTutte(path.join(radice, 'out'), r);
  assert.strictEqual(nome, 'confronto-replay-20261113-090000-tutte');
  const md = fs.readFileSync(path.join(radice, 'out', `${nome}.md`), 'utf8');
  assert.match(md, /Totale: 2 confronti, 7 test x versione, 6 uguali \(85\.7%\), 1 diversi/);
  assert.match(md, /\| o\/x \| replay-20261112-100000 \| 1\.0\.1 \| 3 \| 5 \| 4 \| 1 \| 80\.0% \|/);
  assert.match(md, /## Differenze: o\/x contro replay-20261112-100000/);
  assert.ok(!/mio-caso|120000/.test(md), 'il caso noto non entra');
  assert.ok(!/o\/nuova/.test(md), 'applicazione presente solo in A: nessun confronto');
  void prec1;
});


// ---------------------------------------------------------------------------------------------
// Confronto tra un worker e quattro (indipendenza dei test): direzione, sintomo del lato che fallisce, worker nell'intestazione
test('confronto 1 contro 4 worker: direzione delle differenze, sintomo del lato che fallisce e worker dichiarati', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-w-'));
  const Tf = (id, stato, cat, det) => ({ ...T(id, stato), sintomo: stato === 'fallito' ? { categoria: cat, dettaglio: det } : null });
  const A = campagna(radice, 'replay-A', { 'o/app': { 0: [Tf('t1', 'passato'), Tf('t2', 'passato'), Tf('t3', 'fallito', 'asserzione', 'expect_valore_diverso'), Tf('t4', 'passato')], 1: [Tf('t1', 'passato'), Tf('t2', 'passato'), Tf('t3', 'fallito', 'asserzione', 'expect_valore_diverso'), Tf('t4', 'passato')] } });
  const B = campagna(radice, 'replay-B', { 'o/app': { 0: [Tf('t1', 'fallito', 'timeout', 'timeout_del_test'), Tf('t2', 'fallito', 'locatore', 'azione_su_elemento'), Tf('t3', 'passato'), Tf('t4', 'passato')], 1: [Tf('t1', 'fallito', 'timeout', 'timeout_del_test'), Tf('t2', 'passato'), Tf('t3', 'fallito', 'asserzione', 'expect_valore_diverso'), Tf('t4', 'passato')] } });
  fs.writeFileSync(path.join(A, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '1.0.3', workers: 1 }));
  fs.writeFileSync(path.join(B, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '1.0.3', workers: 4 }));
  const r = C.confrontaCampagne(A, B);
  assert.strictEqual(r.workersA, 1);
  assert.strictEqual(r.workersB, 4);
  const x = r.apps[0];
  assert.deepStrictEqual(x.differenze, { A_passa_B_fallisce: 3, A_fallisce_B_passa: 1, altro: 0, sintomiLatoFallito: { timeout: 2, locatore: 1, asserzione: 1 } });
  const nome = C.scriviConfronto(path.join(radice, 'out'), r);
  const md = fs.readFileSync(path.join(radice, 'out', `${nome}.md`), 'utf8');
  assert.match(md, /\(A - 1 worker\) e replay-B \(B - 4 worker\)/);
  assert.match(md, /\| o\/app \| 3 \| 1 \| 0 \| timeout 2, locatore 1, asserzione 1 \|/);
  assert.match(md, /\| t2 \| s0000000 \| passato \| fallito \| locatore\/azione_su_elemento \|/);
  assert.match(md, /\| t3 \| s0000000 \| fallito \| passato \| asserzione\/expect_valore_diverso \|/);
});


// ---------------------------------------------------------------------------------------------
// Coppie come saltato/fallito (caso Fabric.js, 1 contro 4 worker) e rivalutazione dei non classificati
test('differenze con un lato saltato: il sintomo e quello del lato che fallisce e le coppie finiscono in "altre"', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-sk-'));
  const Tx = (id, stato, cat, det, msg) => ({ ...T(id, stato), sintomo: stato === 'fallito' ? { categoria: cat, dettaglio: det } : null, messaggio: msg || '' });
  const A = campagna(radice, 'replay-A', { 'o/app': { 0: [Tx('vero', 'fallito', 'asserzione', 'snapshot_visivo'), Tx('falso', 'saltato')] } });
  const B = campagna(radice, 'replay-B', { 'o/app': { 0: [Tx('vero', 'passato'), Tx('falso', 'fallito', 'locatore', 'azione_su_elemento')] } });
  const x = C.confrontaCampagne(A, B).apps[0];
  assert.deepStrictEqual(x.differenze, { A_passa_B_fallisce: 0, A_fallisce_B_passa: 1, altro: 1, sintomiLatoFallito: { asserzione: 1, locatore: 1 } });
  assert.deepStrictEqual(x.diverse.map((d) => [d.test, d.direzione, d.sintomoLato]), [['vero', 'A_fallisce_B_passa', 'asserzione/snapshot_visivo'], ['falso', 'altro', 'locatore/azione_su_elemento']]);
});

test('sintomo: la categoria navigazione e la rivalutazione dei non classificati con le regole attuali', () => {
  const { sintomo, sintomoAggiornato } = require('../src/playwright.cjs');
  const msg = 'Error: page.evaluate: Execution context was destroyed, most likely because of a navigation.';
  assert.deepStrictEqual(sintomo(msg), { categoria: 'navigazione', dettaglio: 'contesto_distrutto' });
  assert.deepStrictEqual(sintomo('Error: Frame was detached'), { categoria: 'navigazione', dettaglio: 'frame_staccato' });
  assert.deepStrictEqual(sintomo('Error: Target page, context or browser has been closed'), { categoria: 'navigazione', dettaglio: 'pagina_chiusa' });
  // un expect con elemento non trovato resta un locatore (priorita alle regole piu specifiche)
  assert.strictEqual(sintomo('Error: expect(locator).toBeVisible()\n\nLocator: getByRole(...)\nExpected: visible\nTimeout: 5000ms\nError: element(s) not found').categoria, 'locatore');
  // dato vecchio: "altro" con messaggio -> riclassificato; sintomo gia riconosciuto -> invariato; passato -> nessun sintomo
  assert.deepStrictEqual(sintomoAggiornato({ stato: 'fallito', sintomo: { categoria: 'altro', dettaglio: 'non_classificato' }, messaggio: msg }), { categoria: 'navigazione', dettaglio: 'contesto_distrutto' });
  assert.deepStrictEqual(sintomoAggiornato({ stato: 'fallito', sintomo: { categoria: 'timeout', dettaglio: 'timeout_del_test' }, messaggio: msg }), { categoria: 'timeout', dettaglio: 'timeout_del_test' });
  assert.deepStrictEqual(sintomoAggiornato({ stato: 'fallito', sintomo: { categoria: 'sconosciuto', dettaglio: 'nessun_messaggio' }, messaggio: '' }), { categoria: 'sconosciuto', dettaglio: 'nessun_messaggio' });
  assert.strictEqual(sintomoAggiornato({ stato: 'passato', sintomo: null }), null);
});
