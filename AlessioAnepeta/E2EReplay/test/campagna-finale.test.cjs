'use strict';
// strumenti/Campagna-Finale.ps1 (1.2.1): tutti i passi della campagna finale in un solo comando, con ripresa.
// PowerShell non e disponibile ovunque: qui si controllano testo, struttura e coerenza con i parametri degli script chiamati;
// l'esecuzione vera e provata su Windows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const radice = path.join(__dirname, '..');
const leggi = (p) => fs.readFileSync(path.join(radice, p), 'utf8');
const finale = leggi('strumenti/Campagna-Finale.ps1');
const e2e = leggi('E2EReplay.ps1');
const ciclo = leggi('strumenti/Ciclo-Compose.ps1');

// Il codice senza il commento iniziale <# ... #>
const codice = finale.replace(/<#[\s\S]*?#>/, '');

// Testo del blocco param( ... ) con le parentesi bilanciate
function blocco(testo) {
  const i = testo.indexOf('param(');
  assert.ok(i >= 0, 'param( non trovato');
  let livello = 0;
  for (let k = i + 5; k < testo.length; k++) {
    if (testo[k] === '(') livello++;
    else if (testo[k] === ')') { livello--; if (livello === 0) return testo.slice(i, k + 1); }
  }
  throw new Error('param non chiuso');
}
const nomiParametri = (testo) => new Set([...blocco(testo).matchAll(/\]\s*\$([A-Za-z]\w*)/g)].map((m) => m[1]));

// I quattro passi: { nome, tipo, parametri: [chiavi], testo }
function passi() {
  const i = codice.indexOf('$passi = @(');
  const f = codice.indexOf('function Testo-Comando');
  assert.ok(i >= 0 && f > i, '$passi non trovato');
  return codice.slice(i, f).split('[ordered]@{').slice(1).map((t) => {
    const nome = /Nome = '([^']+)'/.exec(t)[1];
    const tipo = /Tipo = '([^']+)'/.exec(t)[1];
    const gruppo = /Gruppo = '([^']+)'/.exec(t)[1];
    const p = /Parametri = @\{([^}]*)\}/.exec(t)[1];
    return { nome, tipo, gruppo, testo: p, chiavi: [...p.matchAll(/(\w+) = /g)].map((m) => m[1]) };
  });
}

test('Campagna-Finale.ps1 resta ASCII e con le graffe bilanciate', () => {
  assert.ok(!/[^\x00-\x7f]/.test(finale), 'ASCII puro');
  const senzaStringhe = codice.replace(/'[^'\n]*'/g, "''").replace(/"[^"\n]*"/g, '""');
  const aperte = (senzaStringhe.match(/\{/g) || []).length;
  const chiuse = (senzaStringhe.match(/\}/g) || []).length;
  assert.strictEqual(aperte, chiuse, `graffe: ${aperte} aperte, ${chiuse} chiuse`);
  const tonde = (s, c) => (s.match(new RegExp(`\\${c}`, 'g')) || []).length;
  assert.strictEqual(tonde(senzaStringhe, '('), tonde(senzaStringhe, ')'), 'parentesi tonde bilanciate');
});

test('sei passi nell\'ordine lotto, ng-bootstrap, ngx-bootstrap, flipt, graphweaver, documenso; sono campagne tranne flipt, che e un ciclo', () => {
  const p = passi();
  assert.deepStrictEqual(p.map((x) => x.nome), ['lotto', 'ng-bootstrap', 'ngx-bootstrap', 'flipt', 'graphweaver', 'documenso']);
  assert.deepStrictEqual(p.map((x) => x.tipo), ['campagna', 'campagna', 'campagna', 'ciclo', 'campagna', 'campagna']);
  assert.deepStrictEqual(p.map((x) => x.gruppo), ['lotto', 'grandi', 'grandi', 'flipt', 'graphweaver', 'documenso']);
  const salta = /\[ValidateSet\(([^)]*)\)\]\[string\[\]\]\$Salta/.exec(finale)[1];
  for (const g of ['lotto', 'grandi', 'flipt', 'graphweaver', 'documenso']) assert.ok(salta.includes(`'${g}'`), `-Salta ${g}`);
});

