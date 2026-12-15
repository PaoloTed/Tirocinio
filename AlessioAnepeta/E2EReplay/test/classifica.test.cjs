'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { classifica, ordina, soddisfaMajor, leggiConfig } = require('../src/classifica.cjs');

// Costruisce un candidato sintetico: files = elenco percorsi, contenuti = mappa percorso -> testo.
function cand(files, contenuti = {}) {
  return classifica({ progetto: 'x/y', files, leggi: (p) => contenuti[p] ?? null, nodeMajor: 20 });
}
const CFG_WS = "export default { webServer: { command: 'npm run dev', url: 'http://localhost:3000' }, use: { baseURL: 'http://localhost:3000' } };";
const PKG = JSON.stringify({ scripts: { start: 'vite', dev: 'vite' }, devDependencies: { '@playwright/test': '1' } });
const BASE = ['package.json', 'package-lock.json', 'playwright.config.ts', 'e2e/a.spec.ts'];

test('app semplice alla radice con webServer: facile', () => {
  const r = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(r.classe, 'facile');
  assert.strictEqual(r.piano.avvio, 'webServer');
  assert.strictEqual(r.piano.gestore, 'npm');
});

test('config in sottocartella con package.json e lockfile propri: facile', () => {
  const f = ['ui/package.json', 'ui/package-lock.json', 'ui/playwright.config.js', 'package.json'];
  const r = cand(f, { 'ui/playwright.config.js': CFG_WS, 'ui/package.json': PKG });
  assert.strictEqual(r.classe, 'facile');
  assert.strictEqual(r.piano.dirInstallazione, 'ui');
});

test('nessuna configurazione Playwright: escluso', () => {
  assert.strictEqual(cand(['package.json', 'package-lock.json']).motivi[0].codice, 'config_assente');
});

test('configurazioni dentro examples o fixtures non contano', () => {
  const r = cand(['package.json', 'package-lock.json', 'examples/a/playwright.config.ts', 'tests/fixtures/p/playwright.config.ts']);
  assert.strictEqual(r.motivi[0].codice, 'config_assente');
});

test('senza lockfile: escluso', () => {
  const r = cand(['package.json', 'playwright.config.ts'], { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(r.classe, 'escluso');
  assert.strictEqual(r.motivi[0].codice, 'lockfile_assente');
});

test('Yarn moderno: escluso', () => {
  const r = cand(['package.json', 'yarn.lock', '.yarnrc.yml', 'playwright.config.ts'], { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(r.motivi[0].codice, 'yarn_moderno');
});

test('Yarn classico: ammesso', () => {
  const r = cand(['package.json', 'yarn.lock', 'playwright.config.ts'], { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(r.classe, 'facile');
  assert.strictEqual(r.piano.gestore, 'yarn');
});

test('baseURL remoto nella configurazione: escluso', () => {
  const cfg = "export default { use: { baseURL: 'https://example.com' }, webServer: { command: 'npm start' } };";
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': PKG }).motivi[0].codice, 'destinazione_remota');
});

test('URL nei commenti non e destinazione remota', () => {
  const cfg = '// vedi https://playwright.dev/docs/test-configuration\n/* https://github.com/x */\n' + CFG_WS;
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': PKG }).classe, 'facile');
});

test('Electron: escluso solo se usato da configurazione o avvio, non per la sola dipendenza', () => {
  const dep = JSON.stringify({ devDependencies: { electron: '1' }, scripts: { start: 'vite' } });
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': dep }).classe, 'facile'); // caso Twine
  const cfgElectron = "import { _electron } from '@playwright/test'; export default { webServer: { command: 'npm start' } };";
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfgElectron, 'package.json': dep }).motivi[0].codice, 'desktop_electron');
  const cfgSenzaWs = "export default { use: { baseURL: 'http://localhost:3000' } };";
  const avvioElectron = JSON.stringify({ scripts: { start: 'electron .' } });
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfgSenzaWs, 'package.json': avvioElectron }).motivi[0].codice, 'desktop_electron');
});

