'use strict';
// Casi noti: controllo positivo del flusso automatico.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const C = require('../src/casi.cjs');
const { controlloCampagna } = require('../src/ripetizioni.cjs');
const { elencoStorico } = require('../src/app.cjs');

const sha = (c) => c.repeat(40);
const caso = () => ({ id: 'prova', progetto: 'o/app', fonte: 'test', note: '', versioni: [{ ruolo: 'fix', sha: sha('a') }, { ruolo: 'introduzione', sha: sha('b') }, { ruolo: 'prima', sha: sha('c') }],
  attesi: [{ test: 'inline shortcuts', esiti: { prima: 'passato', introduzione: 'fallito', fix: 'passato' } }, { test: 'residuo', esiti: { introduzione: 'fallito', fix: 'fallito' } }] });
const T = (titolo, stato) => ({ titolo, stato, progetto: 'chromium' });
const versione = (s, test_) => ({ sha: s, test: test_ });

test('il file dati/casi_noti.json distribuito e valido e contiene il caso noto di MathLive', () => {
  const casi = C.caricaCasi();
  const m = casi.find((c) => c.id === 'mathlive-cache-json');
  assert.ok(m);
  assert.deepStrictEqual(m.versioni.map((v) => v.ruolo), ['fix', 'prima_fix', 'introduzione', 'prima']);
  assert.deepStrictEqual(m.versioni.map((v) => v.sha.slice(0, 8)), ['3635aa8c', '2c99d3f5', 'cfc46b7e', '3e73386d']);
  // ogni atteso e abbastanza specifico da non coincidere con un'altra riga della stessa famiglia (es. "re-adding right delimiter" ne selezionerebbe quattro)
  assert.ok(m.attesi.every((a) => a.test.split(' ').length >= 3));
});

test('validaCaso: errori chiari', () => {
  assert.throws(() => C.validaCaso({ ...caso(), id: 'a b' }), /id mancante/);
  assert.throws(() => C.validaCaso({ ...caso(), progetto: 'solo-nome' }), /owner\/repo/);
  assert.throws(() => C.validaCaso({ ...caso(), versioni: [{ ruolo: 'a', sha: 'abc' }, { ruolo: 'b', sha: sha('b') }] }), /sha completo/);
  assert.throws(() => C.validaCaso({ ...caso(), attesi: [{ test: 'x', esiti: { sconosciuto: 'passato' } }] }), /ruolo sconosciuto/);
  assert.throws(() => C.validaCaso({ ...caso(), attesi: [{ test: 'x', esiti: { fix: 'verde' } }] }), /esito atteso non valido/);
});

test('candidatoDaCaso: baseline = versione piu recente, percorso fisso = le altre', () => {
  const c = C.candidatoDaCaso(caso(), [{ progetto: 'O/App', test_gui_totali: 38 }]);
  assert.strictEqual(c.commit_dataset, sha('a'));
  assert.deepStrictEqual(c.percorso, [sha('b'), sha('c')]);
  assert.strictEqual(c.caso, 'prova');
  assert.strictEqual(c.test_gui_totali, 38);
});

test('confrontaCaso: caso riprodotto, caso diverso e versione non eseguita', () => {
  const ok = [versione(sha('a'), [T('test inline shortcuts', 'passato'), T('residuo', 'fallito')]), versione(sha('b'), [T('test inline shortcuts', 'fallito'), T('residuo', 'fallito')]), versione(sha('c'), [T('test inline shortcuts', 'passato')])];
  const r = C.confrontaCaso(caso(), ok);
  assert.strictEqual(r.riprodotto, true);
  assert.strictEqual(r.versioniEseguite, 3);
  const diverso = [versione(sha('a'), [T('test inline shortcuts', 'passato'), T('residuo', 'fallito')]), versione(sha('b'), [T('test inline shortcuts', 'passato'), T('residuo', 'fallito')]), versione(sha('c'), [T('test inline shortcuts', 'passato')])];
  const d = C.confrontaCaso(caso(), diverso);
  assert.strictEqual(d.riprodotto, false);
  assert.deepStrictEqual(d.righe[0].ruoli.find((x) => x.ruolo === 'introduzione'), { ruolo: 'introduzione', sha: sha('b'), atteso: 'fallito', osservato: 'passato', testTrovati: 1, ok: false });
  const mancante = C.confrontaCaso(caso(), ok.slice(0, 2));
  assert.strictEqual(mancante.righe[0].ruoli.find((x) => x.ruolo === 'prima').osservato, 'versione_non_eseguita');
  assert.strictEqual(mancante.riprodotto, false);
  // test assente: non e "passato"
  assert.strictEqual(C.confrontaCaso(caso(), [versione(sha('c'), [T('altro', 'passato')])]).righe[0].ruoli.find((x) => x.ruolo === 'prima').osservato, 'assente');
});

