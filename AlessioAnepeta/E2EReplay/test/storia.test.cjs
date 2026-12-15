'use strict';
// Data e tipo dei commit: repository Git veri in cartelle temporanee, nessuna rete.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const S = require('../src/storia.cjs');
const F = require('../src/finestre.cjs');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const git = (dir, args, env = {}) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', ...args], {
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

function scrivi(repo, rel, testo) {
  const p = path.join(repo, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, testo);
}
function commit(repo, data, msg, file) {
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', msg], { GIT_AUTHOR_DATE: data, GIT_COMMITTER_DATE: data });
  return git(repo, ['rev-parse', 'HEAD']);
}

// Storia: c1 radice | c2 codice | c3 solo lockfile | c4 dipendenze di sviluppo e codice | c5 solo altra cartella | c6 solo .md | c7 lockfile e numero di versione
//         c8 solo numero di versione ("release") | c9 solo una dipendenza | c10 numero di versione e codice
const pk = (versione, dev = '1') => `{"name":"a","version":"${versione}","devDependencies":{"x":"${dev}"}}\n`;
function repoProva() {
  const repo = tmp('replay-storia-');
  git(repo, ['init', '-q']);
  const s = {};
  scrivi(repo, 'app/package.json', '{"name":"a","version":"1.0.0"}\n');
  scrivi(repo, 'app/src/a.ts', 'uno\n');
  s.c1 = commit(repo, '2026-01-01T10:00:00+00:00', 'c1', null);
  scrivi(repo, 'app/src/a.ts', 'due\n');
  s.c2 = commit(repo, '2026-01-11T10:00:00+00:00', 'c2');
  scrivi(repo, 'app/package-lock.json', '{}\n');
  s.c3 = commit(repo, '2026-01-21T12:00:00+00:00', 'c3');
  scrivi(repo, 'app/package.json', pk('1.0.0'));
  scrivi(repo, 'app/src/a.ts', 'tre\n');
  s.c4 = commit(repo, '2026-02-10T10:00:00+00:00', 'c4');
  scrivi(repo, 'altro/x.txt', 'x\n');
  s.c5 = commit(repo, '2026-02-11T10:00:00+00:00', 'c5');
  scrivi(repo, 'app/README.md', 'doc\n');
  s.c6 = commit(repo, '2026-02-12T10:00:00+00:00', 'c6');
  scrivi(repo, 'app/yarn.lock', 'y\n');
  scrivi(repo, 'app/package.json', pk('1.0.1'));
  s.c7 = commit(repo, '2026-02-13T10:00:00+00:00', 'c7');
  scrivi(repo, 'app/package.json', pk('1.0.2'));
  s.c8 = commit(repo, '2026-02-14T10:00:00+00:00', 'release 1.0.2');
  scrivi(repo, 'app/package.json', pk('1.0.2', '2'));
  s.c9 = commit(repo, '2026-02-15T10:00:00+00:00', 'c9');
  scrivi(repo, 'app/package.json', pk('1.0.3', '2'));
  scrivi(repo, 'app/src/a.ts', 'quattro\n');
  s.c10 = commit(repo, '2026-02-16T10:00:00+00:00', 'c10');
  return { repo, s };
}

