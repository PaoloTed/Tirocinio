'use strict';
// Catalogo delle applicazioni eseguibili.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const K = require('../src/catalogo.cjs');

const sha = (n) => `s${n}`.padEnd(40, '0');
function campagna(radice, nome, apps, versione = '1.0.0 (2026-11-13)') {
  const dir = path.join(radice, nome);
  for (const [progetto, e] of Object.entries(apps)) {
    const dirApp = path.join(dir, 'app', progetto.replace('/', '__'));
    fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
    for (let o = 0; o < (e.versioni ?? 3); o++) fs.writeFileSync(path.join(dirApp, 'versioni', `0${o}-${sha(o).slice(0, 8)}.json`), JSON.stringify({ sha: sha(o), ordine: o, test: [{ id: 't', file: 'a.ts', titolo: 't', progetto: 'chromium', stato: 'passato' }], blobTest: { 'a.ts': 'B' }, blobConfig: 'C' }));
    fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto, classe: e.classe || 'facile', commit: sha(0), fasiRaggiunte: e.baselineValida === false ? ['clone'] : ['clone', 'baseline_valida'], motivi: e.motivi || [],
      ricetta: e.ricetta || null, caso: e.caso || null, baseline: { sha: sha(0), conteggi: { passati: e.passati ?? 5, falliti: e.falliti ?? 0 } }, storico: { versioni: [] } }));
  }
  fs.writeFileSync(path.join(dir, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: versione }));
  return dir;
}

test('modoEsecuzione: generico, solo limiti di tempo, con ricetta', () => {
  assert.strictEqual(K.modoEsecuzione(null), 'docker_generico');
  assert.strictEqual(K.modoEsecuzione({ note: 'x' }), 'docker_generico');
  assert.strictEqual(K.modoEsecuzione({ budget: { appMin: 60 }, note: 'x' }), 'docker_con_limiti_di_tempo');
  assert.strictEqual(K.modoEsecuzione({ prima: ['npm run build'], budget: { buildMin: 20 } }), 'docker_con_ricetta');
  assert.strictEqual(K.modoEsecuzione({ prima: [], budget: { appMin: 60 } }), 'docker_con_limiti_di_tempo');
});

test('costruisciCatalogo: solo baseline avviate, provenienza dal file dei candidati, codice locale o remoto, casi noti esclusi', () => {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-cat-'));
  const c = campagna(radice, 'replay-20261113-090000', {
    'o/generica': { classe: 'facile', passati: 10, falliti: 1 },
    'o/ricetta': { classe: 'da_provare', ricetta: { prima: ['npm run build'] }, motivi: [{ tipo: 'rischio', codice: 'ricetta' }, { tipo: 'rischio', codice: 'monorepo_workspace' }] },
    'o/tempo': { ricetta: { budget: { appMin: 60 } } },
    'o/remota': { motivi: [{ tipo: 'rischio', codice: 'url_remoto_nei_test' }] },
    'o/fallita': { baselineValida: false },
    'o/caso': { caso: 'mio' },
  });
  const candidati = [{ progetto: 'o/generica', commit_dataset: 'abc', fascia: 'suite_piccola', test_gui_totali: 12 }];
  const righe = K.costruisciCatalogo([c], candidati);
  assert.deepStrictEqual(righe.map((r) => r.progetto), ['o/generica', 'o/remota', 'o/ricetta', 'o/tempo']);
  const per = Object.fromEntries(righe.map((r) => [r.progetto, r]));
  assert.deepStrictEqual(per['o/generica'].provenienza, { bacino: 'E2EGit.db: repository con Playwright JS/TS e al massimo 100 test (155 candidati)', commit_dataset: 'abc', fascia: 'suite_piccola', test_gui_dataset: 12 });
  assert.deepStrictEqual(per['o/generica'].baseline, { passati: 10, falliti: 1 });
  assert.strictEqual(per['o/generica'].modoEsecuzione, 'docker_generico');
  assert.strictEqual(per['o/ricetta'].modoEsecuzione, 'docker_con_ricetta');
  assert.deepStrictEqual(per['o/ricetta'].rischiDichiarati, ['ricetta', 'monorepo_workspace']);
  assert.strictEqual(per['o/tempo'].modoEsecuzione, 'docker_con_limiti_di_tempo');
  assert.strictEqual(per['o/remota'].codice, 'sito_remoto');
  assert.strictEqual(per['o/generica'].codice, 'locale');
  assert.ok(!('strumento' in per['o/generica']) && !('campagna' in per['o/generica']) && !('versioniComplete' in per['o/generica']), 'il catalogo non ripete campagna, versione dello strumento e versioni complete della prova da cui e stato ricavato');
  const out = path.join(radice, 'out');
  assert.strictEqual(K.scriviCatalogo(out, righe), 4);
  const md = fs.readFileSync(path.join(out, 'applicazioni_eseguibili.md'), 'utf8');
  assert.match(md, /4 applicazioni con baseline avviata/);
  assert.match(md, /\| o\/ricetta \| da_provare \| docker_con_ricetta \| locale \| 5 \/ 0 \|\n/);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(out, 'applicazioni_eseguibili.json'), 'utf8')).applicazioni.length, 4);
});

