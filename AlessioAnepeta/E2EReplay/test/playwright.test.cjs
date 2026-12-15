'use strict';
const test = require('node:test');
const { controllaVersioneNode } = require('../src/processi.cjs');
const assert = require('node:assert');
const { classificaAndamento, sintomo, leggiReport, scegliProgetti, valuta, confronta, estraiJson } = require('../src/playwright.cjs');

test('sintomo: strict mode e locatore', () => {
  assert.deepStrictEqual(sintomo('Error: strict mode violation: getByRole("button") resolved to 2 elements'), { categoria: 'locatore', dettaglio: 'strict_mode_violation' });
});
test('sintomo: expect su elemento non trovato e locatore', () => {
  const m = 'Error: expect(locator).toBeVisible() failed\n\nLocator: getByText("x")\nExpected: visible\nReceived: <element(s) not found>';
  assert.strictEqual(sintomo(m).categoria, 'locatore');
});
test('sintomo: expect con valore diverso e asserzione', () => {
  const m = 'Error: expect(received).toBe(expected)\n\nExpected: 3\nReceived: 2';
  assert.deepStrictEqual(sintomo(m), { categoria: 'asserzione', dettaglio: 'expect_valore_diverso' });
});
test('sintomo: confronto di snapshot e asserzione visiva', () => {
  assert.strictEqual(sintomo('Error: Screenshot comparison failed:\n 1000 pixels differ').dettaglio, 'snapshot_visivo');
});
test('sintomo: azione su elemento con timeout e locatore', () => {
  assert.strictEqual(sintomo('locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for getByRole("button")').categoria, 'locatore');
});
test('sintomo: connessione rifiutata e ambiente', () => {
  assert.strictEqual(sintomo('page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/').categoria, 'ambiente');
});
test('sintomo: timeout del test e messaggio vuoto', () => {
  assert.strictEqual(sintomo('Test timeout of 30000ms exceeded.').categoria, 'timeout');
  assert.strictEqual(sintomo('').categoria, 'sconosciuto');
});
test('sintomo: i codici colore ANSI non disturbano', () => {
  assert.strictEqual(sintomo('\x1B[31mError: expect(received).toBe(expected)\x1B[39m\nExpected: 1').categoria, 'asserzione');
});