test('webServer che richiede Docker o Python: escluso', () => {
  for (const c of ['docker compose up', 'python manage.py runserver', './gradlew bootRun']) {
    const cfg = `export default { webServer: { command: '${c}', url: 'http://localhost:8000' } };`;
    assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': PKG }).motivi[0].codice, 'comando_non_node', c);
  }
});

test('senza webServer e senza script di avvio: l\'app e altrove, escluso', () => {
  const cfg = "export default { use: { baseURL: 'http://localhost:3040' } };";
  const pkg = JSON.stringify({ scripts: { test: 'playwright test' } });
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': pkg }).motivi[0].codice, 'app_non_avviabile_da_qui');
});

test('senza webServer ma con npm start e porta nota: facile; con dev: da provare', () => {
  const cfg = "export default { use: { baseURL: 'http://localhost:3040' } };";
  let r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': JSON.stringify({ scripts: { start: 'x' } }) });
  assert.strictEqual(r.piano.avvio, 'npm_start');
  assert.strictEqual(r.classe, 'facile');
  r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': JSON.stringify({ scripts: { dev: 'x' } }) });
  assert.strictEqual(r.classe, 'da_provare');
});

test('next start senza build nello script di avvio: si pianifica la build', () => {
  const cfg = "export default { use: { baseURL: 'http://localhost:3000' } };";
  const r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': JSON.stringify({ scripts: { start: 'next start', build: 'next build' } }) });
  assert.strictEqual(r.piano.buildPrima, 'build');
  const dev = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': JSON.stringify({ scripts: { dev: 'vite', build: 'vite build' } }) });
  assert.strictEqual(dev.piano.buildPrima, null);
  const conBuild = "export default { webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:8005' } };";
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': conBuild, 'package.json': JSON.stringify({ scripts: { build: 'vite build', preview: 'vite preview' } }) }).piano.buildPrima, null);
});

test('workspace: non esclude ma diventa da provare', () => {
  const pkg = JSON.stringify({ workspaces: ['packages/*'], scripts: { start: 'x' } });
  const r = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': pkg });
  assert.strictEqual(r.classe, 'da_provare');
  assert.ok(r.motivi.some((m) => m.codice === 'monorepo_workspace'));
});

test('config in un workspace con lockfile alla radice: da provare, si installa alla radice', () => {
  const f = ['package.json', 'package-lock.json', 'packages/q/package.json', 'packages/q/playwright.config.ts'];
  const root = JSON.stringify({ workspaces: ['packages/*'] });
  const r = cand(f, { 'packages/q/playwright.config.ts': CFG_WS, 'packages/q/package.json': PKG, 'package.json': root });
  assert.strictEqual(r.classe, 'da_provare');
  assert.strictEqual(r.piano.dirInstallazione, '');
});

test('test che navigano su siti esterni (caso PWABuilder): da provare', () => {
  const f = [...BASE];
  const r = cand(f, { 'playwright.config.ts': CFG_WS, 'package.json': PKG, 'e2e/a.spec.ts': "await page.goto('https://preview.pwabuilder.com/');" });
  assert.strictEqual(r.classe, 'da_provare');
  assert.ok(r.motivi.some((m) => m.codice === 'url_remoto_nei_test'));
});

test('test che navigano su un URL esterno tenuto in una costante: da provare', () => {
  const sorg = "const url = 'https://preview.example.com/';\ntest('x', async ({ page }) => { await page.goto(url); });";
  const r = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': PKG, 'e2e/a.spec.ts': sorg });
  assert.ok(r.motivi.some((m) => m.codice === 'url_remoto_nei_test'));
});

test('Rails, wp-env e script che nascondono Docker: escluso', () => {
  for (const c of ['cd demo; bin/rails s -p 4000', 'npm run wp-env -- start', 'npm run backend']) {
    const cfg = `export default { webServer: { command: '${c}', url: 'http://localhost:4000' } };`;
    const pkg = JSON.stringify({ scripts: { start: 'x', 'wp-env': 'wp-env', backend: 'docker compose up' } });
    assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': pkg }).motivi[0].codice, 'comando_non_node', c);
  }
});