test('tipoCommit: dipendenze, solo manifest, codice, misto, nessun file; si guarda il nome del file, non la cartella', () => {
  assert.equal(S.tipoCommit([]), 'nessun_file');
  assert.equal(S.tipoCommit(null), 'nessun_file');
  // un lockfile modificato e sempre un cambio di dipendenze
  assert.equal(S.tipoCommit(['yarn.lock']), 'solo_dipendenze');
  assert.equal(S.tipoCommit(['app/package.json', 'app/package-lock.json']), 'solo_dipendenze');
  assert.equal(S.tipoCommit(['pnpm-lock.yaml', 'bun.lockb', 'npm-shrinkwrap.json']), 'solo_dipendenze');
  // package.json da solo dipende dai campi delle dipendenze
  assert.equal(S.tipoCommit(['package.json'], true), 'solo_dipendenze');
  assert.equal(S.tipoCommit(['package.json'], false), 'solo_manifest', 'commit di rilascio: cambia solo la versione');
  assert.equal(S.tipoCommit(['package.json'], null), 'solo_manifest', 'non verificabile: non si afferma un cambio di dipendenze');
  assert.equal(S.tipoCommit(['package.json']), 'solo_manifest');
  // insieme ad altri file
  assert.equal(S.tipoCommit(['package.json', 'src/a.ts'], true), 'codice_e_dipendenze');
  assert.equal(S.tipoCommit(['package.json', 'src/a.ts'], false), 'codice');
  assert.equal(S.tipoCommit(['yarn.lock', 'src/a.ts']), 'codice_e_dipendenze');
  assert.equal(S.tipoCommit(['src/a.ts', 'e2e/b.spec.ts']), 'codice');
  assert.equal(S.tipoCommit(['playwright.config.ts']), 'codice');
  assert.equal(S.tipoCommit(['src/package.json.bak']), 'codice', 'non basta che il nome cominci come un manifest');
});

test('dipendenzeDiverse: solo i campi delle dipendenze contano; ordine delle chiavi e altri campi no; testo non leggibile = null', () => {
  const d = S.dipendenzeDiverse;
  assert.equal(d('{"version":"1.0.0","dependencies":{"a":"1"}}', '{"version":"1.0.1","dependencies":{"a":"1"}}'), false);
  assert.equal(d('{"scripts":{"t":"a"}}', '{"scripts":{"t":"b"}}'), false);
  assert.equal(d('{"dependencies":{"a":"1","b":"2"}}', '{"dependencies":{"b":"2","a":"1"}}'), false, 'ordine delle chiavi');
  assert.equal(d('{"dependencies":{"a":"1"}}', '{"dependencies":{"a":"2"}}'), true);
  assert.equal(d('{"dependencies":{"a":"1"}}', '{}'), true);
  assert.equal(d('{}', '{"devDependencies":{"x":"1"}}'), true);
  assert.equal(d('{"peerDependencies":{"r":"^17"}}', '{"peerDependencies":{"r":"^18"}}'), true);
  assert.equal(d('{"overrides":{"a":"1"}}', '{"overrides":{"a":"2"}}'), true);
  assert.equal(d('{"packageManager":"yarn@4.0.1"}', '{"packageManager":"yarn@4.0.2"}'), true);
  assert.equal(d('', '{"dependencies":{"a":"1"}}'), true, 'file aggiunto');
  assert.equal(d('{non json', '{}'), null);
});

test('giorniTra e mediana', () => {
  assert.equal(S.giorniTra('2026-01-01T00:00:00+00:00', '2026-01-11T12:00:00+00:00'), 10.5);
  assert.equal(S.giorniTra(null, '2026-01-11T12:00:00+00:00'), null);
  assert.equal(S.mediana([]), null);
  assert.equal(S.mediana([3, 1, 2]), 2);
  assert.equal(S.mediana([1, 2, 3, 10]), 2.5);
});

test('infoCommit: data del committer, tipo e numero di file nella cartella, esclusi i .md', () => {
  const { repo, s } = repoProva();
  const i2 = S.infoCommit(repo, s.c2, 'app');
  assert.deepEqual(i2, { data: '2026-01-11T10:00:00+00:00', tipo: 'codice', file: 1, dipendenze: false });
  assert.deepEqual(S.infoCommit(repo, s.c3, 'app'), { data: '2026-01-21T12:00:00+00:00', tipo: 'solo_dipendenze', file: 1, dipendenze: true });
  assert.deepEqual(S.infoCommit(repo, s.c4, 'app'), { data: '2026-02-10T10:00:00+00:00', tipo: 'codice_e_dipendenze', file: 2, dipendenze: true });
  assert.equal(S.infoCommit(repo, s.c5, 'app').tipo, 'nessun_file', 'commit che tocca solo un altra cartella');
  assert.equal(S.infoCommit(repo, s.c6, 'app').tipo, 'nessun_file', 'un commit di soli .md non conta come modifica');
  assert.equal(S.infoCommit(repo, s.c7, 'app').tipo, 'solo_dipendenze', 'lockfile nuovo e cambio di versione insieme: il lockfile e un cambio di dipendenze');
  assert.equal(S.infoCommit(repo, s.c7, 'app').file, 2);
  // commit di rilascio: cambia solo il numero di versione in package.json
  const rilascio = S.infoCommit(repo, s.c8, 'app');
  assert.equal(rilascio.tipo, 'solo_manifest', 'un commit \"release\" non e un aggiornamento di dipendenze');
  assert.equal(rilascio.dipendenze, false);
  assert.equal(rilascio.file, 1);
  assert.equal(S.infoCommit(repo, s.c9, 'app').tipo, 'solo_dipendenze', 'cambia la versione di una dipendenza in package.json, senza lockfile');
  assert.equal(S.infoCommit(repo, s.c10, 'app').tipo, 'codice', 'numero di versione e codice: nessuna dipendenza cambiata');
  // senza cartella: tutto il repository
  assert.equal(S.infoCommit(repo, s.c5).tipo, 'codice');
});

