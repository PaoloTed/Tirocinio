'use strict';
// Controlli sul pacchetto distribuito: file vuoti o incoerenti tra versione, Dockerfile, script e istruzioni.
// (Una versione precedente e uscita con il Dockerfile vuoto e nessun test lo avrebbe notato.)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { VERSIONE } = require('../src/versione.cjs');

const radice = path.join(__dirname, '..');
const leggi = (p) => fs.readFileSync(path.join(radice, p), 'utf8');
const esiste = (p) => fs.existsSync(path.join(radice, p));

test('nessun file del pacchetto (fuori da test e dati) e vuoto', () => {
  const vuoti = [];
  const visita = (d) => {
    for (const e of fs.readdirSync(path.join(radice, d), { withFileTypes: true })) {
      const rel = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'risultati') visita(rel); } else if (fs.statSync(path.join(radice, rel)).size === 0) vuoti.push(rel);
    }
  };
  visita('.');
  assert.deepStrictEqual(vuoti, []);
});

test('Dockerfile: non vuoto, istruzioni attese e sintassi di base (righe di continuazione comprese)', () => {
  const d = leggi('docker/Dockerfile');
  assert.ok(d.length > 800, 'Dockerfile troppo corto');
  for (const atteso of ['ARG BASE=', 'FROM ${BASE}', 'playwright@1.41.2 install-deps chromium', 'xauth rsync zip libwayland-client0', 'playwright@1.49.1 install-deps chromium', 'xvfb-run -a -s', '/opt/node18', 'PLAYWRIGHT_BROWSERS_PATH=/dati/browser', 'E2EREPLAY_DOCKER=1', 'WORKDIR /app']) {
    assert.ok(d.includes(atteso), `manca: ${atteso}`);
  }
  // unisce le righe di continuazione e controlla che ogni istruzione cominci con una parola chiave valida
  const istruzioni = d.replace(/\\\n/g, ' ').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const valide = new Set(['FROM', 'ARG', 'RUN', 'ENV', 'WORKDIR', 'COPY', 'CMD', 'ENTRYPOINT', 'LABEL', 'USER']);
  for (const i of istruzioni) assert.ok(valide.has(i.split(/\s+/)[0]), `istruzione non valida: ${i.slice(0, 60)}`);
  assert.ok(istruzioni[0].startsWith('ARG') || istruzioni[0].startsWith('FROM'), 'la prima istruzione deve essere ARG o FROM');
  assert.ok(d.split('\n')[0].includes(VERSIONE), `la prima riga del Dockerfile deve citare la versione ${VERSIONE}`);
});

test('versione: package.json, versione.cjs e script coincidono; il nome dell\'immagine si ricava da package.json', () => {
  const pk = JSON.parse(leggi('package.json'));
  assert.strictEqual(pk.name, 'e2ereplay');
  assert.strictEqual(pk.version, VERSIONE, `package.json ${pk.version} non coincide con ${VERSIONE}`);
  assert.match(pk.scripts.test, /node --test/);
  assert.deepStrictEqual(Object.keys(pk.dependencies || {}), [], 'nessuna dipendenza da installare');
  const ps = leggi('E2EReplay.ps1');
  assert.match(ps, /package\.json/, 'la versione si legge da package.json');
  assert.ok(ps.includes('e2ereplay:$versione'), 'etichetta dell\'immagine derivata dalla versione');
  assert.deepStrictEqual([...ps.matchAll(/e2ereplay:(\d+\.\d+[\w.\-]*)/g)].map((m) => m[1]), [], 'nessuna versione scritta a mano nell\'etichetta');
  assert.match(require('../src/versione.cjs').DATA, /^\d{4}-\d{2}-\d{2}$/);
});