// Report in formato vecchio: senza il campo stats.
const REPORT = {
  config: { rootDir: '/r/e2e', projects: [{ name: 'chromium' }, { name: 'webkit' }] },
  suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [], suites: [{ title: 'gruppo', specs: [
    { title: 'uno', file: 'a.spec.ts', tests: [{ projectName: 'chromium', status: 'expected', results: [{ status: 'passed', duration: 5 }] }, { projectName: 'webkit', status: 'unexpected', results: [{ status: 'failed', error: { message: 'Error: expect(received).toBe(expected)\nExpected: 1' } }] }] },
    { title: 'due', file: 'a.spec.ts', tests: [{ projectName: 'chromium', status: 'skipped', results: [{ status: 'skipped' }] }] },
  ] }] }],
  errors: [],
};
test('leggiReport ricostruisce conteggi e identita senza il campo stats', () => {
  const r = leggiReport(REPORT, { repoRoot: '/r' });
  assert.deepStrictEqual(r.conteggi, { totale: 3, passati: 1, falliti: 1, saltati: 1, instabili: 0, nonEseguiti: 0 });
  assert.strictEqual(r.test[0].id, 'a.spec.ts > gruppo > uno > chromium');
  assert.strictEqual(r.test[0].file, 'e2e/a.spec.ts');
  assert.strictEqual(r.test[1].sintomo.categoria, 'asserzione');
});
test('leggiReport in modalita --list non conta i test come eseguiti', () => {
  const lista = { config: { projects: [{ name: 'chromium' }] }, suites: [{ title: 'a', file: 'a', specs: [{ title: 't', file: 'a', tests: [{ projectName: 'chromium', results: [] }] }] }] };
  const r = leggiReport(lista);
  assert.strictEqual(r.conteggi.nonEseguiti, 1);
  assert.strictEqual(valuta(r).valida, false);
});
test('scegliProgetti: solo chromium se dichiarato, altrimenti tutti', () => {
  assert.deepStrictEqual(scegliProgetti(['chromium', 'firefox', 'webkit']).nomi, ['chromium']);
  assert.deepStrictEqual(scegliProgetti(['Desktop Chrome', 'Mobile Safari']).nomi, ['Desktop Chrome']);
  assert.ok(scegliProgetti(['firefox', 'webkit']).tutti);
  assert.ok(scegliProgetti([]).tutti);
  assert.ok(scegliProgetti(['chromium', 'firefox'], 'tutti').tutti);
});
test('sintomo: browser mancante e ambiente, e una baseline cosi non e valida', () => {
  const m = "Error: browserType.launch: Executable doesn't exist at /x/chrome";
  assert.deepStrictEqual(sintomo(m), { categoria: 'ambiente', dettaglio: 'browser_non_avviabile' });
  const letto = { conteggi: { passati: 0, falliti: 4, instabili: 0 }, test: Array(4).fill({ sintomo: sintomo(m) }) };
  assert.deepStrictEqual(valuta(letto), { valida: false, avvisi: ['browser_non_avviabile'] });
});
test('valuta: una baseline con falliti e valida; tutti falliti per connessione la invalida', () => {
  const mk = (stati, cat) => ({ conteggi: { passati: stati.filter((s) => s === 'p').length, falliti: stati.filter((s) => s === 'f').length, instabili: 0 }, test: stati.map((s) => ({ sintomo: s === 'f' ? { categoria: cat } : null })) });
  assert.ok(valuta(mk(['p', 'f'], 'asserzione')).valida);
  assert.deepStrictEqual(valuta(mk(['f', 'f', 'f'], 'ambiente')), { valida: false, avvisi: ['tutti_i_test_falliti_per_connessione'] });
});
test('confronta: individua passato->fallito e correzioni, ignora test nuovi', () => {
  const t = (id, stato) => ({ id, stato });
  const r = confronta([t('a', 'passato'), t('b', 'fallito'), t('c', 'passato')], [t('a', 'fallito'), t('b', 'passato'), t('c', 'passato'), t('d', 'fallito')]);
  assert.deepStrictEqual(r.transizioni.map((x) => x.dopo.id), ['a']);
  assert.deepStrictEqual(r.correzioni.map((x) => x.dopo.id), ['b']);
});
test('estraiJson recupera il report anche da un log con testo attorno', () => {
  assert.deepStrictEqual(estraiJson('$ npx playwright\n{"config":{},"suites":[]}\nfine'), { config: {}, suites: [] });
  assert.strictEqual(estraiJson('nessun json'), null);
});

test('andamento: gradino contro alternanza', () => {
  assert.strictEqual(classificaAndamento(['passato', 'passato', 'fallito']).tipo, 'gradino');
  assert.strictEqual(classificaAndamento(['fallito', 'fallito', 'passato']).tipo, 'gradino');
  assert.strictEqual(classificaAndamento(['fallito', 'passato', 'passato', 'fallito']).tipo, 'alternante'); // caso osservato su Parallax
  assert.strictEqual(classificaAndamento(['passato', 'assente', 'fallito']).osservazioni, 2);
});

test('versione di Node: 18, 20, 22 ammesse; 24 e troppo vecchie no', () => {
  assert.strictEqual(controllaVersioneNode('v20.11.1').ok, true);
  assert.strictEqual(controllaVersioneNode('v22.23.4').ok, true);
  assert.strictEqual(controllaVersioneNode('v18.18.0').ok, true);
  assert.strictEqual(controllaVersioneNode('v24.22.0').ok, false); // riprodotto: la raccolta con Playwright 1.41 si blocca
  assert.strictEqual(controllaVersioneNode('v16.20.0').ok, false);
  assert.match(controllaVersioneNode('v24.22.0').messaggio, /Node 20/);
});