test('il file distribuito dati/applicazioni_eseguibili.json e coerente con candidati.json', () => {
  const dati = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dati', 'applicazioni_eseguibili.json'), 'utf8'));
  const cand = new Map(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dati', 'candidati.json'), 'utf8')).map((c) => [c.progetto, c]));
  assert.strictEqual(dati.applicazioni.length, 22, '22 applicazioni: 20 utilizzabili piu bemuse e supabase (senza test passati)');
  for (const a of dati.applicazioni) {
    assert.ok(cand.has(a.progetto), `${a.progetto} non e tra i candidati`);
    assert.strictEqual(a.provenienza.commit_dataset, cand.get(a.progetto).commit_dataset);
    assert.ok(['docker_generico', 'docker_con_ricetta', 'docker_con_limiti_di_tempo'].includes(a.modoEsecuzione));
    assert.ok(['locale', 'sito_remoto'].includes(a.codice));
    assert.strictEqual(typeof a.lockfileAggiornato, 'boolean');
  }
  // lotto "eseguibili" di Docker-Facile.ps1: almeno un test passato e al massimo 100 esecuzioni in baseline
  const lotto = dati.applicazioni.filter((a) => a.baseline.passati > 0 && a.baseline.passati + (a.baseline.falliti || 0) <= 100).map((a) => a.progetto);
  assert.strictEqual(lotto.length, 18);
  for (const fuori of ['bemusic/bemuse', 'supabase/supabase', 'ng-bootstrap/ng-bootstrap', 'valor-software/ngx-bootstrap']) assert.ok(!lotto.includes(fuori), `${fuori} non e nel lotto`);
  assert.strictEqual(dati.applicazioni.filter((a) => a.codice === 'sito_remoto').length, 2);
});

test('leggiCatalogo e testoElenco: il catalogo distribuito si elenca senza campagne, con i casi particolari dichiarati', () => {
  const righe = K.leggiCatalogo(path.join(__dirname, '..', 'dati', 'applicazioni_eseguibili.json'));
  assert.ok(righe.length >= 15);
  const t = K.testoElenco(righe).join('\n');
  assert.ok(t.startsWith(`Applicazioni del catalogo: ${righe.length} `));
  for (const r of righe) assert.ok(t.includes(r.progetto), r.progetto);
  assert.strictEqual(K.delLotto(righe).length, righe.filter((r) => r.baseline.passati > 0 && r.baseline.passati + r.baseline.falliti <= 100).length);
  assert.match(t, /Senza test passati \(il lotto le salta\): .*bemuse/);
  assert.match(t, /Oltre 100 esecuzioni .*ng-bootstrap/);
  const piccolo = K.testoElenco([{ progetto: 'o/a', classe: 'facile', codice: 'locale', baseline: { passati: 3, falliti: 1 } }, { progetto: 'o/senza-baseline' }]).join('\n');
  assert.match(piccolo, /Applicazioni del catalogo: 2 /);
  assert.match(piccolo, /o\/a\s+facile\s+locale\s+3 \/ 1/);
  assert.match(piccolo, /o\/senza-baseline\s+-\s+-\s+- \/ -/);
  assert.doesNotMatch(piccolo, /Senza test passati/);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'replay-cat-')), 'c.json');
  assert.throws(() => K.leggiCatalogo(f), /Catalogo non leggibile/);
  fs.writeFileSync(f, JSON.stringify({ schema: 'x' }));
  assert.throws(() => K.leggiCatalogo(f), /Catalogo non valido/);
});

test('comando catalogo: elenca il catalogo anche senza campagne (menu guidato, PC pulito); --rigenera senza campagne da un errore chiaro', () => {
  const { spawnSync } = require('node:child_process');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-cat-cli-'));
  const cfg = path.join(base, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'configurazione.json'), 'utf8')), base }));
  const cli = path.join(__dirname, '..', 'e2ereplay.cjs');
  const n = K.leggiCatalogo(path.join(__dirname, '..', 'dati', 'applicazioni_eseguibili.json')).length;
  const r = spawnSync(process.execPath, [cli, 'catalogo', '--config', cfg], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`Applicazioni del catalogo: ${n} `));
  assert.doesNotMatch(r.stdout + r.stderr, /ERRORE|Nessuna campagna/);
  const g = spawnSync(process.execPath, [cli, 'catalogo', '--config', cfg, '--rigenera'], { encoding: 'utf8' });
  assert.notStrictEqual(g.status, 0);
  assert.match(g.stdout + g.stderr, /Nessuna campagna/);
});