test('infoCommit: commit radice e sconosciuti, repository assente', () => {
  const { repo, s } = repoProva();
  const radice = S.infoCommit(repo, s.c1, 'app');
  assert.equal(radice.tipo, 'sconosciuto', 'senza genitore non si puo confrontare');
  assert.equal(radice.file, null);
  assert.equal(radice.data, '2026-01-01T10:00:00+00:00');
  assert.equal(S.infoCommit(repo, 'f'.repeat(40), 'app'), null);
  assert.equal(S.infoCommit(path.join(repo, 'non-esiste'), s.c2, 'app'), null);
  assert.equal(S.infoCommit(null, s.c2, 'app'), null);
  assert.equal(S.infoCommit(repo, '', 'app'), null);
});

test('infoCommit: clone superficiale, al confine il tipo e sconosciuto ma la data c e', () => {
  const { repo, s } = repoProva();
  const clone = tmp('replay-storia-sup-');
  fs.rmSync(clone, { recursive: true, force: true });
  execFileSync('git', ['clone', '-q', '--depth', '2', `file://${repo}`, clone], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  const confine = S.infoCommit(clone, s.c9, 'app');
  assert.equal(confine.data, '2026-02-15T10:00:00+00:00');
  assert.equal(confine.tipo, 'sconosciuto');
  assert.equal(confine.dipendenze, null);
  assert.equal(S.infoCommit(clone, s.c10, 'app').tipo, 'codice', 'il commit con genitore presente si legge');
  assert.equal(S.infoCommit(clone, s.c2, 'app'), null, 'fuori dalla storia scaricata');
});

test('infoCommit: clone senza contenuto dei file (come quelli dello strumento): il contenuto di package.json si scarica; se non si puo il confronto e null', () => {
  const { repo, s } = repoProva();
  git(repo, ['config', 'uploadpack.allowFilter', 'true']);
  git(repo, ['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  const clona = () => {
    const c = tmp('replay-storia-blobless-');
    fs.rmSync(c, { recursive: true, force: true });
    execFileSync('git', ['clone', '-q', '--no-checkout', '--filter=blob:none', `file://${repo}`, c], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
    return c;
  };
  const con = clona();
  assert.equal(S.infoCommit(con, s.c8, 'app').tipo, 'solo_manifest');
  assert.equal(S.infoCommit(con, s.c9, 'app').tipo, 'solo_dipendenze');
  assert.equal(S.infoCommit(con, s.c9, 'app').dipendenze, true);
  // origine non raggiungibile e contenuto non presente: non si afferma un cambio di dipendenze
  const senza = clona();
  git(senza, ['remote', 'set-url', 'origin', path.join(os.tmpdir(), 'replay-storia-non-esiste')]);
  const r = S.infoCommit(senza, s.c9, 'app');
  assert.equal(r.dipendenze, null);
  assert.equal(r.tipo, 'solo_manifest');
  assert.equal(r.file, 1);
  // il lockfile non ha bisogno del contenuto: basta il nome del file
  assert.equal(S.infoCommit(senza, s.c3, 'app').tipo, 'solo_dipendenze');
});

test('riassuntoStoria: giorni coperti, intervalli e conteggio dei tipi (ordine 0 = piu recente)', () => {
  const r = S.riassuntoStoria([
    { ordine: 0, data: '2026-02-10T10:00:00+00:00', tipo: 'solo_dipendenze' },
    { ordine: 1, data: '2026-01-21T10:00:00+00:00', tipo: 'codice' },
    { ordine: 2, data: '2026-01-11T10:00:00+00:00', tipo: 'codice' },
    { ordine: 3 },
  ]);
  assert.equal(r.versioni, 4);
  assert.equal(r.conData, 3);
  assert.equal(r.primaData, '2026-01-11T10:00:00+00:00');
  assert.equal(r.ultimaData, '2026-02-10T10:00:00+00:00');
  assert.equal(r.giorniCoperti, 30);
  assert.equal(r.medianaGiorniTraVersioni, 15);
  assert.equal(r.massimoGiorniTraVersioni, 20);
  assert.deepEqual(r.tipi, { solo_dipendenze: 1, codice: 2 });
  const vuoto = S.riassuntoStoria([{ ordine: 0 }]);
  assert.equal(vuoto.conData, 0);
  assert.equal(vuoto.giorniCoperti, null);
  assert.equal(vuoto.medianaGiorniTraVersioni, null);
  const una = S.riassuntoStoria([{ ordine: 0, data: '2026-02-10T10:00:00+00:00' }]);
  assert.equal(una.giorniCoperti, null, 'una sola data non copre alcun intervallo');
});

test('completaCommitInfo: scrive commit-info.json, non rilegge i commit gia noti, non lancia eccezioni', () => {
  const { repo, s } = repoProva();
  const dirApp = tmp('replay-storia-app-');
  const r1 = S.completaCommitInfo(dirApp, repo, 'app', [s.c2, s.c3, s.c3, '', null]);
  assert.equal(r1.nuovi, 2);
  const su = JSON.parse(fs.readFileSync(path.join(dirApp, 'commit-info.json'), 'utf8'));
  assert.deepEqual(Object.keys(su).sort(), [s.c2, s.c3].sort());
  assert.equal(su[s.c3].tipo, 'solo_dipendenze');
  // un clone che non ha piu quei commit non cancella cio che e gia stato salvato
  const r2 = S.completaCommitInfo(dirApp, path.join(repo, 'non-esiste'), 'app', [s.c2, s.c4]);
  assert.equal(r2.nuovi, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dirApp, 'commit-info.json'), 'utf8'))[s.c2].tipo, 'codice');
  const r3 = S.completaCommitInfo(dirApp, repo, 'app', [s.c4]);
  assert.equal(r3.nuovi, 1);
  assert.equal(Object.keys(S.leggiCommitInfo(dirApp)).length, 3);
  assert.deepEqual(S.leggiCommitInfo(path.join(dirApp, 'non-esiste')), {});
  fs.writeFileSync(path.join(dirApp, 'commit-info.json'), '{non json');
  assert.deepEqual(S.leggiCommitInfo(dirApp), {}, 'file rovinato = nessuna informazione, non un errore');
});