// ---- Windows: shell Unix, sintassi Unix, build mancante
const { causaDaLog, mancaArtefatto } = require('../src/processi.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('causaDaLog: WSL senza distribuzione e bash assente (caso MathLive)', () => {
  assert.strictEqual(causaDaLog('<3>WSL (9 - Relay) ERROR: CreateProcessCommon:800: execvpe(/bin/bash) failed: No such file or directory'), 'shell_unix_assente');
  assert.strictEqual(causaDaLog("'bash' is not recognized as an internal or external command"), 'shell_unix_assente');
});
test('causaDaLog: variabile d\'ambiente in stile Unix con cmd.exe (caso Parallax), in italiano e inglese', () => {
  assert.strictEqual(causaDaLog('"TS_NODE_PROJECT" non è riconosciuto come comando interno o esterno'), 'sintassi_unix_su_windows');
  assert.strictEqual(causaDaLog("'NODE_ENV' is not recognized as an internal or external command"), 'sintassi_unix_su_windows');
  assert.strictEqual(causaDaLog("'vite' is not recognized as an internal or external command"), 'comando_assente'); // comando normale mancante
});
test('mancaArtefatto: modulo nella cartella dist/build, su Windows e su Linux (caso Fabric.js)', () => {
  assert.ok(mancaArtefatto("Cannot find module 'C:\\Users\\a\\repo\\dist\\index.node.cjs'"));
  assert.ok(mancaArtefatto("Error: Cannot find module '/home/a/repo/dist/index.node.cjs'"));
  assert.ok(!mancaArtefatto("Cannot find module 'lodash'"));
  assert.ok(!mancaArtefatto('SyntaxError: Unexpected token'));
});

test('ambienteBase: il Node del tool sta davanti nel PATH e non si imposta nessuna shell speciale per gli script npm', () => {
  const { ambienteBase } = require('../src/app.cjs');
  const e = ambienteBase({ cfg: { ci: true }, base: os.tmpdir() });
  assert.ok(!('npm_config_script_shell' in e));
  const chiave = Object.keys(e).find((k) => k.toLowerCase() === 'path');
  assert.ok(e[chiave].startsWith(path.dirname(process.execPath)));
});

// ---- runtime Node, cause di arresto e motivi (campagna sul PC dell'utente)
const { scegliRuntime, leggiVersioniNpm } = require('../src/runtime.cjs');
const { motivoDaLog } = require('../src/processi.cjs');