test('dev server con proxy verso un backend: da provare', () => {
  const f = [...BASE, 'vite.config.ts'];
  const r = cand(f, { 'playwright.config.ts': CFG_WS, 'package.json': PKG, 'vite.config.ts': "export default { server: { proxy: { '/api': 'http://localhost:8080' } } }" });
  assert.strictEqual(r.classe, 'da_provare');
  assert.ok(r.motivi.some((m) => m.codice === 'proxy_verso_backend'));
});

test('due configurazioni alla stessa profondita: escluso per ambiguita', () => {
  const r = cand(['package.json', 'package-lock.json', 'a/playwright.config.ts', 'b/playwright.config.ts']);
  assert.strictEqual(r.motivi[0].codice, 'config_ambigua');
});

test('SQLite dichiarato alza il punteggio ma non cambia la classe', () => {
  const senza = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  const con = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': JSON.stringify({ scripts: { start: 'x' }, dependencies: { 'better-sqlite3': '1' } }) });
  assert.deepStrictEqual(con.info.database, ['sqlite']);
  assert.ok(con.punteggio >= senza.punteggio - 5);
  assert.strictEqual(con.classe, 'facile');
});

test('ordinamento: facile, poi da provare, poi escluso; a parita punteggio', () => {
  const l = ordina([
    { progetto: 'e', classe: 'escluso', punteggio: 0 },
    { progetto: 'b', classe: 'da_provare', punteggio: 70 },
    { progetto: 'a', classe: 'facile', punteggio: 60 },
    { progetto: 'c', classe: 'facile', punteggio: 90 },
  ]);
  assert.deepStrictEqual(l.map((x) => x.progetto), ['c', 'a', 'b', 'e']);
});

test('soddisfaMajor con gli intervalli piu comuni', () => {
  assert.ok(soddisfaMajor('>=16.17.0', 20));
  assert.ok(!soddisfaMajor('>=22', 20));
  assert.ok(soddisfaMajor('^18 || ^20', 20));
  assert.ok(!soddisfaMajor('^14', 20));
  assert.ok(soddisfaMajor('>=14 <22', 20));
  assert.ok(soddisfaMajor(undefined, 20));
});

test('leggiConfig estrae comandi, porta e testDir', () => {
  const c = leggiConfig("export default { testDir: './tests', webServer: [{ command: 'npm run dev', port: 5173 }] }");
  assert.deepStrictEqual(c.comandi, ['npm run dev']);
  assert.strictEqual(c.porta, 5173);
  assert.strictEqual(c.testDir, './tests');
  assert.ok(c.webServer);
});

test('script con sintassi Unix: nota informativa, la classe non cambia (MathLive e Parallax)', () => {
  const cfg = "export default { webServer: { command: 'npm run start', url: 'http://localhost:9029' } };";
  const mathlive = JSON.stringify({ scripts: { prepare: 'bash ./scripts/build.sh production', start: 'bash ./scripts/start.sh' } });
  let r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': mathlive });
  assert.strictEqual(r.classe, 'facile');
  assert.ok(r.motivi.some((m) => m.tipo === 'info' && m.codice === 'script_unix'));
  const parallax = JSON.stringify({ scripts: { start: 'TS_NODE_PROJECT=tsconfig.json storybook dev -p 9029' } });
  r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': parallax });
  assert.ok(r.motivi.some((m) => m.codice === 'script_unix'));
  r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': JSON.stringify({ scripts: { start: 'vite --port 9029' } }) });
  assert.ok(!r.motivi.some((m) => m.codice === 'script_unix'));
});

test('engines.node: rischio solo se nessun Node disponibile lo soddisfa', () => {
  const pkg = JSON.stringify({ engines: { node: '^18.14.0' }, scripts: { start: 'vite' } });
  const leggi = (p) => ({ 'playwright.config.ts': CFG_WS, 'package.json': pkg }[p] ?? null);
  const con20 = classifica({ progetto: 'x/y', files: BASE, leggi, nodeMajors: [20] });
  assert.ok(con20.motivi.some((m) => m.codice === 'node_non_compatibile'));
  const con18 = classifica({ progetto: 'x/y', files: BASE, leggi, nodeMajors: [20, 18] });
  assert.ok(!con18.motivi.some((m) => m.codice === 'node_non_compatibile'));
  assert.strictEqual(con18.piano.engineNode, '^18.14.0');
});

