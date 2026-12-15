'use strict';
// Prova a gruppo (1.2.0): lo script PowerShell non si esegue qui (niente PowerShell ne Docker nell'ambiente di sviluppo):
// controlli di testo e di struttura, e le espressioni regolari della scelta della ricetta provate su alberi di file di esempio.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const radice = path.join(__dirname, '..');
const ps = fs.readFileSync(path.join(radice, 'strumenti', 'Prova-Gruppo.ps1'), 'utf8');
const righeCsv = fs.readFileSync(path.join(radice, 'docs', 'candidati_docker.csv'), 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);

function csv(riga) {
  const o = [];
  let cur = '';
  let q = false;
  for (const ch of riga) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch;
  }
  o.push(cur);
  return o;
}

test('elenco dei candidati: 86 repository con commit, priorita e motivo', () => {
  const [intest, ...righe] = righeCsv;
  assert.strictEqual(intest, 'progetto,commit,priorita,porta_test,test_gui_dataset,motivo');
  assert.strictEqual(righe.length, 86);
  const visti = new Set();
  const perPriorita = {};
  for (const r of righe) {
    const [progetto, commit, priorita, porta] = csv(r);
    assert.match(progetto, /^[\w.-]+\/[\w.-]+$/, progetto);
    assert.match(commit, /^[0-9a-f]{40}$/, `${progetto}: commit`);
    assert.ok(['0', '1', '2', '3'].includes(priorita), `${progetto}: priorita ${priorita}`);
    assert.match(porta, /^(\d+( \d+)*)?$/, `${progetto}: porte dei test`);
    assert.ok(!visti.has(progetto.toLowerCase()), `${progetto} doppio`);
    visti.add(progetto.toLowerCase());
    perPriorita[priorita] = (perPriorita[priorita] || 0) + 1;
  }
  // gia provati davvero sul PC (flipt, documenso, podkrepi) o giudicati a mano non utili: priorita 0, non si ripetono
  for (const p of ['flipt-io/flipt', 'documenso/documenso', 'podkrepi-bg/frontend']) assert.strictEqual(csv(righe.find((r) => r.startsWith(p + ',')))[2], '0', p);
  // remark42 e stato provato (1.2.10) e tolto dall'elenco: un solo test, la ricetta scelta dallo strumento non e quella E2E del progetto
  assert.ok(!righeCsv.some((r) => /remark42/i.test(r)), 'remark42 non e piu fra i candidati');
  assert.deepStrictEqual(perPriorita, { 0: 21, 1: 5, 2: 23, 3: 37 });
  assert.ok(!/[^\x00-\x7f]/.test(righeCsv.join('\n')), 'ASCII puro');
});