test('scegliRuntime: sceglie il Node che soddisfa engines.node', () => {
  const rt = new Map([[18, { major: 18 }], [20, { major: 20 }], [22, { major: 22 }]]);
  assert.strictEqual(scegliRuntime(null, rt, 20).major, 20);
  assert.strictEqual(scegliRuntime('^18.14.0', rt, 20).major, 18); // Sensei
  assert.strictEqual(scegliRuntime('>=18.18.2 <20', rt, 20).major, 18); // Insomnia
  assert.strictEqual(scegliRuntime('16.x || 17.x || 18.x', rt, 20).major, 18); // BigCapital
  assert.strictEqual(scegliRuntime('^16.13.0 || ^18.12.0', rt, 20).major, 18); // Royal Navy
  assert.strictEqual(scegliRuntime('>=20', rt, 20).major, 20);
});
test('scegliRuntime: se nessun Node disponibile e adatto resta il preferito (l\'installazione segnalera il problema)', () => {
  const solo20 = new Map([[20, { major: 20 }]]);
  assert.strictEqual(scegliRuntime('^18.14.0', solo20, 20).major, 20);
});
test('leggiVersioniNpm: riconosce il Node su cui gira npm', () => {
  assert.deepStrictEqual(leggiVersioniNpm('{"npm":"11.19.1","node":"24.22.0","v8":"x"}'), { npm: '11.19.1', node: '24.22.0' });
  assert.strictEqual(leggiVersioniNpm('non json'), null);
});
test('causaDaLog: casi reali della campagna', () => {
  assert.strictEqual(causaDaLog('error Your lockfile needs to be updated, but yarn was run with `--frozen-lockfile`.'), 'lockfile_non_coerente');
  // il comando stesso contiene "frozen-lockfile": non basta per dire che il lockfile e il problema
  assert.strictEqual(causaDaLog('$ yarn install --frozen-lockfile\n"rm" non è riconosciuto come comando interno o esterno'), 'sintassi_unix_su_windows'); // stream-chat
  assert.strictEqual(causaDaLog('. postinstall: "." non è riconosciuto come comando interno o esterno,'), 'sintassi_unix_su_windows'); // dotcom
  assert.strictEqual(causaDaLog('"exec" non è riconosciuto come comando interno o esterno'), 'sintassi_unix_su_windows'); // osrd
  assert.strictEqual(causaDaLog('npm error notsup Required: {"node":"^18.14.0"}\nnpm error notsup Actual: {"node":"v24.22.0"}'), 'versione_node'); // sensei
  assert.strictEqual(causaDaLog('error The engine "node" is incompatible with this module. Expected version "16.x"'), 'versione_node'); // bigcapital
  assert.strictEqual(causaDaLog('npm error code EUSAGE\nnpm error `npm ci` can only install packages when your package.json and package-lock.json are in sync'), 'lockfile_non_coerente');
  assert.strictEqual(causaDaLog('error An unexpected error occurred: "https://registry.yarnpkg.com/x.tgz: ESOCKETTIMEDOUT".'), 'rete'); // altair
  assert.strictEqual(causaDaLog('node-pre-gyp ERR! not ok'), 'modulo_nativo'); // supabase
});
test('mancaArtefatto: anche storybook-static (cmsgov)', () => {
  assert.ok(mancaArtefatto("Cannot find module '../../storybook-static/stories.json'"));
});
test('motivoDaLog: estrae gli errori veri e non il testo di aiuto di npm', () => {
  const f = path.join(os.tmpdir(), `log-prova-${process.pid}.txt`);
  fs.writeFileSync(f, ['$ npm ci', 'npm error code EUSAGE', 'npm error `npm ci` can only install packages when package.json and package-lock.json are in sync', 'npm error Missing: foo@1.0.0 from lock file', 'npm error', 'npm error Usage:', 'npm error aliases: clean-install, ic', 'npm error Run "npm help ci" for more info', 'npm error A complete log of this run can be found in: C:\\x.log'].join('\n'));
  const m = motivoDaLog(f);
  assert.match(m, /EUSAGE/);
  assert.match(m, /Missing: foo@1\.0\.0/);
  assert.doesNotMatch(m, /A complete log/);
  assert.doesNotMatch(m, /npm help ci/);
  fs.rmSync(f, { force: true });
});