test('graphweaver (1.2.14, dati del 26 novembre): passo a parte con -Classi escluso, ricetta e candidato esistenti, passo prima di documenso', () => {
  const g = passi().find((x) => x.nome === 'graphweaver');
  assert.deepStrictEqual(g.chiavi.sort(), ['Classi', 'NonAprire', 'Ore', 'Solo', 'Versioni']);
  assert.ok(/Solo = @\('exogee-technology\/graphweaver'\)/.test(g.testo));
  // la classe "escluso" (app_non_avviabile_da_qui) e ammessa solo con -Classi: senza, il passo non farebbe nulla
  assert.ok(/Classi = 'facile,da_provare,escluso'/.test(g.testo));
  assert.ok(/Versioni = \$Versioni\b/.test(g.testo) && /Ore = \$OreGraphweaver\b/.test(g.testo) && /NonAprire = \$true/.test(g.testo));
  assert.match(finale, /\[double\]\$OreGraphweaver = (\d+)/);
  // la ricetta e il candidato esistono
  const ricette = JSON.parse(leggi('dati/ricette.json')).ricette;
  assert.ok(ricette['exogee-technology/graphweaver'], 'ricetta di graphweaver');
  assert.ok(leggi('dati/candidati.json').includes('"exogee-technology/graphweaver"'), 'graphweaver tra i candidati del dataset');
  // viene dopo i primi quattro: un lancio concluso con quei quattro passi si completa con -Riprendi (graphweaver e poi documenso)
  const p = passi();
  assert.deepStrictEqual(p.slice(0, 5).map((x) => x.nome), ['lotto', 'ng-bootstrap', 'ngx-bootstrap', 'flipt', 'graphweaver']);
  // il testo dei comandi mette tra apici i valori con la virgola (altrimenti PowerShell li legge come elenco)
  assert.ok(codice.includes("elseif ($v -is [string] -and $v -match ',') { $parti += \"-$k '$v'\" }"));
});