test('configurazione.json e dati/ricette.json sono JSON validi e non vuoti; un solo file di configurazione', () => {
  const c = JSON.parse(leggi('configurazione.json'));
  assert.ok(Object.keys(c).length > 3);
  assert.strictEqual(c.base, '/dati');
  assert.strictEqual(c.budget.massimoVersioni, 20, 'valore di riferimento del protocollo: fino a 20 versioni');
  assert.ok(Object.keys(JSON.parse(leggi('dati/ricette.json')).ricette).length >= 4);
  assert.ok(!esiste('configurazione.docker.json'), 'la configurazione Docker e stata unita in configurazione.json');
});

test('struttura del pacchetto 1.0.0: un solo punto di avvio, documenti e storico al loro posto, file vecchi tolti', () => {
  for (const f of ['E2EReplay.cmd', 'E2EReplay.ps1', 'e2ereplay.cjs', 'README.md', 'PROTOCOLLO.md', 'configurazione.json', 'docker/Dockerfile', 'docs/CHANGELOG.md',
    'dati/PROVENIENZA.md', 'dati/provenienza/query_e2egit.sql', 'dati/applicazioni_eseguibili.json', 'src/percorsi.cjs', 'src/html.cjs', 'src/cmd-finestre.cjs', 'strumenti/Prova-Ricetta.ps1', 'strumenti/Ciclo-Compose.ps1', 'strumenti/Prova-Gruppo.ps1', 'strumenti/Campagna-Finale.ps1', 'strumenti/Campagna-Docker.ps1', 'docs/candidati_docker.csv']) {
    assert.ok(esiste(f), `manca ${f}`);
  }
  for (const f of ['lancia', 'Lancia-Ultimo.ps1', 'Docker-Facile.ps1', 'Facile.ps1', 'facile.cjs', 'finestre.cjs', 'LEGGIMI.md', 'LEGGIMI_KIT.md', 'CHANGELOG.md', 'docker/Dockerfile.facile', 'Avvia.ps1', 'legacy', 'calibra.cjs', 'src/shell.cjs']) {
    assert.ok(!esiste(f), `${f} non deve piu esserci`);
  }
  assert.ok(leggi('README.md').split('\n').length < 90, 'README.md deve restare breve: lo storico sta in docs/CHANGELOG.md');
  assert.ok(require('../src/versione.cjs').NOVITA.length < 400, 'NOVITA non e un elenco: lo storico sta in docs/CHANGELOG.md');
  assert.ok(leggi('docs/CHANGELOG.md').includes(`Novita della ${VERSIONE}`), 'il CHANGELOG ha la sezione della versione corrente');
});

test('script di avvio: ASCII puro (PowerShell 5.1 legge i file senza BOM come ANSI), .cmd con fine riga Windows, nessun rimando ai vecchi nomi', () => {
  for (const f of ['E2EReplay.ps1', 'E2EReplay.cmd', 'strumenti/Prova-Ricetta.ps1', 'strumenti/Ciclo-Compose.ps1', 'strumenti/Prova-Gruppo.ps1', 'strumenti/Campagna-Finale.ps1', 'strumenti/Campagna-Docker.ps1']) {
    const buf = fs.readFileSync(path.join(radice, f));
    const fuori = [...buf].findIndex((b) => b > 127);
    assert.strictEqual(fuori, -1, `${f}: carattere non ASCII alla posizione ${fuori}`);
  }
  assert.ok(/\r\n/.test(leggi('E2EReplay.cmd')) && !/[^\r]\n/.test(leggi('E2EReplay.cmd')), 'E2EReplay.cmd deve avere fine riga CRLF');
  assert.match(leggi('E2EReplay.cmd'), /-ExecutionPolicy Bypass -File "%~dp0E2EReplay\.ps1" %\*/);
  for (const f of ['E2EReplay.ps1', 'E2EReplay.cmd', 'README.md', 'PROTOCOLLO.md', 'docker/Dockerfile']) {
    assert.ok(!/Lancia-Ultimo|Docker-Facile|LEGGIMI|Facile\.ps1|Dockerfile\.facile/.test(leggi(f)), `${f}: rimando a un file che non esiste piu`);
  }
  assert.ok(!/aless|Lavori 11_11|C:\\Users/i.test(leggi('README.md') + leggi('E2EReplay.ps1') + leggi('PROTOCOLLO.md')), 'nessun percorso personale');
});