test('Prova-Gruppo.ps1: parametri, chiamate e pulizia attese (non eseguito in sviluppo)', () => {
  for (const p of ['$Elenco', '$Priorita', '$Solo', '$Massimo', '$OreMax', '$BuildMin', '$AttesaMin', '$Annidati', '$CopiaEsempiEnv', '$TieniCache', '$TieniCloni', '$Riprendi', '$Cartella']) assert.ok(ps.includes(p), `parametro ${p}`);
  assert.match(ps, /candidati_docker\.csv/);
  assert.match(ps, /fetch -q --depth=1 --filter=blob:none origin \$sha/, 'si scarica solo l\'albero dei file');
  assert.match(ps, /core\.autocrlf=false/, 'niente conversione dei fine riga per i file copiati nei contenitori Linux');
  assert.match(ps, /'up', '-d', '--build'/);
  assert.match(ps, /'build', '-t', \$prog\) \+ \$opzArgs \+ @\('-f', \$ric\.Dockerfile, '\.'\)/, 'Dockerfile: build dalla radice');
  assert.match(ps, /docker run -d -P --name/);
  assert.match(ps, /down -v --remove-orphans --rmi local/, 'pulizia di contenitori, volumi e immagini costruite');
  assert.match(ps, /docker builder prune -f/);
  assert.match(ps, /saltata_per_sicurezza/);
  assert.match(ps, /\$null = \$p\.Handle/, 'ExitCode con -NoNewWindow -PassThru');
  assert.match(ps, /\} catch \{\s*\n\s*\$r\.nota \+= "eccezione/, 'un repository che va in errore non ferma il gruppo');
  assert.match(ps, /Export-Csv -LiteralPath \$fileRiep -Append/, 'una riga per repository, scritta subito (si puo interrompere)');
  assert.ok(!/[^\x00-\x7f]/.test(ps), 'ASCII puro');
  const senza = ps.replace(/<#[\s\S]*?#>/g, '').replace(/'[^'\n]*'/g, "''").replace(/"[^"\n]*"/g, '""').replace(/#.*$/gm, '');
  for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.strictEqual(senza.split(a).length, senza.split(b).length, `${a}${b} bilanciate`);
  // ogni esito dichiarato nell'intestazione compare nel codice, e viceversa
  const dichiarati = [...ps.matchAll(/^\s{2}([a-z_]+(?:, [a-z_]+)*)\s{2,}\S/gm)].flatMap((m) => m[1].split(', '));
  for (const e of ['avviata_porta_test', 'avviata', 'in_esecuzione_senza_risposta', 'contenitori_usciti', 'build_fallita', 'build_timeout', 'manca_env', 'compose_solo_immagini', 'saltata_per_sicurezza', 'nessuna_ricetta_alla_radice', 'nessun_file_docker_utile', 'commit_non_raggiungibile', 'checkout_fallito', 'nessun_contenitore']) {
    assert.ok(dichiarati.includes(e), `${e} descritto nell'intestazione`);
    assert.ok(new RegExp(`'${e}'`).test(ps), `${e} assegnato nel codice`);
  }
});

test('Prova-Gruppo.ps1 (1.2.12): docker run fallito, errore di git checkout e prima riga di errore del log non si perdono piu', () => {
  // docker run che fallisce dopo una build riuscita: esito proprio, messaggio salvato (prima: build_fallita e messaggio buttato con *> $null)
  assert.match(ps, /\$esitoRun = docker run -d -P --name \$nome \$prog 2>&1/);
  assert.ok(!/docker run -d -P --name \$nome \$prog \*> \$null/.test(ps), 'il messaggio di docker run non si butta');
  assert.match(ps, /avvio-errori\.log/);
  assert.match(ps, /elseif \("\$codice" -like 'run_\*'\) \{ \$r\.esito = 'avvio_fallito' \}/);
  const dichiarati = [...ps.matchAll(/^\s{2}([a-z_]+(?:, [a-z_]+)*)\s{2,}\S/gm)].flatMap((m) => m[1].split(', '));
  assert.ok(dichiarati.includes('avvio_fallito'), 'avvio_fallito descritto nell\'intestazione');
  // checkout: il messaggio di git va nella nota
  assert.match(ps, /\$erroreCheckout = git -C \$clone .* checkout -q -f --detach FETCH_HEAD 2>&1/);
  assert.match(ps, /\$r\.nota = 'git checkout: '/);
  assert.ok(!/checkout -q -f --detach FETCH_HEAD 2>\$null/.test(ps), 'il checkout non butta piu gli errori');
  // la prima riga di errore del log si aggiunge alla nota: l'espressione si prova su righe di log vere
  const m = /function Prima-Causa[\s\S]*?-Pattern ((?:'[^']+'(?:, )?)+)/.exec(ps);
  assert.ok(m, 'Prima-Causa con i suoi criteri');
  const criteri = [...m[1].matchAll(/'([^']+)'/g)].map((x) => new RegExp(x[1]));
  const trova = (riga) => criteri.some((r) => r.test(riga)) && !/failed to solve/.test(riga);
  for (const riga of ['#7 7.508   404  Not Found [IP: 199.232.142.132 80]', '#10 0.396 Error: ERR_PNPM_UNSUPPORTED_ENGINE', '#9 1.2 E: Unable to locate package neovim', 'Err:1 http://deb.debian.org/debian buster InRelease'])
    assert.ok(trova(riga), `riconosciuta: ${riga}`);
  for (const riga of ['ERROR: failed to build: failed to solve: process "/bin/sh -c pnpm install" did not complete successfully: exit code: 1', '#10 DONE 80.8s', '1 warning found (use docker --debug to expand):'])
    assert.ok(!trova(riga), `non e una causa: ${riga}`);
  assert.match(ps, /Prima riga di errore nel log: \$causa/);
  assert.match(ps, /Prima-Causa @\(\$logErr, \$log\)/, 'si guardano sia build-errori.log sia build.log (Compose scrive il progresso su stdout)');
  assert.match(ps, /function Prima-Riga/);
  assert.match(ps, /\$errore = \$\(if \("\$codice" -like 'run_\*'\) \{ Prima-Riga \$logErr \} else \{ Ultima-Riga \$logErr \}\)/, 'per docker run la nota riporta il messaggio vero, non la riga finale "Run docker run --help"');
});

// Le espressioni di Scegli-Ricetta si leggono dallo script e si provano su alberi di file di esempio (la sintassi di queste espressioni e la stessa in .NET e in JavaScript).
function espressione(nome) {
  const m = new RegExp(`\\$${nome} = '([^']+)'`).exec(ps);
  assert.ok(m, `espressione ${nome} nello script`);
  return new RegExp(m[1]);
}
test('Scegli-Ricetta: esclude esempi e documentazione, riconosce i nomi dei file Compose e dei Dockerfile', () => {
  const esclusi = espressione('esclusi');
  for (const p of ['examples/basic/docker-compose.yml', 'docs/Dockerfile', '.devcontainer/Dockerfile', 'a/node_modules/x/Dockerfile', 'sample/docker-compose.yml', 'demo/Dockerfile']) assert.ok(esclusi.test(p), `${p} escluso`);
  for (const p of ['docker-compose.yml', 'Dockerfile', 'apps/web/Dockerfile', 'docker/compose.yaml', 'tools/docker-compose.dev.yml']) assert.ok(!esclusi.test(p), `${p} non escluso`);
  const compose = /\$compose = @\(\$buoni \| Where-Object \{ \(\$_ -split '\/'\)\[-1\] -match '([^']+)' \}\)/.exec(ps);
  assert.ok(compose, 'espressione dei Compose');
  const reCompose = new RegExp(compose[1]);
  for (const n of ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml', 'docker-compose.dev.yml', 'docker-compose-development.yml']) assert.ok(reCompose.test(n), n);
  for (const n of ['compose.json', 'docker-compose.yml.bak', 'mycompose.txt', 'Dockerfile']) assert.ok(!reCompose.test(n), n);
  const df = /\$n -match '(\^Dockerfile[^']+)'/.exec(ps);
  assert.ok(df, 'espressione dei Dockerfile');
  const reDf = new RegExp(df[1]);
  for (const n of ['Dockerfile', 'Dockerfile.dev', 'Dockerfile-prod']) assert.ok(reDf.test(n), n);
  assert.ok(!reDf.test('MyDockerfile'));
});

test('Prova-Gruppo.ps1: i file che chiedono privilegi sul PC non si eseguono', () => {
  const privilegi = [...ps.matchAll(/\$insicuro = .*$/gm)][0][0];
  assert.match(privilegi, /privileged/);
  assert.match(privilegi, /docker\\\.sock/);
  assert.match(privilegi, /pid/);
});

// ---- 1.2.2: -ConTest, la suite contro l'applicazione avviata ------------------------------------------------------------------------------------

function corpoFunzione(testo, nome) {
  const i = testo.indexOf(`function ${nome}`);
  assert.ok(i >= 0, `funzione ${nome} non trovata`);
  let livello = 0;
  for (let k = testo.indexOf('{', i); k < testo.length; k++) {
    if (testo[k] === '{') livello++;
    else if (testo[k] === '}') { livello--; if (livello === 0) return testo.slice(i, k + 1); }
  }
  throw new Error(`funzione ${nome} non chiusa`);
}
function parametri(testo) {
  const i = testo.indexOf('param(');
  let livello = 0;
  for (let k = i + 5; k < testo.length; k++) {
    if (testo[k] === '(') livello++;
    else if (testo[k] === ')') { livello--; if (livello === 0) return new Set([...testo.slice(i, k + 1).matchAll(/\]\s*\$([A-Za-z]\w*)/g)].map((m) => m[1])); }
  }
  throw new Error('param non chiuso');
}
const intestazione = /<#([\s\S]*?)#>/.exec(ps)[1];

test('-ConTest: parametri nuovi e intestazione che spiega come lanciare tutti gli 86 con i test', () => {
  const dichiarati = parametri(ps);
  for (const p of ['ConTest', 'SuiteMin', 'MaxContenitori']) assert.ok(dichiarati.has(p), `parametro ${p}`);
  assert.match(ps, /\[switch\]\$ConTest/);
  assert.match(ps, /\[int\]\$MaxContenitori = 2/);
  for (const t of ['-ConTest', '-Priorita 0,1,2,3', '-SuiteMin', '-MaxContenitori', 'ciclo_suggerito', 'non insieme a Campagna-Finale.ps1']) assert.ok(intestazione.includes(t), `intestazione: ${t}`);
  // tutte e quattro le priorita esistono nell'elenco: con 0,1,2,3 si provano tutti e 86
  assert.deepStrictEqual([...new Set(righeCsv.slice(1).map((r) => csv(r)[2]))].sort(), ['0', '1', '2', '3']);
});