test('documenso (1.2.14, dati del 10 dicembre): passo a parte con -Classi escluso, ricetta, candidato e server di posta esistenti, ultimo passo', () => {
  const d = passi().find((x) => x.nome === 'documenso');
  assert.deepStrictEqual(d.chiavi.sort(), ['Classi', 'NonAprire', 'Ore', 'Solo', 'Versioni']);
  assert.ok(/Solo = @\('documenso\/documenso'\)/.test(d.testo));
  assert.ok(/Classi = 'facile,da_provare,escluso'/.test(d.testo));
  assert.ok(/Versioni = \$Versioni\b/.test(d.testo) && /Ore = \$OreDocumenso\b/.test(d.testo) && /NonAprire = \$true/.test(d.testo));
  assert.match(finale, /\[double\]\$OreDocumenso = (\d+)/);
  const ricette = JSON.parse(leggi('dati/ricette.json')).ricette;
  const r = ricette['documenso/documenso'];
  assert.ok(r, 'ricetta di documenso');
  assert.ok(leggi('dati/candidati.json').includes('"documenso/documenso"'), 'documenso tra i candidati del dataset');
  // il server non lo avvia la ricetta: nell'immagine liberaPorte e attivo e il motore termina i processi in ascolto sulla porta della configurazione (3000) prima della suite
  // (visto il 10 dicembre in una cartella Debian 12: tutti i test fallivano con ERR_CONNECTION_REFUSED). La ricetta riattiva il webServer commentato, cosi lo avvia Playwright.
  assert.ok(!r.prima.some((c) => /setsid nohup npm run start/.test(c)), 'un server avviato dalla ricetta viene terminato prima della suite');
  const patch = r.prima.find((c) => /webServer/.test(c));
  assert.ok(patch && /packages\/app-tests\/playwright\.config\.ts/.test(patch) && /grep -q '\^  webServer: \{'/.test(patch), 'riattiva il webServer e controlla che sia attivo');
  // il finto server di posta parte con setsid (lo strumento chiude il gruppo di processi a fine comando) ed e l'ultimo comando
  const avvio = r.prima[r.prima.length - 1];
  assert.ok(/setsid nohup node \/app\/dati\/smtp-sink\.cjs/.test(avvio), 'avvio del server di posta');
  // pgrep/pkill -f troverebbero la shell del comando (la riga contiene il percorso smtp-sink.cjs): la posta non partiva (prova sul PC del 10 dicembre, 14 test in timeout)
  assert.ok(!/p(grep|kill) -f/.test(avvio) && /net'\)\.connect\(2500/.test(avvio), 'controllo della posta con una connessione alla porta, non con pgrep');
  assert.ok(fs.existsSync(path.join(radice, 'dati', 'smtp-sink.cjs')), 'dati/smtp-sink.cjs');
  assert.strictEqual(r.config, 'packages/app-tests/playwright.config.ts');
  // e l'ultimo passo
  const p = passi();
  assert.strictEqual(p[p.length - 1].nome, 'documenso');
});

test('documenso: il comando che riattiva il webServer funziona sulla configurazione del repository e si puo ripetere', { skip: process.platform === 'win32' }, () => {
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const ricette = JSON.parse(leggi('dati/ricette.json')).ricette;
  const patch = ricette['documenso/documenso'].prima.find((c) => /webServer/.test(c));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2ereplay-pw-'));
  try {
    fs.mkdirSync(path.join(dir, 'packages', 'app-tests'), { recursive: true });
    const cfg = path.join(dir, 'packages', 'app-tests', 'playwright.config.ts');
    fs.writeFileSync(cfg, [
      'export default defineConfig({',
      '  projects: [],',
      '',
      '  /* Run your local dev server before starting the tests */',
      '  // webServer: {',
      "  //   command: 'npm run start',",
      "  //   url: 'http://127.0.0.1:3000',",
      '  //   reuseExistingServer: !process.env.CI,',
      '  // },',
      '});',
      ''
    ].join('\n'));
    for (let i = 0; i < 2; i++) {
      const r = spawnSync('sh', ['-c', patch], { cwd: dir, encoding: 'utf8' });
      assert.strictEqual(r.status, 0, `esecuzione ${i + 1}: ${r.stderr}`);
    }
    const testo = fs.readFileSync(cfg, 'utf8');
    assert.match(testo, /^  webServer: \{$/m);
    assert.match(testo, /command: "npm run start -w @documenso\/web", cwd: "\.\.\/\.\.", timeout: 180000,/);
    assert.match(testo, /reuseExistingServer: false,/);
    assert.ok(!/\/\/ webServer/.test(testo));
    // senza il blocco il comando deve fallire (la storia si ferma e il motivo resta scritto), non passare in silenzio
    fs.writeFileSync(cfg, 'export default defineConfig({});\n');
    assert.notStrictEqual(spawnSync('sh', ['-c', patch], { cwd: dir }).status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('i parametri delle campagne esistono davvero in E2EReplay.ps1 e quelli del ciclo in Ciclo-Compose.ps1', () => {
  const dichiarati = nomiParametri(e2e);
  const dichiaratiCiclo = nomiParametri(ciclo);
  assert.ok(dichiarati.has('MassimoTest') && dichiaratiCiclo.has('Tocca'), 'lettura dei parametri riuscita');
  for (const x of passi()) {
    const ok = x.tipo === 'ciclo' ? dichiaratiCiclo : dichiarati;
    for (const k of x.chiavi) assert.ok(ok.has(k), `${x.nome}: il parametro -${k} non esiste nello script chiamato`);
  }
  // anche quelli aggiunti alla ripresa
  assert.ok(dichiarati.has('Riprendi') && dichiaratiCiclo.has('Riprendi'));
  // e gli script chiamati sono quelli veri
  assert.ok(codice.includes("$e2e = Join-Path $radice 'E2EReplay.ps1'") && codice.includes("Join-Path $PSScriptRoot 'Ciclo-Compose.ps1'"));
  assert.ok(codice.includes("& $e2e 'campagna' @h") && codice.includes('& $ciclo @h'));
});

test('il lotto e il comando chiesto: campagna -Lotto eseguibili -Versioni 20; le campagne non aprono pagine', () => {
  const [lotto, ng, ngx] = passi();
  assert.ok(/Lotto = 'eseguibili'/.test(lotto.testo) && /Versioni = \$Versioni\b/.test(lotto.testo));
  assert.match(finale, /\[int\]\$Versioni = 20/);
  for (const x of [lotto, ng, ngx]) assert.ok(/NonAprire = \$true/.test(x.testo), `${x.nome}: -NonAprire`);
});

test('ng-bootstrap e ngx-bootstrap: nel catalogo, limite di esecuzioni alzato oltre le loro suite, tempo per applicazione alzato', () => {
  const catalogo = JSON.parse(leggi('dati/applicazioni_eseguibili.json'));
  const nomi = JSON.stringify(catalogo);
  const [, ng, ngx] = passi();
  assert.ok(/Solo = @\('ng-bootstrap\/ng-bootstrap'\)/.test(ng.testo) && /Solo = @\('valor-software\/ngx-bootstrap'\)/.test(ngx.testo));
  for (const n of ['ng-bootstrap/ng-bootstrap', 'valor-software/ngx-bootstrap']) assert.ok(nomi.includes(`"${n}"`), `${n} nel catalogo`);
  for (const x of [ng, ngx]) {
    assert.ok(/MassimoTest = 210/.test(x.testo), 'MassimoTest 210 (le suite hanno 186 e 168 esecuzioni)');
    assert.ok(/AppMin = \$AppMinGrandi/.test(x.testo) && /Versioni = \$VersioniGrandi/.test(x.testo) && /Ore = \$OreGrandi/.test(x.testo));
  }
  assert.match(finale, /\[int\]\$AppMinGrandi = (\d+)/);
  assert.ok(Number(/\$AppMinGrandi = (\d+)/.exec(finale)[1]) > 30, 'oltre i 30 minuti del piano');
});

test('flipt: gli stessi valori della prima esecuzione (commit, servizio, porta, storia scelta per percorso, variabile dei token)', () => {
  const f = passi().find((x) => x.nome === 'flipt');
  assert.deepStrictEqual(f.chiavi.sort(), ['Ambiente', 'Commit', 'Porta', 'Repo', 'Servizio', 'Tocca', 'Versioni']);
  // lo stesso comando scritto nell'intestazione di Ciclo-Compose.ps1
  const esempio = /\.\\strumenti\\Ciclo-Compose\.ps1 -Repo (\S+) -Commit (\w+) -Servizio (\S+) -Porta (\d+) -Versioni (\d+) -Tocca (\S+) -Ambiente (\S+)/.exec(ciclo);
  assert.ok(esempio, 'esempio flipt in Ciclo-Compose.ps1');
  const [, repo, commit, servizio, porta, versioni, tocca, ambiente] = esempio;
  assert.ok(f.testo.includes(`Repo = '${repo}'`));
  assert.ok(f.testo.includes(`Commit = '${commit}'`));
  assert.ok(f.testo.includes(`Servizio = '${servizio}'`));
  assert.ok(f.testo.includes(`Porta = ${porta}`));
  assert.ok(f.testo.includes(`Tocca = @('${tocca}')`));
  assert.ok(f.testo.includes(`Ambiente = @('${ambiente}')`));
  assert.match(finale, new RegExp(`\\[int\\]\\$VersioniFlipt = ${versioni}\\b`));
  // lo stesso commit e nell'elenco dei candidati
  assert.ok(leggi('docs/candidati_docker.csv').includes(`flipt-io/flipt,${commit},`), 'commit di flipt nei candidati');
});

test('stato in testo semplice (non JSON: PowerShell 7 trasforma le stringhe che sembrano date), una riga per evento', () => {
  assert.ok(codice.includes("'campagna-finale-stato.txt'"));
  const senzaCommenti = codice.split('\n').filter((r) => !/^\s*#/.test(r)).join('\n');
  assert.strictEqual((senzaCommenti.match(/ConvertFrom-Json/g) || []).length, 1, 'ConvertFrom-Json solo per package.json');
  assert.ok(/ConvertFrom-Json\)\.version/.test(senzaCommenti), 'solo per leggere la versione');
  assert.ok(codice.includes('"inizio;$($stato.inizio);$versione"'), 'riga inizio');
  assert.ok(codice.includes('"$($p.Nome);iniziato;$(Ultima-Campagna)"') && codice.includes('"$($p.Nome);fatto;"'), 'righe iniziato e fatto');
  assert.ok(/Add-Content[^\n]*-Encoding ASCII/.test(codice) && /Set-Content[^\n]*-Encoding ASCII/.test(codice), 'file di stato ASCII');
  // inizio in UTC, nello stesso formato del nome delle campagne
  assert.ok(codice.includes("$formato = 'yyyyMMdd-HHmmss'") && codice.includes('[DateTime]::UtcNow.ToString($formato'));
});

test('ripresa: salta i passi fatti, riprende quello interrotto, il ciclo sempre, una campagna solo se ne e comparsa una nuova', () => {
  assert.ok(codice.includes("$s.stato -eq 'fatto'"), 'passo fatto saltato');
  assert.ok(/if \(\$p\.Tipo -eq 'ciclo' -or \(Ultima-Campagna\) -ne \$s\.prima\) \{ \$h\['Riprendi'\] = \$true \}/.test(codice), 'regola di ripresa');
  // senza -Riprendi un lancio non concluso non si sovrascrive per sbaglio
  assert.ok(codice.includes('-Riprendi lo continua; -Nuovo lo butta'));
  assert.ok(/if \(\$Riprendi\) \{\s*if \(\$stato\.inizio -eq ''\) \{ throw/.test(codice), 'senza stato non si riprende');
  // Ultima-Campagna guarda solo le cartelle replay-: le facile-* copiate dopo non la ingannano
  assert.ok(/Ultima-Campagna \{[^}]*-Filter 'replay-\*'/.test(codice));
});

test('il passo che fallisce non ferma gli altri e resta da riprendere; gli esiti si stampano sempre', () => {
  assert.ok(/\} catch \{\s*Write-Host "!! \$\(\$p\.Nome\): errore/.test(codice));
  assert.ok(codice.includes('si riprende con -Riprendi'));
  assert.ok(/\} finally \{[\s\S]*Esiti[\s\S]*Stop-Transcript/.test(codice));
  // Start-Transcript e protetto (non c'e in ogni host)
  assert.ok(/try \{ Start-Transcript[^\n]*\} catch \{ \}/.test(codice));
});

test('riepilogo finale solo sulle campagne di questo lancio: elenco esplicito, mai "tutte" o "ultima"', () => {
  assert.ok(codice.includes("& $e2e 'finestre' -Campagna $nomi -NonAprire"));
  assert.ok(codice.includes("^replay-(\\d{8}-\\d{6})$"), 'nome della campagna con data e ora');
  assert.ok(codice.includes('AddMinutes(-2)'), 'margine per gli orologi');
  assert.ok(codice.includes('[string]::CompareOrdinal($Matches[1], $soglia) -ge 0'), 'solo le campagne dopo l\'inizio');
  // nessun comando del codice usa tutte/ultima come campagna
  assert.ok(!/-Campagna\s+['"]?(tutte|ultima)/.test(codice), 'niente -Campagna tutte/ultima nel codice');
  // l'ordine alfabetico dei nomi e l'ordine cronologico: il confronto per stringhe e corretto
  assert.ok('20261115-091500' < '20261115-101500' && '20261115-235959' < '20261116-000001');
});

test('-SoloMostra stampa i comandi e basta: prima di cartelle, stato e trascrizione, e termina con return', () => {
  const i = codice.indexOf('if ($SoloMostra) {');
  const fine = codice.indexOf('New-Item -ItemType Directory');
  assert.ok(i >= 0 && fine > i);
  const corpo = codice.slice(i, fine);
  assert.ok(/\n\s*return\s*\n\}/.test(corpo), 'return alla fine del blocco');
  for (const vietato of ['Set-Content', 'Add-Content', 'Start-Transcript', "& $e2e", '& $ciclo']) assert.ok(!corpo.includes(vietato), `${vietato} non nel blocco SoloMostra`);
  assert.ok(codice.indexOf('Start-Transcript') > fine && codice.indexOf('Set-Content') > fine);
});

test('le opzioni dichiarate nell\'intestazione e nella guida esistono', () => {
  const dichiarati = nomiParametri(finale);
  for (const o of ['OreLotto', 'Versioni', 'VersioniGrandi', 'OreGrandi', 'AppMinGrandi', 'VersioniFlipt', 'OreGraphweaver', 'OreDocumenso', 'Salta', 'Riprendi', 'Nuovo', 'SoloMostra']) assert.ok(dichiarati.has(o), `parametro ${o}`);
  const intestazione = /<#([\s\S]*?)#>/.exec(finale)[1];
  for (const o of ['-SoloMostra', '-Riprendi', '-Nuovo', '-Salta flipt', '-VersioniGrandi 5', '-OreLotto', '-AppMinGrandi', 'graphweaver', 'documenso']) assert.ok(intestazione.includes(o), `intestazione: ${o}`);
  assert.ok(intestazione.includes('confronta -Campagna replay-NUOVA,tutte'), 'come confrontare con i dati vecchi');
});

test('Campagna-Finale.ps1 e nel pacchetto accanto agli altri strumenti', () => {
  assert.ok(fs.existsSync(path.join(radice, 'strumenti', 'Campagna-Finale.ps1')));
  assert.ok(leggi('README.md').includes('Campagna-Finale.ps1'), 'README');
});