// --- integrazione con l'analisi delle finestre -----------------------------------------------------------------------
const T = (id, stato) => ({ id, file: 'e2e/a.spec.ts', titolo: id, progetto: 'chromium', stato, durataMs: 100, sintomo: stato === 'fallito' ? { categoria: 'timeout', dettaglio: 'timeout_del_test' } : null, messaggio: '' });
const sha = (n) => `s${n}`.padEnd(40, '0');
function appDatata(commitInfo) {
  const ver = (ordine, stati) => ({ sha: sha(ordine), ordine, test: [T('sempre', stati[0]), T('gradino', stati[1])], blobTest: { 'e2e/a.spec.ts': 'A1' }, blobConfig: 'c1' });
  return {
    esito: { progetto: 'o/app', classe: 'facile', baseline: { sha: sha(0) }, storico: { considerate: 3, complete: 3, bloccate: 0, versioni: [] }, arresto: null },
    versioni: [ver(3, ['passato', 'passato']), ver(2, ['passato', 'passato']), ver(1, ['passato', 'fallito']), ver(0, ['passato', 'fallito'])],
    commitInfo,
  };
}
const INFO = {
  [sha(3)]: { data: '2026-01-01T10:00:00+00:00', tipo: 'codice', file: 3 },
  [sha(2)]: { data: '2026-01-11T10:00:00+00:00', tipo: 'solo_dipendenze', file: 1 },
  [sha(1)]: { data: '2026-01-31T10:00:00+00:00', tipo: 'codice', file: 2 },
  [sha(0)]: { data: '2026-02-10T10:00:00+00:00', tipo: 'solo_dipendenze', file: 2 },
};