test('docker ps: il formato non ha doppi apici (PowerShell 5.1 li perde verso i programmi esterni) e legge le etichette di Compose', () => {
  const formati = [...ps.matchAll(/--format\s+('[^']*')/g)].map((m) => m[1]);
  assert.ok(formati.length >= 1);
  for (const f of formati) assert.ok(!f.includes('"'), `doppi apici nel formato ${f}`);
  assert.ok(ps.includes("--format '{{.Names}};{{.State}};{{.Ports}};{{.Status}};{{.Labels}}'"));
  assert.match(ps, /-split ';', 5/, 'cinque campi, le etichette per ultime');
  // le espressioni regolari del testo di "docker ps", lette dallo script e provate su righe vere
  const porte = /\$porte = @\(\[regex\]::Matches\("\$\(\$x\[2\]\)", '([^']+)'\)/.exec(ps);
  const interne = /\$interne = @\(\[regex\]::Matches\("\$\(\$x\[2\]\)", '([^']+)'\)/.exec(ps);
  const servizio = /\$x\[4\]\)" -match '([^']+)'/.exec(ps);
  assert.ok(porte && interne && servizio, 'espressioni trovate');
  const ports = '0.0.0.0:8080->3000/tcp, [::]:8080->3000/tcp, 5432/tcp';
  assert.deepStrictEqual([...ports.matchAll(new RegExp(porte[1], 'g'))].map((m) => +m[1]), [8080, 8080]);
  assert.deepStrictEqual([...ports.matchAll(new RegExp(interne[1], 'g'))].map((m) => +m[1]), [3000, 3000]);
  const etichette = 'com.docker.compose.config-hash=ab12,com.docker.compose.project=e2ereplay-g-x,com.docker.compose.service=server,com.docker.compose.version=2.29';
  assert.strictEqual(new RegExp(servizio[1]).exec(etichette)[1], 'server');
  // il nome di un servizio non si confonde con la riga di stato
  assert.strictEqual(new RegExp(servizio[1]).exec('maintainer=a;b'), null);
});

test('Esegui-Suite: stessa chiamata di Ciclo-Compose (un commit, solo baseline, rete del contenitore), esito letto dalla campagna nuova', () => {
  const f = corpoFunzione(ps, 'Esegui-Suite');
  assert.ok(f.includes("& (Join-Path $radiceStrumento 'E2EReplay.cmd') esegui -Solo \"$($c.progetto)@$sha\" -Versioni 0 -Rete \"container:$($bersaglio.Nome)\" -Classi 'facile,da_provare,escluso' -Risultati $dirCampagne -NonAprire @extra"));
  assert.ok(f.includes("if ($SuiteMin -gt 0) { $extra += @('-AppMin', \"$SuiteMin\") }"), '-AppMin solo se richiesto');
  assert.ok(f.includes('$dirCampagne "$dopo\\app\\$slug\\esito.json"'));
  assert.ok(f.includes('$dopo -ne $prima'), 'solo una campagna nata da questa esecuzione');
  assert.ok(f.includes('$e.commit -ne $sha') && f.includes('esito_di_un_altro_commit'));
  assert.ok(f.includes("$e.baseline.conteggi.passati") && f.includes("-gt 0) { 'si' } else { 'no' }"), 'utilizzabile = almeno un test passato');
  for (const x of ['suite_non_partita', 'nessun_esito']) assert.ok(f.includes(x), x);
  // gli stessi nomi e lo stesso percorso di Ciclo-Compose.ps1
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  assert.ok(ciclo.includes('app\\$slug\\esito.json') && ciclo.includes("-Rete \"container:$id\""));
  assert.ok(ciclo.includes('$e.baseline.conteggi.passati'));
  // l'esito non resta quello del tentativo precedente
  assert.ok(f.includes("$r.suite = ''; $r.test_passati = ''; $r.test_falliti = ''; $r.utilizzabile = ''; $r.campagna = ''"));
  // ogni opzione passata a E2EReplay.ps1 esiste
  const e2e = fs.readFileSync(path.join(radice, 'E2EReplay.ps1'), 'utf8');
  const dich = parametri(e2e);
  for (const o of ['Solo', 'Versioni', 'Rete', 'Risultati', 'NonAprire', 'AppMin']) assert.ok(dich.has(o), `-${o} in E2EReplay.ps1`);
});

test('-ConTest: la suite gira dopo la risposta e prima della pulizia; si prova su al massimo -MaxContenitori contenitori, i primi con una porta dei test dentro', () => {
  const i3 = ps.indexOf('# 3b.');
  const i4 = ps.indexOf('# 4. Stato e log');
  const iFinally = ps.indexOf('} finally {', i4);
  const iDown = ps.indexOf('down -v --remove-orphans --rmi local');
  assert.ok(ps.indexOf('$att = Attendi-Risposta') < i3 && i3 < i4 && i4 < iFinally && iFinally < iDown, 'ordine: risposta, suite, log, pulizia');
  const blocco = ps.slice(i3, i4);
  assert.ok(blocco.includes('if ($ConTest -and $parte)'), 'solo se qualcosa risponde o ascolta dentro');
  assert.ok(ps.includes('$parte = ($att.Rispondono.Count -gt 0) -or ($dentroTutte.Count -gt 0)'));
  assert.ok(blocco.includes('Select-Object -First $MaxContenitori'));
  assert.ok(/\$r\.utilizzabile -eq 'si'\) \{[^}]*; break \}/.test(blocco), 'si ferma al primo contenitore con test passati');
  const f = corpoFunzione(ps, 'Scegli-Bersagli');
  assert.ok(f.includes("$_.Stato -eq 'running'") && f.includes('$att.Rispondono.ContainsKey($_)'));
  assert.ok(f.includes('$portaTest -contains $_') && f.includes('return @($conTest) + @($altri)'), 'prima quelli con la porta dei test');
});