test('README: avvio con E2EReplay.cmd, prova rapida, ripresa e dati della versione precedente', () => {
  const r = leggi('README.md');
  for (const atteso of ['E2EReplay.cmd', 'Prova rapida', 'campagna -Riprendi', 'docker volume rm e2ereplay-lavoro', '-Volume facile-lavoro', 'PROTOCOLLO.md']) assert.ok(r.includes(atteso), `README: manca ${atteso}`);
});

test('PROTOCOLLO: dichiara il piano (20 versioni) e lo scarto delle quattro applicazioni a 5 versioni', () => {
  const p = leggi('PROTOCOLLO.md');
  assert.ok(/massimoVersioni: 20/.test(p) && /fino a venti versioni/.test(p), 'piano: venti versioni');
  assert.ok(/scarto dal piano/.test(p) && /ng-bootstrap, ngx-bootstrap, spacedrive e bemuse/.test(p), 'scarto dichiarato');
});

test('modo guidato e lotto eseguibili dal catalogo: nessun elenco di applicazioni scritto negli script', () => {
  const ps = leggi('E2EReplay.ps1');
  assert.ok(!/\$lotti\s*=/.test(ps), 'nessuna tabella di lotti con i nomi delle applicazioni');
  assert.match(ps, /ValidateSet\('', 'eseguibili'\)\]\[string\]\$Lotto/, 'unico lotto ammesso: eseguibili');
  assert.match(ps, /applicazioni_eseguibili\.json/, 'il lotto legge il catalogo');
  assert.ok(!/campione15|restanti29|recuperabili10|riprova569|linux9|restanti11/.test(ps), 'nessun riferimento ai lotti storici negli script');
  assert.match(ps, /\$p\['Lotto'\] = 'eseguibili'/, 'il menu guidato offre il lotto del catalogo');
  assert.match(ps, /ValidateSet\('', 'guidato', 'prova', 'costruisci', 'verifica', 'scegli', 'esegui', 'finestre', 'ripeti', 'controllo', 'audit', 'confronta', 'catalogo', 'campagna', 'shell'\)/);
});

test('automazione: Docker avviato e immagine costruita da sole, riepilogo aperto alla fine, ripresa dell\'ultima campagna', () => {
  const ps = leggi('E2EReplay.ps1');
  assert.match(ps, /Docker Desktop\.exe/, 'avvio automatico di Docker Desktop');
  assert.match(ps, /docker image inspect \$Immagine/, 'costruzione dell\'immagine solo se manca');
  assert.match(ps, /Costruisci-Immagine/);
  assert.match(ps, /ultimo-riepilogo\.txt/, 'apertura automatica del riepilogo');
  assert.match(ps, /IsInputRedirected/, 'nessuna apertura/attesa quando si provano gli script con input simulato');
  assert.match(ps, /'--riprendi'/, 'ripresa di una campagna interrotta');
  assert.match(ps, /\$Volume = 'e2ereplay-lavoro'/, 'volume predefinito del nuovo nome');
  assert.ok(esiste('docker/Dockerfile') && /E2EREPLAY_IMMAGINE/.test(ps));
});