test('analizzaApp con date: giorni coperti da ogni finestra, passi solo dipendenze, riassunto e commit', () => {
  const { sintesi, finestre, commit, commitInfoNuove } = F.analizzaApp(appDatata(INFO));
  const sempre = finestre.find((f) => f.test === 'sempre');
  assert.equal(sempre.daData, '2026-01-01T10:00:00+00:00');
  assert.equal(sempre.aData, '2026-02-10T10:00:00+00:00');
  assert.equal(sempre.giorni, 40);
  assert.equal(sempre.passiSoloDipendenze, 2, 'i commit 2 e 0 modificano solo dipendenze; il piu vecchio non e un "passo"');
  assert.equal(sintesi.storia.giorniCoperti, 40);
  assert.equal(sintesi.storia.conData, 4);
  assert.equal(sintesi.storia.tipi.solo_dipendenze, 2);
  assert.equal(commit.length, 4);
  assert.deepEqual(commit.map((c) => c.ordine), [3, 2, 1, 0]);
  assert.deepEqual(commitInfoNuove, {}, 'tutto era gia noto: niente da salvare');
});

test('analizzaApp senza date e senza clone: campi vuoti, nessun errore, classificazione invariata', () => {
  const senza = F.analizzaApp(appDatata(undefined));
  const con = F.analizzaApp(appDatata(INFO));
  assert.deepEqual(senza.finestre.map((f) => [f.test, f.classe, f.motivo]), con.finestre.map((f) => [f.test, f.classe, f.motivo]));
  const f = senza.finestre[0];
  assert.equal(f.daData, null);
  assert.equal(f.giorni, null);
  assert.equal(f.passiSoloDipendenze, null);
  assert.equal(senza.sintesi.storia.conData, 0);
  assert.deepEqual(senza.commitInfoNuove, {});
});

test('analizzaApp: risolviCommit riempie solo i commit mancanti e li restituisce da salvare', () => {
  const parziale = { [sha(3)]: INFO[sha(3)] };
  const chiesti = [];
  const r = F.analizzaApp(appDatata(parziale), { risolviCommit: (s) => { chiesti.push(s); return INFO[s] || null; } });
  assert.ok(!chiesti.includes(sha(3)), 'il commit gia noto non viene riletto');
  assert.deepEqual(Object.keys(r.commitInfoNuove).sort(), [sha(0), sha(1), sha(2)].sort());
  assert.equal(r.sintesi.storia.giorniCoperti, 40);
  // un commit non trovato nel clone resta senza data e non finisce nel file
  const r2 = F.analizzaApp(appDatata({}), { risolviCommit: (s) => (s === sha(2) ? null : INFO[s]) });
  assert.ok(!(sha(2) in r2.commitInfoNuove));
  assert.equal(r2.sintesi.storia.conData, 3);
});