test('righe del riepilogo: tutte le colonne sono sempre presenti, e un riepilogo di una versione precedente non si riprende', () => {
  const colonne = /\$r = \[ordered\]@\{([^}]*)\}/.exec(ps)[1].split(';').map((x) => x.trim().split(' =')[0]);
  for (const c of ['rete_contenitore', 'servizio', 'porta_interna_test', 'suite', 'test_passati', 'test_falliti', 'utilizzabile', 'campagna', 'ciclo_suggerito']) assert.ok(colonne.includes(c), `colonna ${c}`);
  assert.strictEqual(colonne[colonne.length - 1], 'ciclo_suggerito', 'ultima colonna = quella cercata alla ripresa');
  assert.ok(ps.includes("-notmatch 'ciclo_suggerito'") && ps.includes('si riparte in una cartella nuova'));
  // una sola riga per repository, anche con le colonne nuove vuote (senza -ConTest)
  assert.ok(ps.includes('Export-Csv -LiteralPath $fileRiep -Append'));
});

test('Ciclo-Suggerito: solo per i Compose con un servizio noto; usa opzioni che Ciclo-Compose.ps1 ha davvero', () => {
  const f = corpoFunzione(ps, 'Ciclo-Suggerito');
  assert.ok(f.includes("$r.modalita -ne 'compose'") && f.includes('-not $bersaglio.Servizio'));
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  const dich = parametri(ciclo);
  const comando = [...f.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]).filter((t) => /Ciclo-Compose\.ps1|-FileCompose/.test(t)).join(' ');
  const opzioni = [...comando.matchAll(/ -([A-Z][A-Za-z]+)/g)].map((m) => m[1]);
  assert.ok(opzioni.length >= 6, `opzioni lette: ${opzioni}`);
  for (const o of opzioni) assert.ok(dich.has(o), `Ciclo-Compose.ps1 non ha -${o}`);
  assert.ok(f.includes("-Versioni 20") && f.includes("-FileCompose $($r.file)") && f.includes("$r.file -ne 'docker-compose.yml'"));
});

test('riepilogo: la tabella delle suite compare solo se ce ne sono, con il conteggio delle applicazioni utilizzabili con il solo Docker', () => {
  assert.ok(ps.includes('## Suite eseguita contro le applicazioni avviate'));
  assert.ok(ps.includes('if ($conSuite.Count) {'));
  assert.ok(ps.includes("$_.utilizzabile -eq 'si'"));
  assert.ok(ps.includes('con una baseline utilizzabile con il solo Docker'));
  assert.ok(!/[^\x00-\x7f]/.test(ps), 'ASCII puro');
});

// ---- 1.2.5: database e code non contano come "applicazione avviata"; campagne delle suite fuori da risultati\ ---------------------------------------
test('Infrastruttura: i database e le code non contano come risposta e non si scelgono per i test (mongo risponde con una pagina HTTP)', () => {
  const re = /\$reInfrastruttura = '([^']+)'/.exec(ps);
  assert.ok(re, 'espressione dei servizi');
  const servizi = new RegExp(re[1], 'i');
  for (const s of ['mongo', 'mongodb', 'mysql', 'postgres', 'postgresql', 'redis', 'rabbitmq', 'elasticsearch', 'minio', 'mailhog', 'mongo-express', 'postgres_db', 'Redis']) assert.ok(servizi.test(s), `${s} e infrastruttura`);
  for (const s of ['server', 'web', 'app', 'api', 'webapp', 'frontend', 'backend', 'gotenberg', 'dbgate', 'redisinsight-app', 'mongoose-api-not', '']) assert.ok(!servizi.test(s), `${s} non e infrastruttura`);
  const porte = /\$porteInfrastruttura = @\(([^)]*)\)/.exec(ps)[1].split(',').map((x) => parseInt(x, 10));
  for (const p of [27017, 5432, 3306, 6379, 5672, 9200, 11211]) assert.ok(porte.includes(p), `porta ${p}`);
  for (const p of [80, 3000, 4000, 4200, 5173, 8080, 8000, 9000]) assert.ok(!porte.includes(p), `la porta ${p} puo essere di un'applicazione`);
  const f = corpoFunzione(ps, 'Infrastruttura');
  assert.ok(f.includes('$c2.Servizio') && f.includes('$porteInfrastruttura -notcontains $_') && f.includes('$interne.Count -gt 0'), 'servizio oppure solo porte di infrastruttura (e almeno una porta)');
  // chi risponde non e mai un contenitore di infrastruttura: ne in Attendi-Risposta ne nella scelta dei bersagli
  assert.ok(corpoFunzione(ps, 'Attendi-Risposta').includes('if (Infrastruttura $c2) { $ignorati[$c2.Nome] = $true; continue }'));
  assert.ok(corpoFunzione(ps, 'Attendi-Risposta').includes('Ignorati = @($ignorati.Keys | Sort-Object)'));
  assert.ok(corpoFunzione(ps, 'Scegli-Bersagli').includes('-not (Infrastruttura $_)'));
  assert.ok(ps.includes("$r.nota += 'ignorati (database o code): '"), 'i contenitori ignorati restano scritti nella nota');
});

test('i contenitori di mongo e gotenberg di bigcapital: come li legge docker ps e come li giudica Infrastruttura', () => {
  const formato = /--format '([^']+)'/.exec(corpoFunzione(ps, 'Leggi-Contenitori'))[1];
  assert.strictEqual(formato, '{{.Names}};{{.State}};{{.Ports}};{{.Status}};{{.Labels}}');
  const riga = 'e2ereplay-g-bigcapitalhq__bigcapital-mongo-1;running;0.0.0.0:27017->27017/tcp;Up 2 minutes;com.docker.compose.service=mongo,com.docker.compose.project=e2ereplay-g-x';
  const x = riga.split(';');
  const servizio = /com\.docker\.compose\.service=([^,;]+)/.exec(x[4])[1];
  const interne = [...x[2].matchAll(/->(\d+)\//g)].map((m) => parseInt(m[1], 10));
  assert.strictEqual(servizio, 'mongo');
  assert.deepStrictEqual(interne, [27017]);
  const servizi = new RegExp(/\$reInfrastruttura = '([^']+)'/.exec(ps)[1], 'i');
  assert.ok(servizi.test(servizio));
  // un servizio sconosciuto con solo una porta di database dentro e infrastruttura anche senza il nome
  const porte = /\$porteInfrastruttura = @\(([^)]*)\)/.exec(ps)[1].split(',').map((p) => parseInt(p, 10));
  assert.ok(interne.every((p) => porte.includes(p)));
  assert.ok(![3000].every((p) => porte.includes(p)), 'una porta 3000 non e di infrastruttura');
});