test('arresti.txt: motivo, ultime righe del log e versioni storiche bloccate raggruppate per causa', () => {
  const { riepiloga } = require('../src/riepilogo.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'camp-'));
  const app = (nome, esito, log) => {
    const d = path.join(dir, 'app', nome);
    fs.mkdirSync(path.join(d, 'log'), { recursive: true });
    fs.writeFileSync(path.join(d, 'esito.json'), JSON.stringify(esito));
    if (log) fs.writeFileSync(path.join(d, 'log', 'installazione-x.txt'), log);
  };
  const base = { commit: 'c', fasiRaggiunte: ['ispezione'], concluso: true, storico: { considerate: 0, complete: 0, bloccate: 0, versioni: [] }, transizioni: [], motivi: [] };
  app('a__rotta', { ...base, progetto: 'a/rotta', classe: 'facile', ambiente: { node: 'v20.11.1', engineRichiesto: '>=18' }, arresto: { fase: 'installazione', causa: 'altro', dettaglio: 'prepare fallito' } },
    '\x1B[31mriga rossa\x1B[0m\nnpm error code 1\n\u0000\u0001 binario\nultima riga');
  app('b__ok', { ...base, progetto: 'b/ok', classe: 'da_provare', fasiRaggiunte: ['ispezione', 'baseline_valida'], arresto: null,
    storico: { considerate: 3, complete: 1, bloccate: 2, arrestoStorico: 'budget_esaurito', versioni: [
      { sha: '1', esito: 'bloccata', arresto: { fase: 'raccolta', causa: 'config_assente_alla_versione', dettaglio: 'x' } },
      { sha: '2', esito: 'bloccata', arresto: { fase: 'raccolta', causa: 'config_assente_alla_versione', dettaglio: 'x' } },
      { sha: '3', esito: 'completa' }] } });
  riepiloga(dir);
  const t = fs.readFileSync(path.join(dir, 'arresti.txt'), 'utf8');
  assert.match(t, /=== a\/rotta .*node=v20\.11\.1.*engines=>=18/);
  assert.match(t, /ARRESTO installazione:altro/);
  assert.match(t, /prepare fallito/);
  assert.match(t, /ultime righe di installazione-x\.txt/);
  assert.match(t, /riga rossa/);
  assert.doesNotMatch(t, /\x1B|\u0000|\u0001/);
  assert.match(t, /=== b\/ok .*\n.*storico 1\/3/);
  assert.match(t, /versioni bloccate raccolta:config_assente_alla_versione x2/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('versione dello strumento: presente e nel riepilogo', () => {
  const { VERSIONE, DATA } = require('../src/versione.cjs');
  assert.match(VERSIONE, /^\d+\.\d+\.\d+$/);
  assert.ok(require('../src/percorsi.cjs').versioneRiconosciuta(VERSIONE), 'le campagne di questa versione si riconoscono nelle analisi');
  assert.match(DATA, /^\d{4}-\d{2}-\d{2}$/);
  const { riepiloga } = require('../src/riepilogo.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-'));
  riepiloga(dir);
  assert.match(fs.readFileSync(path.join(dir, 'riepilogo.md'), 'utf8'), new RegExp(`Versione dello strumento: ${VERSIONE.replace(/\./g, '\\.')}`));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---- ripiego senza script e log con codice di uscita (campagna del 9 novembre)
const { scriptRadiceFallito, esegui } = require('../src/processi.cjs');

test('scriptRadiceFallito npm: il prepare del progetto (MathLive) si, la dipendenza no', () => {
  const mathlive = '$ npm ci --foreground-scripts\n> esbuild@0.20.0 postinstall\n> node install.js\n> mathlive@0.98.6 prepare\n> bash ./scripts/build.sh production\nnpm ERR! code 1\nnpm ERR! command failed';
  assert.strictEqual(scriptRadiceFallito(mathlive, { gestore: 'npm', nomeRadice: 'mathlive' }), true);
  const dipendenza = '> mathlive@0.98.6 preinstall\n> x\n> esbuild@0.20.0 postinstall\n> node install.js\nnpm ERR! code 1\nnpm ERR! command failed';
  assert.strictEqual(scriptRadiceFallito(dipendenza, { gestore: 'npm', nomeRadice: 'mathlive' }), false);
  assert.strictEqual(scriptRadiceFallito('> @swc/core@1.3.0 postinstall\n> node x\nnpm error code 1\nnpm error command failed', { gestore: 'npm', nomeRadice: '@swc/core' }), true);
  assert.strictEqual(scriptRadiceFallito(mathlive, { gestore: 'npm', nomeRadice: null }), false);
});
test('scriptRadiceFallito yarn: fallimento dopo "Building fresh packages" senza percorso di node_modules (stream-chat)', () => {
  const stream = '[4/4] Building fresh packages...\n$ husky install && yarn run build\n$ rm -rf dist && mkdir -p dist/assets && yarn types\nerror Command failed with exit code 1.\ninfo Visit https://yarnpkg.com/en/docs/cli/run for documentation about this command.\nerror Command failed with exit code 1.';
  assert.strictEqual(scriptRadiceFallito(stream, { gestore: 'yarn' }), true);
  const dip = '[4/4] Building fresh packages...\nerror C:\\repo\\node_modules\\sharp: Command failed.\nerror Command failed with exit code 1.';
  assert.strictEqual(scriptRadiceFallito(dip, { gestore: 'yarn' }), false);
  assert.strictEqual(scriptRadiceFallito('error Your lockfile needs to be updated, but yarn was run with `--frozen-lockfile`.', { gestore: 'yarn' }), false);
});
test('scriptRadiceFallito pnpm: il punto indica la radice (dotcom-rendering), i percorsi no (node-pty)', () => {
  assert.strictEqual(scriptRadiceFallito('. postinstall$ ./scripts/postinstall.sh\n. postinstall: "." non è riconosciuto come comando\n. postinstall: Failed\n ELIFECYCLE  Command failed', { gestore: 'pnpm' }), true);
  assert.strictEqual(scriptRadiceFallito('.../node-pty@1.0.0/node_modules/node-pty install: gyp ERR! not ok\n.../node-pty@1.0.0/node_modules/node-pty install: Failed', { gestore: 'pnpm' }), false);
});
test('il log di un comando si chiude con codice di uscita e durata, anche senza output', async () => {
  const f = path.join(os.tmpdir(), `log-uscita-${process.pid}.txt`);
  fs.rmSync(f, { force: true });
  const r = await esegui(`"${process.execPath}" -e "process.exit(3)"`, { log: f, timeoutMs: 20000 });
  assert.strictEqual(r.codice, 3);
  assert.match(fs.readFileSync(f, 'utf8'), /\[fine comando: codice=3 scaduto=false durata=\d+s\]/);
  fs.rmSync(f, { force: true });
});

// ---- screening: un candidato senza ispezione non e un candidato escluso
const { completaIspezioni, leggiIspezione } = require('../src/screening.cjs');
const { ordina } = require('../src/classifica.cjs');
const { slug } = require('../src/ispezione.cjs');

test('completaIspezioni: risultati validi riusati, mancanti rifatti, irriducibili non_valutato', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scr-'));
  const scrivi = (progetto, contenuto) => {
    const d = path.join(dir, slug(progetto));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'ispezione.json'), contenuto);
  };
  const cand = (p) => ({ progetto: p, commit: 'abc' });
  scrivi('a/valido', JSON.stringify({ progetto: 'a/valido', commit: 'abc', classe: 'facile', motivi: [] }));
  scrivi('b/troncato', '{"progetto": "b/troncato", "comm'); // scrittura a meta
  scrivi('c/altro-commit', JSON.stringify({ progetto: 'c/altro-commit', commit: 'zzz', classe: 'facile', motivi: [] }));
  const chiamate = [];
  const rifai = (c) => {
    chiamate.push(c.progetto);
    if (c.progetto === 'e/impossibile') throw new Error('rete assente');
    return { progetto: c.progetto, commit: c.commit, classe: 'da_provare', motivi: [] };
  };
  const r = completaIspezioni([cand('a/valido'), cand('b/troncato'), cand('c/altro-commit'), cand('d/mancante'), cand('e/impossibile')], dir, rifai);
  assert.deepStrictEqual(r.map((x) => x.classe), ['facile', 'da_provare', 'da_provare', 'da_provare', 'non_valutato']);
  assert.deepStrictEqual(chiamate, ['b/troncato', 'c/altro-commit', 'd/mancante', 'e/impossibile']); // il valido non si rifa
  assert.match(r[4].motivi[0].dettaglio, /rete assente/);
  assert.strictEqual(leggiIspezione(dir, cand('b/troncato')), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('ordina: non_valutato dopo escluso', () => {
  const l = ordina([{ progetto: 'n', classe: 'non_valutato', punteggio: 0 }, { progetto: 'e', classe: 'escluso', punteggio: 0 }, { progetto: 'f', classe: 'facile', punteggio: 50 }]);
  assert.deepStrictEqual(l.map((x) => x.progetto), ['f', 'e', 'n']);
});

const { nomiPacchettiSuperiori, comandoLockfileAggiornato, causaDaLog: causaLog } = require('../src/processi.cjs');
test('nomiPacchettiSuperiori: dal pacchetto di installazione fino alla radice del repository', () => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'replay-nomi-'));
  fs.mkdirSync(path.join(tmp, 'e2e'));
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'openmct' }));
  fs.writeFileSync(path.join(tmp, 'e2e', 'package.json'), JSON.stringify({ name: 'openmct-e2e' }));
  assert.deepStrictEqual(nomiPacchettiSuperiori(path.join(tmp, 'e2e'), tmp), ['openmct-e2e', 'openmct']);
  assert.deepStrictEqual(nomiPacchettiSuperiori(tmp, tmp), ['openmct']);
  fs.rmSync(path.join(tmp, 'e2e', 'package.json'));
  assert.deepStrictEqual(nomiPacchettiSuperiori(path.join(tmp, 'e2e'), tmp), ['openmct'], 'package.json assente: si salta');
});
test('scriptRadiceFallito npm: accetta un elenco di nomi (openmct: script della radice, installazione da e2e)', () => {
  const log = '> openmct@4.0.0-next prepare\n> npm run build:prod && npx tsc\nsh: 1: webpack: not found\nnpm ERR! code 127\nnpm ERR! command failed\n';
  assert.strictEqual(scriptRadiceFallito(log, { gestore: 'npm', nomeRadice: 'openmct-e2e' }), false, 'solo il nome della cartella: non basta (era un difetto trovato)');
  assert.strictEqual(scriptRadiceFallito(log, { gestore: 'npm', nomeRadice: ['openmct-e2e', 'openmct'] }), true);
  assert.strictEqual(scriptRadiceFallito(log, { gestore: 'npm', nomeRadice: [] }), false);
  assert.strictEqual(scriptRadiceFallito(log.replace('openmct@', '@swc/core@'), { gestore: 'npm', nomeRadice: ['openmct-e2e', 'openmct'] }), false, 'script di una dipendenza: no');
});
test('comandoLockfileAggiornato: npm ci, yarn e pnpm senza obbligo di lockfile; Yarn moderno e ricette no', () => {
  assert.strictEqual(comandoLockfileAggiornato('npm ci --no-audit --no-fund --loglevel=error --foreground-scripts'), 'npm install --no-audit --no-fund --loglevel=error --foreground-scripts');
  assert.strictEqual(comandoLockfileAggiornato('yarn install --frozen-lockfile --non-interactive --network-timeout 300000'), 'yarn install --non-interactive --network-timeout 300000');
  assert.strictEqual(comandoLockfileAggiornato('npx --yes yarn@1.22.22 install --frozen-lockfile --non-interactive'), 'npx --yes yarn@1.22.22 install --non-interactive');
  assert.strictEqual(comandoLockfileAggiornato('npx --yes pnpm@8 install --frozen-lockfile'), 'npx --yes pnpm@8 install --no-frozen-lockfile');
  assert.strictEqual(comandoLockfileAggiornato('yarn install --immutable'), null);
  assert.strictEqual(comandoLockfileAggiornato(''), null);
});
test('causaDaLog: i due log reali di lockfile non allineato del 13 novembre (Magick con npm, bemuse con yarn)', () => {
  assert.strictEqual(causaLog('npm ERR! code EUSAGE\nnpm ERR! `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.\nnpm ERR! Missing: micromatch@4.0.8 from lock file'), 'lockfile_non_coerente');
  assert.strictEqual(causaLog('error Your lockfile needs to be updated, but yarn was run with `--frozen-lockfile`.'), 'lockfile_non_coerente');
});

const { rimuoviNodeModules } = require('../src/processi.cjs');
test('rimuoviNodeModules: toglie tutte le node_modules (anche annidate) e non tocca .git ne il resto', () => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'replay-nm-'));
  for (const d of ['node_modules/a', 'packages/x/node_modules/b', 'packages/x/src', '.git/node_modules']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'packages/x/src/file.js'), '1');
  assert.strictEqual(rimuoviNodeModules(tmp), 2);
  assert.ok(!fs.existsSync(path.join(tmp, 'node_modules')) && !fs.existsSync(path.join(tmp, 'packages/x/node_modules')));
  assert.ok(fs.existsSync(path.join(tmp, 'packages/x/src/file.js')) && fs.existsSync(path.join(tmp, '.git/node_modules')));
  assert.strictEqual(rimuoviNodeModules(path.join(tmp, 'non-esiste')), 0);
});