test('scriviRisultati: commit.csv, colonne delle finestre e sezione "Tempo coperto e tipo dei commit"', () => {
  const dir = tmp('replay-storia-out-');
  F.scriviRisultati(dir, [F.analizzaApp(appDatata(INFO))]);
  const csv = fs.readFileSync(path.join(dir, 'commit.csv'), 'utf8').trim().split('\n');
  assert.equal(csv[0], 'progetto,commit,ordine,data,tipo,file');
  assert.equal(csv.length, 5);
  assert.ok(csv[1].startsWith('o/app,') && csv[1].includes(',3,2026-01-01T10:00:00+00:00,codice,3'), csv[1]);
  const fin = fs.readFileSync(path.join(dir, 'finestre.csv'), 'utf8').split('\n');
  assert.ok(fin[0].endsWith('daData,aData,giorni,passiSoloDipendenze'));
  assert.ok(fin.some((r) => r.startsWith('o/app,sempre,') && r.includes(',40,2')), 'giorni e passi solo dipendenze nella riga della finestra');
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /## Tempo coperto e tipo dei commit/);
  assert.match(md, /\| o\/app \| 4\/4 \| 2026-01-01 \| 2026-02-10 \| 40 \| 10 \| 20 \| 2 \| 0 \| 0 \|/);
  assert.match(md, /Finestre sempre passanti con data: 1; durata mediana 40 giorni, massima 40; 1 contengono almeno un passo/);
});

test('scriviRisultati senza date: la sezione lo dice e spiega come ottenerle, il CSV dei commit resta con la sola intestazione e i commit', () => {
  const dir = tmp('replay-storia-out2-');
  F.scriviRisultati(dir, [F.analizzaApp(appDatata(undefined))]);
  const md = fs.readFileSync(path.join(dir, 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /## Tempo coperto e tipo dei commit\n\nDate dei commit non disponibili/);
  assert.match(md, /--lavoro/);
  const csv = fs.readFileSync(path.join(dir, 'commit.csv'), 'utf8').trim().split('\n');
  assert.equal(csv.length, 5, 'una riga per versione anche senza data');
  assert.match(csv[1], /^o\/app,s3000000,3,,,$/);
});

// --- comando "finestre" su una campagna vecchia (senza commit-info.json) con il clone di lavoro -------------------------
test('finestre da riga di comando: campagna senza date + clone => date lette, salvate in commit-info.json, commit.csv scritto; seconda volta senza clone le date restano', () => {
  const { repo, s } = repoProva();
  const radice = tmp('replay-storia-camp-');
  const campagna = path.join(radice, 'replay-20261001-000000');
  const dirApp = path.join(campagna, 'app', 'o__app');
  fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
  const ordini = [[3, s.c2], [2, s.c3], [1, s.c4], [0, s.c7]];
  const t = (id, stato) => ({ id, file: 'e2e/a.spec.ts', titolo: id, progetto: 'chromium', stato, durataMs: 100, sintomo: null, messaggio: '' });
  for (const [ordine, sh] of ordini) {
    fs.writeFileSync(path.join(dirApp, 'versioni', `v${ordine}.json`), JSON.stringify({ sha: sh, ordine, test: [t('sempre', 'passato')], blobTest: { 'e2e/a.spec.ts': 'A1' }, blobConfig: 'c1' }));
  }
  fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto: 'o/app', classe: 'facile', piano: { dirInstallazione: 'app' }, baseline: { sha: s.c7, valida: true }, storico: { considerate: 3, complete: 3, bloccate: 0, versioni: [] }, arresto: null }));
  // clone di lavoro come lo lascia lo strumento: <lavoro>/<owner__repo>/repo
  const lavoro = path.join(tmp('replay-storia-lav-'), 'lavoro');
  fs.mkdirSync(path.join(lavoro, 'o__app'), { recursive: true });
  fs.renameSync(repo, path.join(lavoro, 'o__app', 'repo'));

  const { eseguiFinestre } = require('../src/cmd-finestre.cjs');
  const log = [];
  const orig = console.log;
  console.log = (...a) => log.push(a.join(' '));
  let rc;
  try {
    rc = eseguiFinestre([campagna, '--lavoro', lavoro]);
  } finally {
    console.log = orig;
  }
  assert.equal(rc ?? 0, 0);
  assert.ok(log.some((l) => /Date e tipo dei commit letti dai cloni e salvati .*: 4 commit/.test(l)), log.join('\n'));
  const salvate = JSON.parse(fs.readFileSync(path.join(dirApp, 'commit-info.json'), 'utf8'));
  assert.equal(salvate[s.c3].tipo, 'solo_dipendenze');
  assert.equal(salvate[s.c4].tipo, 'codice_e_dipendenze');
  const csv = fs.readFileSync(path.join(campagna, 'finestre', 'commit.csv'), 'utf8');
  assert.match(csv, /o\/app,[0-9a-f]{8},3,2026-01-11T10:00:00\+00:00,codice,1/);
  const md = fs.readFileSync(path.join(campagna, 'finestre', 'riepilogo-finestre.md'), 'utf8');
  assert.match(md, /\| o\/app \| 4\/4 \| 2026-01-11 \| 2026-02-13 \| 33 \|/);

  // seconda esecuzione senza --lavoro: le date si leggono dal file salvato
  const log2 = [];
  console.log = (...a) => log2.push(a.join(' '));
  try {
    eseguiFinestre([campagna]);
  } finally {
    console.log = orig;
  }
  assert.ok(!log2.some((l) => /letti dai cloni/.test(l)));
  assert.ok(!log2.some((l) => /Date dei commit non disponibili/.test(l)), log2.join('\n'));
  assert.match(fs.readFileSync(path.join(campagna, 'finestre', 'riepilogo-finestre.md'), 'utf8'), /\| o\/app \| 4\/4 \| 2026-01-11 \| 2026-02-13 \| 33 \|/);
});