test('le campagne delle suite stanno in <gruppo>\\campagne: cartella, lettura dell\'ultima e chiamata di E2EReplay puntano allo stesso posto', () => {
  assert.ok(ps.includes("$dirCampagne = Join-Path $dirOut 'campagne'"));
  assert.ok(ps.indexOf("$dirCampagne = Join-Path $dirOut 'campagne'") > ps.indexOf("$fileRiep = Join-Path $dirOut 'riepilogo.csv'"), 'dopo che $dirOut e noto');
  assert.ok(corpoFunzione(ps, 'Ultima-Campagna-Nome').includes('-LiteralPath $dirCampagne'));
  const f = corpoFunzione(ps, 'Esegui-Suite');
  assert.ok(f.includes('-Risultati $dirCampagne') && f.includes('Join-Path $dirCampagne'));
  assert.ok(!/-Risultati \$Cartella/.test(ps), 'nessuna campagna di suite in risultati\\');
  assert.ok(!f.includes('Join-Path $Cartella'), 'l\'esito si legge dove e stata scritta');
});

// ---- 1.2.6: la rimozione della copia di ogni candidato non fa piu aspettare ---------------------------------------------------------------------------
test('Pulisci-Cartella: sposta la copia nel cestino (stesso disco) e la cancella in un processo separato; solo se non si puo, cancella sul posto con rmdir e poi Remove-Item', () => {
  const f = corpoFunzione(ps, 'Pulisci-Cartella');
  const iSposta = f.indexOf('Move-Item -LiteralPath $dir -Destination $dest -ErrorAction Stop');
  const iBackground = f.indexOf('Cancella-In-Background $dest');
  const iRmdir = f.indexOf('cmd /c rmdir /s /q "$dir"');
  const iRemove = f.indexOf('Remove-Item -LiteralPath $dir -Recurse -Force');
  assert.ok(iSposta >= 0 && iBackground > iSposta && iRmdir > iBackground && iRemove > iRmdir, 'ordine: sposta, cancella in background, poi (solo se non si e spostata) rmdir e Remove-Item');
  assert.ok(/Cancella-In-Background \$dest\s*\n\s*return\s*\n\s*\} catch \{ \}/.test(f), 'dopo lo spostamento riuscito si esce, senza cancellare altro');
  assert.ok(f.startsWith('function Pulisci-Cartella') && /if \(-not \(Test-Path -LiteralPath \$dir\)\) \{ return \}/.test(f), 'una cartella che non c\'e non e un errore');
  // il cestino sta sotto la stessa cartella delle copie (ricette\), quindi sullo stesso disco: lo spostamento e un semplice cambio di nome
  assert.ok(ps.includes("$cestino = Join-Path $Cartella 'ricette\\_da_cancellare'"));
  assert.ok(ps.includes('$clone = Join-Path $Cartella "ricette\\_gruppo\\$slug"'));
  assert.ok(ps.indexOf("$cestino = Join-Path") < ps.indexOf('function Pulisci-Cartella'), 'il cestino e definito prima di usarlo');
});

test('Cancella-In-Background: cmd rmdir in una finestra nascosta, senza aspettarlo, con il percorso tra virgolette; gli avanzi di un lancio interrotto si cancellano all\'avvio', () => {
  const f = corpoFunzione(ps, 'Cancella-In-Background');
  assert.ok(f.includes("Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', \"rmdir /s /q `\"$dir`\"\" -WindowStyle Hidden"));
  assert.ok(!/-Wait/.test(f), 'non si aspetta la fine');
  const iAvanzi = ps.indexOf('Avanzi di un lancio interrotto');
  assert.ok(iAvanzi > ps.indexOf('function Pulisci-Cartella') && iAvanzi < ps.indexOf('$inizio = Get-Date'), 'gli avanzi si cancellano prima di iniziare i candidati');
  assert.ok(ps.slice(iAvanzi, iAvanzi + 400).includes('Get-ChildItem -LiteralPath $cestino -Directory') && ps.slice(iAvanzi, iAvanzi + 400).includes('Cancella-In-Background $avanzo.FullName'));
});

test('niente barra di avanzamento: $ProgressPreference silenzioso prima di qualunque comando che lavora (Remove-Item e Invoke-WebRequest rallentano con la barra)', () => {
  const i = ps.indexOf("$ProgressPreference = 'SilentlyContinue'");
  assert.ok(i > 0);
  assert.ok(i < ps.indexOf('docker info') && i < ps.indexOf('function Prova-Porta'));
});

// ---- 1.2.7: candidati "esclusi" dallo screening, spazio su disco --------------------------------------------------------------------------------------
test('le suite si lanciano anche per i candidati esclusi dallo screening statico (Prova-Gruppo e Ciclo-Compose), e E2EReplay.ps1 inoltra -Classi come --classi', () => {
  const e2e = fs.readFileSync(path.join(radice, 'E2EReplay.ps1'), 'utf8');
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  assert.ok(corpoFunzione(ps, 'Esegui-Suite').includes("-Classi 'facile,da_provare,escluso'"));
  assert.ok(ciclo.includes("-Classi 'facile,da_provare,escluso'"));
  assert.ok(e2e.includes('[string]$Classi') && e2e.includes("if ($Classi) { $opz += @('--classi', $Classi) }"));
  // il motore accetta l'elenco di classi con la virgola e 'escluso' e una classe vera
  const motore = fs.readFileSync(path.join(radice, 'e2ereplay.cjs'), 'utf8');
  assert.ok(motore.includes("if (args.classi) cfg.classi = String(args.classi).split(',');"));
  assert.ok(fs.readFileSync(path.join(radice, 'src', 'classifica.cjs'), 'utf8').includes("'escluso'"));
  assert.ok(motore.includes('ord.filter((i) => cfg.classi.includes(i.classe))'));
});