test('Docker spento (1.0.1): Docker Desktop si cerca in piu percorsi, si aspetta sempre fino a 3 minuti e nel modo guidato si avvia in anticipo', () => {
  const ps = leggi('E2EReplay.ps1');
  const f = /function Assicura-Docker \{[\s\S]*?\n\}\n/.exec(ps)[0];
  assert.match(f, /Trova-DockerDesktop/, 'percorso di Docker Desktop.exe cercato, non fisso');
  assert.ok(!/Join-Path \$env:ProgramFiles 'Docker/.test(f), 'nessun percorso fisso dentro Assicura-Docker');
  // l'attesa non e piu dentro un "if esiste il file": si aspetta anche quando Docker Desktop non si trova (lo avvia la persona)
  assert.match(f, /Aspetto che Docker sia pronto/);
  assert.match(f, /\$i -lt 36/);
  assert.ok(f.indexOf('Aspetto che Docker sia pronto') > f.indexOf('} else {'), 'attesa dopo il ramo "non trovato"');
  const t = /function Trova-DockerDesktop \{[\s\S]*?\n\}\n/.exec(ps)[0];
  for (const atteso of ['ProgramFiles', 'ProgramW6432', 'LOCALAPPDATA', 'Split-Path -Parent', 'Docker Desktop.exe']) assert.ok(t.includes(atteso), `Trova-DockerDesktop: manca ${atteso}`);
  assert.match(ps, /if \(-not \$SoloMostra -and -not \[Console\]::IsInputRedirected\) \{ Avvia-DockerInAnticipo \}/, 'nel modo guidato Docker parte subito, non nei test');
});

test('-MassimoTest, immagine senza corepack, ricette di patternfly e dotcom-rendering', () => {
  const ps = leggi('E2EReplay.ps1');
  // -MassimoTest: parametro, opzione passata a e2ereplay.cjs, esclusione dai passi di ripetizione della campagna
  assert.match(ps, /\[int\]\$MassimoTest = 0/);
  assert.match(ps, /'--massimo-test'/);
  assert.match(leggi('e2ereplay.cjs'), /args\['massimo-test'\]/);
  // immagine: pnpm lo fornisce il tool con la versione del lockfile
  const df = leggi('docker/Dockerfile');
  assert.ok(df.length > 1000, 'Dockerfile non vuoto');
  assert.ok(!/corepack/.test(df.replace(/#[^\n]*/g, '')), 'nessun comando corepack: pnpm lo fornisce il tool con la versione del lockfile');
  // ricetta di patternfly: CI vuoto per attivare il webServer della configurazione
  const { caricaRicetta } = require('../src/ricette.cjs');
  assert.deepStrictEqual(caricaRicetta('patternfly/patternfly-elements').env, { CI: '' });
  assert.deepStrictEqual(caricaRicetta('guardian/dotcom-rendering').env, { TERM: 'xterm' });
});

test('nessun rimando alle versioni precedenti (56.x), al diario o al ricevimento nel codice, nei dati e nei documenti del pacchetto', () => {
  const dir = (d, ext) => fs.readdirSync(path.join(radice, d)).filter((f) => ext.test(f)).map((f) => `${d}/${f}`);
  const file = ['README.md', 'PROTOCOLLO.md', 'E2EReplay.ps1', 'E2EReplay.cmd', 'e2ereplay.cjs', 'configurazione.json', 'docker/Dockerfile', 'strumenti/Prova-Ricetta.ps1', 'strumenti/Ciclo-Compose.ps1', 'strumenti/Prova-Gruppo.ps1', 'strumenti/Campagna-Finale.ps1', 'strumenti/Campagna-Docker.ps1',
    ...dir('docs', /\.(md|csv)$/), ...dir('dati', /\.(json|md)$/).filter((f) => f !== 'dati/candidati.json'), ...dir('src', /\.cjs$/).filter((f) => f !== 'src/percorsi.cjs')];
  for (const f of file) {
    const t = leggi(f);
    assert.ok(!/\b56\.(\d+|x|<)/.test(t), `${f}: rimando a una versione precedente (56.x)`);
    assert.ok(!/\bdiario\b|\bricevimento\b/i.test(t), `${f}: rimando al diario o al ricevimento`);
  }
  // percorsi.cjs legge la numerazione delle campagne vecchie: la espressione e consentita, i commenti no
  const righeCommento = leggi('src/percorsi.cjs').split('\n').filter((r) => /^\s*\/\//.test(r)).join('\n');
  assert.ok(!/\b56\.(\d+|x|<)/.test(righeCommento), 'src/percorsi.cjs: commenti con rimandi alle versioni precedenti');
  assert.ok(!esiste('docs/ESITI_PROVE.md') && !esiste('dati/applicazioni_11.json'));
});