test('plugin WordPress (wp-env): escluso, anche se lo script start sembra un avvio (caso Sensei)', () => {
  const cfg = "export default { use: { baseURL: 'http://localhost:8889' } };";
  const pkg = JSON.stringify({ scripts: { start: 'calypso-build --watch', 'wp-env': 'wp-env' }, devDependencies: { '@wordpress/env': '1' } });
  assert.strictEqual(cand(BASE, { 'playwright.config.ts': cfg, 'package.json': pkg }).motivi.find((m) => m.tipo === 'blocco').codice, 'wordpress_wp_env');
  const conFile = cand([...BASE, '.wp-env.json'], { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(conFile.classe, 'escluso');
});

test('1.2.10: i candidati bloccati solo perche l\'app non parte da qui hanno comunque un piano (senza avvio); gli altri blocchi no', () => {
  const pkg = JSON.stringify({ scripts: { test: 'playwright test' }, engines: { node: '>=18' } });
  // nessun webServer e nessuno script di avvio: escluso, ma il piano c'e
  const cfg = "export default { use: { baseURL: 'http://localhost:3040' } };";
  let r = cand(BASE, { 'playwright.config.ts': cfg, 'package.json': pkg });
  assert.strictEqual(r.classe, 'escluso');
  assert.strictEqual(r.punteggio, 0);
  assert.strictEqual(r.motivi.find((m) => m.tipo === 'blocco').codice, 'app_non_avviabile_da_qui');
  assert.ok(r.piano, 'il piano esiste');
  assert.strictEqual(r.piano.avvio, null, 'lo strumento non avvia nessun server');
  assert.strictEqual(r.piano.gestore, 'npm');
  assert.strictEqual(r.piano.config, 'playwright.config.ts');
  assert.strictEqual(r.piano.dirInstallazione, '');
  assert.strictEqual(r.piano.engineNode, '>=18');
  assert.strictEqual(r.piano.porta, 3040);
  assert.deepStrictEqual(r.piano.comandiWebServer, []);
  // webServer con uno strumento che non e Node: escluso, piano con avvio webServer (gira solo se il server c'e gia: reuseExistingServer)
  const conDocker = "export default { webServer: { command: 'docker compose up', url: 'http://localhost:8000', reuseExistingServer: true } };";
  r = cand(BASE, { 'playwright.config.ts': conDocker, 'package.json': PKG });
  assert.strictEqual(r.motivi.find((m) => m.tipo === 'blocco').codice, 'comando_non_node');
  assert.ok(r.piano && r.piano.avvio === 'webServer' && r.piano.comandiWebServer[0] === 'docker compose up');
  // senza configurazione, senza lockfile o con destinazione remota il piano manca ancora: non c'e nulla da eseguire
  r = cand(['package.json', 'package-lock.json'], { 'package.json': PKG });
  assert.ok(r.motivi.some((m) => m.codice === 'config_assente') && r.piano === undefined);
  r = cand(['package.json', 'playwright.config.ts'], { 'playwright.config.ts': cfg, 'package.json': pkg });
  assert.ok(r.motivi.some((m) => m.codice === 'lockfile_assente') && r.piano === undefined);
  r = cand(BASE, { 'playwright.config.ts': "export default { use: { baseURL: 'https://example.com' } };", 'package.json': pkg });
  assert.ok(r.motivi.some((m) => m.codice === 'destinazione_remota') && r.piano === undefined);
  // una classe che non e "escluso" non cambia: il piano e quello di prima
  r = cand(BASE, { 'playwright.config.ts': CFG_WS, 'package.json': PKG });
  assert.strictEqual(r.classe, 'facile');
  assert.strictEqual(r.piano.avvio, 'webServer');
});

test('1.2.10: con una classe forzata e un blocco senza piano il motore si ferma con un arresto chiaro e non con un TypeError', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.cjs'), 'utf8');
  const i = t.indexOf('if (!isp.piano) {');
  assert.ok(i > 0 && i < t.indexOf('lavoro = new Lavoro(cand, isp, ctx);'));
  assert.ok(t.slice(i, i + 500).includes("throw new Arresto('selezione'"));
});