test('spazio su disco: controllo prima di ogni candidato, pulizia solo di cio che questo lancio ha scaricato, mai volumi ne immagini dello strumento', () => {
  assert.ok(/\[double\]\$MinLiberoGB = 12/.test(ps));
  const pulizia = corpoFunzione(ps, 'Libera-Spazio-Docker');
  assert.ok(pulizia.includes('docker builder prune -a -f'));
  assert.ok(pulizia.includes('$immaginiIniziali.ContainsKey($x[0])') && pulizia.includes("$x[1] -eq 'e2ereplay'"), 'si saltano le immagini di prima e quelle dello strumento');
  assert.ok(!/volume/i.test(pulizia) && !/system prune/.test(pulizia) && !/image prune/.test(pulizia), 'nessun volume, nessun prune generale delle immagini');
  assert.ok(ps.includes("foreach ($id in @(docker images -q 2>$null)) { if (\"$id\".Trim()) { $immaginiIniziali[\"$id\".Trim()] = $true } }"));
  assert.ok(ps.indexOf('$immaginiIniziali = @{}') < ps.indexOf('function Libera-Spazio-Docker'));
  assert.ok(ps.includes("docker images --format '{{.ID}};{{.Repository}}'"), 'formato senza doppi apici');
  // l'ID di "docker images -q" e quello di "--format {{.ID}}" hanno la stessa forma (corta): si confrontano come testo
  const ciclo = ps.slice(ps.indexOf('$inizio = Get-Date'));
  const iControllo = ciclo.indexOf('if ($MinLiberoGB -gt 0 -and (Spazio-Libero-GB) -lt $MinLiberoGB)');
  assert.ok(iControllo > 0 && iControllo < ciclo.indexOf('Prova-Candidato $c'), 'il controllo viene prima di ogni candidato');
  const blocco = ciclo.slice(iControllo, ciclo.indexOf('Prova-Candidato $c'));
  assert.ok(blocco.includes('Libera-Spazio-Docker') && /Spazio insufficiente anche dopo la pulizia/.test(blocco) && /\n\s*break\s*\n/.test(blocco), 'se non basta, si ferma con -Riprendi');
  assert.ok(blocco.includes('-Riprendi'));
  // lo spazio libero e quello del disco dei risultati; un errore di lettura non ferma la prova
  const f = corpoFunzione(ps, 'Spazio-Libero-GB');
  assert.ok(f.includes('[IO.DriveInfo]$radiceDisco') && f.includes('AvailableFreeSpace / 1GB') && f.includes('catch { return 9999 }'));
});