test('controlloCampagna: legge la campagna, scrive controllo-<id>.md e .json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-caso-'));
  const c = caso();
  const file = path.join(tmp, 'casi.json');
  fs.writeFileSync(file, JSON.stringify({ casi: [c] }));
  process.env.E2EREPLAY_CASI = file;
  try {
    const campagna = path.join(tmp, 'risultati', 'replay-prova');
    const dirApp = path.join(campagna, 'app', 'o__app');
    fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
    const vs = [versione(sha('a'), [T('test inline shortcuts', 'passato'), T('residuo', 'fallito')]), versione(sha('b'), [T('test inline shortcuts', 'fallito'), T('residuo', 'fallito')]), versione(sha('c'), [T('test inline shortcuts', 'passato')])];
    vs.forEach((v, i) => fs.writeFileSync(path.join(dirApp, 'versioni', `0${i}-${v.sha.slice(0, 8)}.json`), JSON.stringify({ ...v, ordine: i })));
    fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto: 'o/app', commit: sha('a'), caso: 'prova', percorso: [sha('b'), sha('c')], baseline: { sha: sha('a') }, storico: { versioni: [] } }));
    const log = console.log;
    const righe = [];
    console.log = (...a) => righe.push(a.join(' '));
    try { controlloCampagna({ _: ['controllo', campagna] }, { base: tmp }); } finally { console.log = log; }
    assert.match(righe.join('\n'), /RIPRODOTTO dal flusso automatico/);
    const md = fs.readFileSync(path.join(campagna, 'controllo-prova.md'), 'utf8');
    assert.match(md, /il flusso automatico riproduce il caso noto/);
    assert.match(md, /\| inline shortcuts \| passato \| fallito \| passato \| riprodotto \|/);
    assert.match(md, /\| residuo \| fallito \| fallito \| - \| riprodotto \|/);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(campagna, 'controllo-prova.json'), 'utf8')).riprodotto, true);
  } finally { delete process.env.E2EREPLAY_CASI; }
});

test('elencoStorico: con il percorso fisso non si interroga Git; senza, i commit che toccano la cartella', () => {
  const fisso = elencoStorico({ bud: () => 5 }, { commit: sha('a'), percorso: [sha('a'), sha('b'), sha('c')] }, '.');
  assert.deepStrictEqual(fisso, [sha('b'), sha('c')], 'la baseline non si ripete');
  // con Git vero: tre commit, il secondo non tocca la cartella app/
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-elenco-'));
  const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
  g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  fs.mkdirSync(path.join(repo, 'app')); fs.mkdirSync(path.join(repo, 'altro'));
  fs.writeFileSync(path.join(repo, 'app', 'a.txt'), '1'); g('add', '-A'); g('commit', '-q', '-m', 'uno'); const c1 = g('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(repo, 'altro', 'b.txt'), '2'); g('add', '-A'); g('commit', '-q', '-m', 'due');
  fs.writeFileSync(path.join(repo, 'app', 'a.txt'), '3'); g('add', '-A'); g('commit', '-q', '-m', 'tre'); const c3 = g('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(repo, 'app', 'a.txt'), '4'); g('add', '-A'); g('commit', '-q', '-m', 'quattro'); const c4 = g('rev-parse', 'HEAD');
  const storico = elencoStorico({ bud: () => 5, repo }, { commit: c4 }, 'app');
  assert.deepStrictEqual(storico, [c3, c1]);
});

test('elencoStorico: il commit al confine di un clone superficiale non e un commit che tocca la cartella', () => {
  const orig = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-shal-'));
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  g(orig, 'init', '-q'); g(orig, 'config', 'user.email', 't@t'); g(orig, 'config', 'user.name', 't');
  fs.mkdirSync(path.join(orig, 'app')); fs.mkdirSync(path.join(orig, 'altro'));
  const sha = [];
  for (let i = 1; i <= 6; i++) {
    // i commit pari non toccano app/
    if (i % 2) fs.writeFileSync(path.join(orig, 'app', 'a.txt'), String(i)); else fs.writeFileSync(path.join(orig, 'altro', 'b.txt'), String(i));
    g(orig, 'add', '-A'); g(orig, 'commit', '-q', '-m', `c${i}`); sha.push(g(orig, 'rev-parse', 'HEAD'));
  }
  const clone = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'replay-shal2-')), 'sh');
  execFileSync('git', ['clone', '-q', '--depth', '3', `file://${orig}`, clone]);
  const confine = fs.readFileSync(path.join(clone, '.git', 'shallow'), 'utf8').trim();
  assert.strictEqual(confine, sha[3], 'il confine e il quarto commit (pari: non tocca app/)');
  // senza la correzione il commit al confine comparirebbe come commit che tocca app/ (appare come radice che aggiunge tutti i file)
  const storico = elencoStorico({ bud: () => 5, repo: clone }, { commit: sha[5] }, 'app');
  assert.deepStrictEqual(storico, [sha[4]], 'solo c5: c4 non tocca app/ e c4 e il confine; c6 e la baseline');
  // clone completo: nessun filtro, comportamento di prima
  assert.deepStrictEqual(elencoStorico({ bud: () => 5, repo: orig }, { commit: sha[5] }, 'app'), [sha[4], sha[2], sha[0]]);
});