test('finestre da riga di comando: campagna senza date e senza clone lo dice e non fallisce', () => {
  const radice = tmp('replay-storia-camp2-');
  const campagna = path.join(radice, 'replay-20261001-000001');
  const dirApp = path.join(campagna, 'app', 'o__app');
  fs.mkdirSync(path.join(dirApp, 'versioni'), { recursive: true });
  for (const o of [1, 0]) fs.writeFileSync(path.join(dirApp, 'versioni', `v${o}.json`), JSON.stringify({ sha: sha(o), ordine: o, test: [T('sempre', 'passato')], blobTest: { 'e2e/a.spec.ts': 'A1' }, blobConfig: 'c1' }));
  fs.writeFileSync(path.join(dirApp, 'esito.json'), JSON.stringify({ progetto: 'o/app', classe: 'facile', baseline: { sha: sha(0), valida: true }, storico: { considerate: 1, complete: 1, bloccate: 0, versioni: [] }, arresto: null }));
  const { eseguiFinestre } = require('../src/cmd-finestre.cjs');
  const log = [];
  const orig = console.log;
  console.log = (...a) => log.push(a.join(' '));
  try {
    eseguiFinestre([campagna]);
  } finally {
    console.log = orig;
  }
  assert.ok(log.some((l) => /Date dei commit non disponibili per 1 applicazioni/.test(l)), log.join('\n'));
  assert.ok(!fs.existsSync(path.join(dirApp, 'commit-info.json')));
  assert.ok(fs.existsSync(path.join(campagna, 'finestre', 'commit.csv')));
});

// --- lavoraApp: arresto prima della preparazione (lavoro non creato) -------------------------------------------------
test('lavoraApp: arresto alla selezione (nessun Lavoro creato) registra l arresto senza errore e senza commit-info.json', async () => {
  const { lavoraApp } = require('../src/app.cjs');
  const { repo, s } = repoProva();
  const lavoroDir = tmp('replay-storia-lav2-');
  fs.mkdirSync(path.join(lavoroDir, 'o__app'), { recursive: true });
  fs.renameSync(repo, path.join(lavoroDir, 'o__app', 'repo'));
  const outDir = tmp('replay-storia-camp3-');
  const ctx = { outDir, lavoroDir, nodeMajor: 20, cfg: { classi: ['facile'] }, runtime: {}, runtimePreferito: null };
  const e = await lavoraApp({ progetto: 'o/app', commit: s.c7 }, ctx);
  assert.equal(e.concluso, true);
  assert.ok(e.arresto, 'l arresto e registrato');
  assert.equal(e.arresto.fase, 'selezione');
  assert.ok(!e.fasiRaggiunte.includes('baseline_valida'));
  assert.ok(!fs.existsSync(path.join(outDir, 'app', 'o__app', 'commit-info.json')), 'nessun commit visitato: nessun file');
});