test('-Riprendi rifa i candidati rimasti senza esito (nessun_esito, errore_dello_script), tiene il vecchio riepilogo in .bak e non lascia un file vuoto', () => {
  const i = ps.indexOf('$daRifare = @($tutte');
  assert.ok(i > 0);
  const blocco = ps.slice(i - 300, i + 1300);
  assert.ok(blocco.includes("$_.suite -eq 'nessun_esito' -or $_.esito -eq 'errore_dello_script'"));
  assert.ok(blocco.includes('Copy-Item -LiteralPath $fileRiep -Destination "$fileRiep.bak" -Force'), 'copia di sicurezza prima di riscrivere');
  assert.ok(blocco.includes('$daRifare -notcontains $_'));
  assert.ok(blocco.includes('} else { Remove-Item -LiteralPath $fileRiep -Force }'), 'se non resta nulla il file non resta vuoto (Export-Csv -Append su un file vuoto non scrive l\'intestazione)');
  // i candidati gia fatti si leggono dopo la riscrittura, e solo se il file c'e ancora
  assert.ok(blocco.indexOf('Export-Csv') < blocco.indexOf('$fatti[$x.progetto.ToLower()] = $true'));
  assert.ok(/if \(Test-Path -LiteralPath \$fileRiep\) \{\s*foreach \(\$x in @\(Import-Csv -LiteralPath \$fileRiep\)\) \{ \$fatti/.test(blocco));
  // la lista dei nomi si stampa senza interpretare i due punti dopo una variabile
  assert.ok(blocco.includes("-join ', ')"));
});

// ---- 1.2.8: porte in ascolto dentro il contenitore, contesto di build alternativo, Dockerfile non applicativi ----------------------------------------
test('1.2.8 porte interne: si leggono /proc/net/tcp e tcp6 con docker exec, solo lo stato LISTEN, senza il DNS di Docker ne le porte di database e code', () => {
  const f = corpoFunzione(ps, 'Porte-In-Ascolto');
  assert.ok(f.includes('docker exec $nome cat /proc/net/tcp /proc/net/tcp6 2>$null'));
  assert.ok(f.includes("$x[3] -ne '0A'"), 'stato 0A = LISTEN');
  assert.ok(f.includes("$loc[0] -eq '0B00007F'"), '127.0.0.11 e il DNS interno di Docker: porta casuale, non e l\'applicazione');
  assert.ok(f.includes('[Convert]::ToInt32($loc[-1], 16)') && f.includes('$porteInfrastruttura -notcontains $_'));
  // la stessa lettura su un esempio vero di /proc/net/tcp
  const esempio = [
    '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
    '   0: 00000000:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12345 1 0000000000000000 100 0 0 10 0',
    '   1: 0B00007F:A1B2 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12346 1 0000000000000000 100 0 0 10 0',
    '   2: 0100007F:0BB8 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12347 1 0000000000000000 100 0 0 10 0',
    '   3: 0242AC11:1F90 0242AC11:C350 01 00000000:00000000 00:00000000 00000000     0        0 12348 1 0000000000000000 100 0 0 10 0',
    '   4: 00000000:1538 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12349 1 0000000000000000 100 0 0 10 0',
  ];
  const porte = [];
  for (const riga of esempio) {
    const x = riga.trim().split(/\s+/);
    if (x.length < 4 || x[3] !== '0A') continue;
    const loc = x[1].split(':');
    if (loc.length < 2 || loc[0] === '0B00007F') continue;
    const n = parseInt(loc[loc.length - 1], 16);
    if (n > 0 && ![1433, 2181, 2379, 3306, 4222, 5432, 5672, 6379, 7474, 7687, 8086, 9042, 9092, 9200, 9300, 11211, 15672, 27017].includes(n)) porte.push(n);
  }
  assert.deepStrictEqual(porte, [8080, 3000], '8080 e 3000 in ascolto; il DNS, la connessione stabilita (01) e 5432 (PostgreSQL) no');
  // l'elenco senza nulli: un array con un solo null avrebbe Count 1
  assert.ok(/function Elenco\(\$valore\) \{ return @\(@\(\$valore\) \| Where-Object \{ \$null -ne \$_ \}\) \}/.test(ps));
});

test('1.2.8 Attendi-Risposta: sonda anche dentro i contenitori attivi non infrastrutturali, conta la porta dei test in ascolto e restituisce Dentro', () => {
  const f = corpoFunzione(ps, 'Attendi-Risposta');
  assert.ok(f.includes("if ($c2.Stato -eq 'running') {") && f.includes('Porte-In-Ascolto $c2.Nome'));
  assert.ok(f.indexOf("if (Infrastruttura $c2) { $ignorati[$c2.Nome] = $true; continue }") < f.indexOf('Porte-In-Ascolto $c2.Nome'), 'i database e le code non si sondano');
  assert.ok(f.includes('$rispondono.ContainsKey($_) -or ($dentroTutte -contains $_)'), 'la porta dei test conta anche se ascolta soltanto dentro');
  assert.ok(f.includes('$c2.InAscolto = @($dentro[$c2.Nome])'));
  assert.ok(f.includes('Dentro = $dentro'));
  assert.ok(ps.includes('Servizio = $servizio; InAscolto = @() }'), 'ogni contenitore ha la proprieta, vuota di partenza');
});

test('1.2.8 esito e bersagli: ascolto dentro = avviata; i test si collegano anche ai contenitori che non pubblicano nulla; la nota dice dove ascolta', () => {
  assert.ok(ps.includes("if ($parte -and $portaTestOk.Count) { $r.esito = 'avviata_porta_test' }"));
  assert.ok(ps.includes("elseif ($parte) { $r.esito = 'avviata' }"));
  assert.ok(ps.includes("$r.nota += 'in ascolto dentro il contenitore: '"));
  const b = corpoFunzione(ps, 'Scegli-Bersagli');
  assert.ok(b.includes('(Elenco $_.InAscolto).Count -gt 0') && b.includes('$att.Rispondono.ContainsKey($_)'), 'pubblicata che risponde, oppure in ascolto dentro');
  assert.ok(b.includes('@(Elenco $_.Interne) + @(Elenco $_.InAscolto)'), 'la porta dei test puo stare nelle une o nelle altre');
  assert.ok(ps.includes('@(Elenco $bersaglio.Interne) + @(Elenco $bersaglio.InAscolto)'), 'porta_interna_test');
});

test('1.2.8 ciclo con porta interna: il comando suggerito aggiunge -PortaInterna, Campagna-Docker lo passa e Ciclo-Compose lo aspetta con docker exec', () => {
  const sugg = corpoFunzione(ps, 'Ciclo-Suggerito');
  assert.ok(sugg.includes('-Porta $($porta[0])$dentro -Versioni 20') && sugg.includes("$dentro = ' -PortaInterna'"));
  assert.ok(sugg.includes('$deiTest -contains $_'), 'prima una porta dei test');
  const cd = fs.readFileSync(path.join(radice, 'strumenti', 'Campagna-Docker.ps1'), 'utf8');
  assert.ok(cd.includes("if (\"$($x.ciclo_suggerito)\" -match '-PortaInterna') { $h['PortaInterna'] = $true }"));
  assert.ok(cd.includes("-match '-Porta (\\d+)'"));
  // "-Porta (\d+)" non scambia -PortaInterna per la porta
  const comando = '.\\strumenti\\Ciclo-Compose.ps1 -Repo proprietario/progetto -Commit abc -Servizio app -Porta 8080 -PortaInterna -Versioni 20';
  assert.strictEqual(/-Porta (\d+)/.exec(comando)[1], '8080');
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  assert.ok(ciclo.includes('[switch]$PortaInterna'));
  const dentro = corpoFunzione(ciclo, 'Prova-Porta-Dentro');
  assert.ok(dentro.includes('docker exec $idc cat /proc/net/tcp /proc/net/tcp6 2>$null') && dentro.includes("$x[3] -ne '0A'") && dentro.includes("$loc[0] -eq '0B00007F'"));
  assert.ok(dentro.includes('ps -q $Servizio'), 'il contenitore del servizio si ritrova con compose ps');
  assert.ok(ciclo.includes('if ($PortaInterna) { $risposta = Prova-Porta-Dentro $Porta } else { $risposta = Prova-Porta $Porta }'));
  assert.ok(!/[^\x00-\x7f]/.test(ciclo) && !/[^\x00-\x7f]/.test(cd) && !/[^\x00-\x7f]/.test(ps), 'ASCII puro');
});

test('1.2.8 contesto di build: dalla radice fallita per file mancanti si riprova con la cartella del Dockerfile e quella sopra; solo per errori di contesto', () => {
  const f = corpoFunzione(ps, 'Contesto-Mancante');
  const re = new RegExp(/-match '([^']+)'/.exec(f)[1], 'i');
  for (const errore of [
    'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref j0cckdwc6j1snz1mpt2zwqcmh::mssbbtevnxecikjsmzlxuapzp: "/entrypoint.sh": not found',
    'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref x::y: "/bin/run.sh": not found',
    'ERROR: failed to build: failed to solve: lstat /artifacts: no such file or directory',
  ]) assert.ok(re.test(errore), errore);
  for (const errore of [
    'ERROR: failed to build: failed to solve: process "/bin/sh -c apt-get update && apt-get install -y git" did not complete successfully: exit code: 100',
    'ERROR: failed to build: failed to solve: process "/bin/sh -c pnpm install" did not complete successfully: exit code: 1',
    'ERROR: failed to build: failed to solve: dockerfile parse error on line 62: unknown instruction: {{',
    'ERROR: failed to build: failed to solve: base name (${BASE_IMAGE}) should not be blank',
  ]) assert.ok(!re.test(errore), errore);
  const i = ps.indexOf("$codice = Esegui-Con-Limite (@('build', '-t', $prog) + $opzArgs + @('-f', $ric.Dockerfile, '.'))");
  assert.ok(i > 0);
  const blocco = ps.slice(i, ps.indexOf("docker run -d -P --name $nome $prog", i));
  assert.ok(blocco.includes("$codice -ne 'timeout'") && blocco.includes("$ric.Dockerfile.Contains('/')") && blocco.includes('(Contesto-Mancante $logErr)'));
  assert.ok(blocco.includes('$ric.Dockerfile.LastIndexOf(\'/\')') && blocco.includes('if ($cartellaDf.Contains(\'/\'))'), 'la cartella del Dockerfile, poi quella sopra se c\'e');
  assert.ok(blocco.includes("@('-f', $ric.Dockerfile, $contesto)"));
  assert.ok(blocco.includes('build riuscita con il contesto $contesto') && blocco.includes('provati i contesti'), 'la nota dice quale contesto ha funzionato, o quali non sono bastati');
  // il file Dockerfile resta quello scelto (nessun file del progetto e modificato) e dopo una build riuscita il contenitore parte come prima
  assert.ok(ps.slice(ps.indexOf(blocco) + blocco.length).startsWith('docker run -d -P --name $nome $prog'));
});

test('1.2.8 scelta della ricetta: via i Dockerfile di CI, Gitpod, di base e i modelli .tpl (ricavati dai 66 candidati provati il 15 novembre)', () => {
  const riga = /\$nonApplicativi = '([^']+)'/.exec(ps)[1];
  const re = new RegExp(riga, 'i');
  const scartati = [
    '.gitpod.dockerfile', '.gitpod/.gitpod.Dockerfile', 'scripts/ci/Dockerfile', 'build/azure-pipelines/linux/Dockerfile',
    'actions/issues/Dockerfile', 'App/Dockerfile.tpl', 'scripts/Dockerfile.base', 'docker/Dockerfile.base',
    'packages/cli/src/commands/experimental/templates/docker/docker-compose.dev.yml', 'docker/Dockerfile.ci',
  ];
  const tenuti = [
    'Dockerfile', 'docker/Dockerfile', 'packages/backend/Dockerfile', 'apps/server/docker/Dockerfile', 'docker-compose.yml', 'compose.yaml',
    'back/Dockerfile', 'heroku.Dockerfile', 'Dockerfile.server', 'packages/insomnia-inso/Dockerfile', 'tools/docker/Dockerfile', 'docker/app.Dockerfile', 'docker/suite/Dockerfile',
  ];
  for (const p of scartati) assert.ok(re.test(p), `da scartare: ${p}`);
  for (const p of tenuti) assert.ok(!re.test(p), `da tenere: ${p}`);
  const f = corpoFunzione(ps, 'Scegli-Ricetta');
  assert.ok(f.includes('$_ -notmatch $esclusi -and $_ -notmatch $nonApplicativi'));
});

test('1.2.8 documentazione dentro lo script: le tre novita e l\'esito in_esecuzione_senza_risposta aggiornato', () => {
  const intestazione = /<#([\s\S]*?)#>/.exec(ps)[1];
  assert.ok(intestazione.includes('Dalla 1.2.8'));
  for (const k of ['/proc/net/tcp', 'contesto', 'Gitpod']) assert.ok(intestazione.includes(k), k);
  assert.ok(intestazione.includes('(ne pubblicata ne in ascolto dentro)'));
});

// ---- 1.2.9: output di build nei log, argomenti di build dichiarati --------------------------------------------------------------------------------
test('1.2.9 Compose con --progress plain: il log di build contiene l\'output del passo che fallisce (i test dentro la build)', () => {
  assert.ok(ps.includes("@('compose', '--progress', 'plain', '-f', $ric.Compose, '-p', $prog, 'up', '-d', '--build')"));
  assert.ok(ps.includes("@('compose', '--progress', 'plain', '-f', $ric.Compose, '-p', $prog, 'build')"));
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  assert.ok(ciclo.includes("@('compose', '--progress', 'plain') + $opzCompose"));
  // --progress e un'opzione di "docker compose", prima del sottocomando: mai dopo "up" o "build"
  for (const t of [ps, ciclo]) assert.ok(!/'(up|build)'[^\n]*'--progress'/.test(t), '--progress dopo il sottocomando non e valido');
});

test('1.2.9 -ArgomentiBuild: NOME=VALORE controllato, --build-arg per Dockerfile, "compose build" poi "up -d" per Compose, dichiarato nella nota, passato da Campagna-Docker', () => {
  assert.ok(/\[string\[\]\]\$ArgomentiBuild = @\(\)/.test(ps));
  assert.ok(ps.includes("-notmatch '^[A-Za-z_][A-Za-z0-9_]*='") && ps.includes('-ArgomentiBuild vuole NOME=VALORE'));
  assert.ok(ps.includes("$opzArgs += @('--build-arg', $a)"));
  // Compose: prima la build con gli argomenti, poi l'avvio senza ricostruire (con un log a parte, e se l'avvio fallisce l'errore e quello dell'avvio)
  const i = ps.indexOf('if ($opzArgs.Count) {\n                # Scelta a mano dichiarata');
  assert.ok(i > 0);
  const blocco = ps.slice(i, ps.indexOf("$filtro = \"label=com.docker.compose.project=$prog\"", i));
  const conArgomenti = blocco.slice(0, blocco.indexOf('} else {'));
  assert.ok(conArgomenti.includes("'build') + $opzArgs") && conArgomenti.includes("'up', '-d') $clone $logAvvio $logErrAvvio") && !conArgomenti.includes("'--build')"), 'con gli argomenti l\'avvio non ricostruisce');
  assert.ok(blocco.slice(blocco.indexOf('} else {')).includes("'up', '-d', '--build')"), 'senza argomenti: come prima');
  assert.ok(blocco.indexOf("'build') + $opzArgs") < blocco.indexOf("'up', '-d') $clone $logAvvio"));
  assert.ok(blocco.includes('if ($codice -ne \'0\') { $logErr = $logErrAvvio }'));
  assert.ok(blocco.includes("$r.nota += 'argomenti di build scelti a mano: '"));
  // Dockerfile: anche nel secondo tentativo con un altro contesto
  assert.strictEqual((ps.match(/@\('build', '-t', \$prog\) \+ \$opzArgs/g) || []).length, 2);
  // la regola del nome si applica ai valori veri
  const re = /^[A-Za-z_][A-Za-z0-9_]*=/;
  assert.ok(re.test('SKIP_BACKEND_TEST=true') && !re.test('SKIP_BACKEND_TEST') && !re.test('=true') && !re.test('1X=2'));
  // Ciclo-Compose: stessa logica per ogni versione
  const ciclo = fs.readFileSync(path.join(radice, 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  assert.ok(ciclo.includes('[string[]]$ArgomentiBuild = @()') && ciclo.includes("$opzArgs += @('--build-arg', $a)"));
  assert.ok(ciclo.includes("@('-p', $progetto, 'build') + $opzArgs + @($Servizio)"));
  assert.ok(ciclo.includes("@('-p', $progetto, 'up', '-d', '--force-recreate', $Servizio)"), 'con gli argomenti l\'avvio non ricostruisce');
  const f = corpoFunzione(ciclo, 'Esegui-Docker');
  assert.ok(f.includes('$p.WaitForExit([int]($BuildMin * 60000))') && f.includes("return 'timeout'") && f.includes('$null = $p.Handle'));
  // Campagna-Docker li passa alla prova e ai cicli e li dichiara nel riepilogo
  const cd = fs.readFileSync(path.join(radice, 'strumenti', 'Campagna-Docker.ps1'), 'utf8');
  assert.ok(cd.includes('[string[]]$ArgomentiBuild = @()'));
  assert.strictEqual((cd.match(/\$h\['ArgomentiBuild'\] = \$ArgomentiBuild/g) || []).length, 2, 'prova e cicli');
  assert.ok(cd.includes('Argomenti di build scelti a mano, validi per tutti i candidati di questo lancio'));
  assert.ok(!/[^\x00-\x7f]/.test(ciclo) && !/[^\x00-\x7f]/.test(cd) && !/[^\x00-\x7f]/.test(ps));
});
