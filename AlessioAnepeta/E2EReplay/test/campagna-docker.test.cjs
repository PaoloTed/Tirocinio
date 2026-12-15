'use strict';
// strumenti/Campagna-Docker.ps1 (1.2.3): prova con i test dei candidati con file Docker, cicli delle versioni, riepilogo.
// PowerShell non e disponibile ovunque: qui si controllano testo, struttura e coerenza con gli script chiamati; l'esecuzione vera e su Windows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const radice = path.join(__dirname, '..');
const leggi = (p) => fs.readFileSync(path.join(radice, p), 'utf8');
const cd = leggi('strumenti/Campagna-Docker.ps1');
const prova = leggi('strumenti/Prova-Gruppo.ps1');
const ciclo = leggi('strumenti/Ciclo-Compose.ps1');
const e2e = leggi('E2EReplay.ps1');
const codice = cd.replace(/<#[\s\S]*?#>/, '');
const senzaCommenti = codice.split('\n').filter((r) => !/^\s*#/.test(r)).join('\n');

function parametri(testo) {
  const i = testo.indexOf('param(');
  assert.ok(i >= 0, 'param( non trovato');
  let livello = 0;
  for (let k = i + 5; k < testo.length; k++) {
    if (testo[k] === '(') livello++;
    else if (testo[k] === ')') { livello--; if (livello === 0) return new Set([...testo.slice(i, k + 1).matchAll(/\]\s*\$([A-Za-z]\w*)/g)].map((m) => m[1])); }
  }
  throw new Error('param non chiuso');
}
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
// Chiavi passate agli script: quelle della tabella @{ ... } e quelle aggiunte con $h['Chiave']
function chiavi(corpo) {
  const tab = /\$h = @\{([^}]*)\}/.exec(corpo);
  const dallaTabella = tab ? [...tab[1].matchAll(/(\w+) = /g)].map((m) => m[1]) : [];
  const aggiunte = [...corpo.matchAll(/\$h\['(\w+)'\]/g)].map((m) => m[1]);
  return [...new Set([...dallaTabella, ...aggiunte])];
}

test('Campagna-Docker.ps1 resta ASCII e con graffe e parentesi bilanciate', () => {
  assert.ok(!/[^\x00-\x7f]/.test(cd), 'ASCII puro');
  const senza = codice.replace(/'[^'\n]*'/g, "''").replace(/"[^"\n]*"/g, '""').replace(/#.*$/gm, '');
  for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.strictEqual(senza.split(a).length, senza.split(b).length, `${a}${b} bilanciate`);
});

test('i parametri passati a Prova-Gruppo.ps1, Ciclo-Compose.ps1 e E2EReplay.ps1 esistono davvero', () => {
  const dProva = parametri(prova);
  const dCiclo = parametri(ciclo);
  const dE2e = parametri(e2e);
  const kProva = chiavi(corpoFunzione(codice, 'Parametri-Prova'));
  const kCiclo = chiavi(corpoFunzione(codice, 'Parametri-Ciclo'));
  assert.deepStrictEqual(kProva.sort(), ['Annidati', 'ArgomentiBuild', 'ConTest', 'MinLiberoGB', 'OreMax', 'Priorita', 'Riprendi', 'Solo', 'SuiteMin']);
  assert.deepStrictEqual(kCiclo.sort(), ['ArgomentiBuild', 'Commit', 'FileCompose', 'Porta', 'PortaInterna', 'Repo', 'Riprendi', 'Servizio', 'Versioni']);
  for (const k of kProva) assert.ok(dProva.has(k), `Prova-Gruppo.ps1 non ha -${k}`);
  for (const k of kCiclo) assert.ok(dCiclo.has(k), `Ciclo-Compose.ps1 non ha -${k}`);
  assert.ok(codice.includes("& $e2e 'finestre' -Campagna $nomi -NonAprire") && dE2e.has('Campagna') && dE2e.has('NonAprire'));
  assert.ok(codice.includes('& $prova @h') && codice.includes('& $ciclo @h'));
  assert.ok(codice.includes("Join-Path $PSScriptRoot 'Prova-Gruppo.ps1'") && codice.includes("Join-Path $PSScriptRoot 'Ciclo-Compose.ps1'"));
  // Prova-Gruppo.ps1 ha davvero la modalita con i test che questo script usa
  assert.ok(prova.includes('[switch]$ConTest') && prova.includes('ciclo_suggerito'));
});

test('parametri dello script: valori di riferimento (priorita 1,2,3, 20 versioni, budget dichiarati) e opzioni documentate', () => {
  const d = parametri(cd);
  for (const p of ['Priorita', 'Solo', 'SoloRadice', 'VersioniCiclo', 'OreProva', 'OreCicli', 'SuiteMin', 'MinLiberoGB', 'SenzaCicli', 'Riprendi', 'Nuovo', 'SoloMostra']) assert.ok(d.has(p), `parametro ${p}`);
  assert.match(cd, /\[int\[\]\]\$Priorita = @\(1, 2, 3\)/);
  assert.match(cd, /\[int\]\$VersioniCiclo = 20/);
  const intestazione = /<#([\s\S]*?)#>/.exec(cd)[1];
  for (const o of ['-SoloMostra', '-Riprendi', '-Nuovo', '-SenzaCicli', '-SoloRadice', '-Priorita 0,1,2,3', '-Solo ', '-OreProva', '-OreCicli', '-SuiteMin', '-MinLiberoGB', 'Campagna-Finale.ps1', 'valida come le altre']) {
    assert.ok(intestazione.toLowerCase().includes(o.toLowerCase()), `intestazione: ${o}`);
  }
  // la priorita 3 e le altre esistono nell'elenco: 5 + 23 + 37 = 65 con le predefinite
  const righe = leggi('docs/candidati_docker.csv').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).slice(1);
  const conta = (ps) => righe.filter((r) => ps.includes(r.split(',')[2])).length;
  assert.strictEqual(conta(['1', '2', '3']), 65);
  assert.strictEqual(conta(['0', '1', '2', '3']), 86);
});

test('le colonne lette da riepilogo.csv esistono in Prova-Gruppo.ps1 e il comando suggerito si legge con la regola usata qui', () => {
  const colonne = /\$r = \[ordered\]@\{([^}]*)\}/.exec(prova)[1].split(';').map((x) => x.trim().split(' =')[0]);
  const lette = new Set([...codice.matchAll(/\$x\.(\w+)/g)].map((m) => m[1]));
  for (const c of lette) assert.ok(colonne.includes(c), `colonna ${c} letta da Campagna-Docker.ps1 ma non scritta da Prova-Gruppo.ps1`);
  for (const c of ['progetto', 'commit', 'servizio', 'file', 'esito', 'modalita', 'suite', 'utilizzabile', 'ciclo_suggerito']) assert.ok(lette.has(c), `colonna ${c} usata`);
  // il comando che scrive Prova-Gruppo.ps1 (Ciclo-Suggerito) e la regola con cui questo script ne legge la porta
  const regola = /-match '(-Porta \(\\d\+\))'/.exec(codice);
  assert.ok(regola, 'regola della porta');
  const esempio = '.\\strumenti\\Ciclo-Compose.ps1 -Repo a/b -Commit abc -Servizio web -Porta 3000 -Versioni 20 -FileCompose x/compose.yml';
  assert.strictEqual(new RegExp(regola[1]).exec(esempio)[1], '3000');
  assert.ok(corpoFunzione(prova, 'Ciclo-Suggerito').includes('-Porta $($porta[0])'));
  // il ciclo parte solo dove il comando suggerito esiste: Compose, servizio noto, almeno un test passato
  assert.ok(codice.includes("$_.utilizzabile -eq 'si' -and $_.ciclo_suggerito"));
});

test('il ciclo: stessi nomi di Ciclo-Compose.ps1 per file di esecuzione e campagne, stesso slug, versioni complete = righe ok', () => {
  assert.ok(ciclo.includes('$slug = $Repo -replace \'[^\\w.-]+\', \'__\''));
  assert.ok(codice.includes("function Slug([string]$progetto) { return ($progetto -replace '[^\\w.-]+', '__') }"));
  assert.ok(ciclo.includes('"$slug-esecuzione.csv"') && codice.includes('"$slug-esecuzione.csv"'));
  assert.ok(ciclo.includes('"$sha;$esito;$nota`r`n"'), 'una riga per versione: sha;esito;nota');
  assert.ok(ciclo.includes("$nota += \"; $($camp.Name): "), 'il nome della campagna e nella nota');
  const regola = /\[regex\]::Matches\(\$p\[2\], '([^']+)'\)/.exec(codice);
  assert.ok(regola, 'regola dei nomi di campagna');
  const riga = 'a1b2c3;ok;build 5 s; porta 8080 HTTP 200; replay-20261115-181022: 48 passati, 0 falliti';
  assert.deepStrictEqual([...riga.matchAll(new RegExp(regola[1], 'g'))].map((m) => m[0]), ['replay-20261115-181022']);
  assert.ok(codice.includes("if ($p[1] -eq 'ok') { $r.complete++ }"));
});

test('stato in testo semplice, ripresa e conclusione: un lancio non concluso non si sovrascrive, i cicli finiti si saltano', () => {
  assert.ok(codice.includes("'campagna-docker-stato.txt'"));
  assert.strictEqual((senzaCommenti.match(/ConvertFrom-Json/g) || []).length, 1, 'ConvertFrom-Json solo per package.json');
  assert.ok(/ConvertFrom-Json\)\.version/.test(senzaCommenti));
  for (const riga of ['"inizio;$($stato.inizio);$versione"', '"prova;iniziata;$($stato.provaPrima)"', '"prova;fatta;$dopo"', '"ciclo;$slug;iniziato"', '"ciclo;$slug;fatto"', "'concluso;'"]) assert.ok(codice.includes(riga), riga);
  assert.ok(/Add-Content[^\n]*-Encoding ASCII/.test(codice) && /Set-Content[^\n]*-Encoding ASCII/.test(codice));
  assert.ok(codice.includes("[DateTime]::UtcNow.ToString($formato") && codice.includes("$formato = 'yyyyMMdd-HHmmss'"));
  assert.ok(codice.includes('-Riprendi lo continua; -Nuovo lo butta'));
  assert.ok(/if \(\$stato\.inizio -ne '' -and -not \$stato\.concluso -and -not \$Nuovo\) \{ throw/.test(codice));
  assert.ok(/if \(\$Riprendi\) \{\s*if \(\$stato\.inizio -eq ''\) \{ throw/.test(codice), 'senza stato non si riprende');
  assert.ok(codice.includes("if ($stato.cicli[$slug] -eq 'fatto')"), 'ciclo finito saltato');
  assert.ok(codice.includes("($stato.cicli[$slug] -eq 'iniziato')"), 'ciclo interrotto ripreso con -Riprendi');
  // la prova interrotta si riprende solo se ha gia creato la sua cartella
  assert.ok(codice.includes("(Ultima-Cartella-Gruppo) -ne $stato.provaPrima"));
  // la prova incompleta (limite di tempo) non si segna come fatta
  assert.ok(codice.includes('Prova incompleta') && codice.includes('$fatti.Count -lt $attesi.Count'));
  assert.ok(codice.includes("$stato.prova -eq 'fatta' -and ($SenzaCicli -or $ciciliMancanti.Count -eq 0)"));
});

test('i passi che falliscono non fermano gli altri; gli esiti si stampano sempre; il budget dei cicli e un limite di sicurezza', () => {
  assert.ok(/\} catch \{\s*Write-Host "!! ciclo di \$\(\$x\.progetto\): errore/.test(codice));
  assert.ok(/\} catch \{\s*Write-Host "!! prova: errore/.test(codice));
  assert.ok(/\} finally \{[\s\S]*Esiti[\s\S]*Stop-Transcript/.test(codice));
  assert.ok(/try \{ Start-Transcript[^\n]*\} catch \{ \}/.test(codice));
  assert.ok(codice.includes('$inizioCicli.AddHours($OreCicli)'));
});

test('riepilogo delle finestre solo sulle campagne dei cicli di questo lancio: elenco esplicito, mai "tutte" o "ultima"', () => {
  assert.ok(codice.includes("^replay-(\\d{8}-\\d{6})$"));
  assert.ok(codice.includes('AddMinutes(-2)') && codice.includes('[string]::CompareOrdinal($Matches[1], $soglia) -ge 0'));
  assert.ok(codice.includes('Test-Path -LiteralPath (Join-Path $Risultati $_)'), 'solo campagne che esistono');
  assert.ok(codice.includes('campagna-docker-$marca-campagne.txt'), 'elenco salvato, per unirlo a quello della campagna finale');
  assert.ok(!/-Campagna\s+['"]?(tutte|ultima)/.test(codice));
  // i giudizi della tabella
  for (const g of ['valida come le altre', 'baseline utilizzabile, storia non completata', 'baseline utilizzabile, ciclo non eseguito', 'avviata, ma la suite non parte (nessuna risposta sulla porta dei test)', 'suite eseguita, nessun test passa', 'in esecuzione, ma nessuna porta applicativa risponde', 'non parte: ']) assert.ok(codice.includes(g), g);
  assert.ok(codice.includes('$c.complete -ge 2'), 'valida = baseline piu almeno una versione storica completa');
});

test('-SoloMostra stampa i comandi e basta: prima di cartelle, stato e trascrizione, e termina con return', () => {
  const i = codice.indexOf('if ($SoloMostra) {');
  const fine = codice.indexOf('New-Item -ItemType Directory');
  assert.ok(i >= 0 && fine > i);
  const corpo = codice.slice(i, fine);
  assert.ok(/\n\s*return\s*\n\}/.test(corpo));
  for (const vietato of ['Set-Content', 'Add-Content', 'Start-Transcript', '& $prova', '& $ciclo', '& $e2e']) assert.ok(!corpo.includes(vietato), `${vietato} non nel blocco SoloMostra`);
  assert.ok(codice.indexOf('Start-Transcript') > fine && codice.indexOf('Set-Content') > fine);
});

test('Campagna-Docker.ps1 e nel pacchetto e nella documentazione', () => {
  assert.ok(fs.existsSync(path.join(radice, 'strumenti', 'Campagna-Docker.ps1')));
  assert.ok(leggi('README.md').includes('Campagna-Docker.ps1'), 'README');
  assert.ok(leggi('docs/CHANGELOG.md').includes('Campagna-Docker.ps1'), 'CHANGELOG');
  assert.ok(leggi('PROTOCOLLO.md').includes('Campagna-Docker.ps1'), 'PROTOCOLLO');
});

test('nessuna variabile seguita da due punti dentro le virgolette: PowerShell la legge come un ambito ("$versione:" rifiuta il file intero)', () => {
  const ambiti = new Set(['env', 'script', 'global', 'local', 'private', 'using', 'variable', 'function', 'alias', 'workflow']);
  const file = ['E2EReplay.ps1', ...fs.readdirSync(path.join(radice, 'strumenti')).filter((f) => f.endsWith('.ps1')).map((f) => `strumenti/${f}`)];
  assert.ok(file.length >= 5);
  const trovati = [];
  for (const f of file) {
    leggi(f).split(/\r?\n/).forEach((riga, i) => {
      if (/^\s*#/.test(riga)) return;
      const fuoriDalleSingole = riga.replace(/'[^'\n]*'/g, "''"); // una stringa tra apici singoli non interpreta le variabili
      for (const m of fuoriDalleSingole.matchAll(/(?<!`)\$([A-Za-z_]\w*):/g)) {
        if (!ambiti.has(m[1].toLowerCase())) trovati.push(`${f}:${i + 1}: $${m[1]}:`);
      }
    });
  }
  assert.deepStrictEqual(trovati, [], `scrivere \${nome}: invece di $nome: -> ${trovati.join('; ')}`);
  // la regola riconosce davvero la riga che aveva rotto 1.2.3
  const vecchia = 'Write-Host "Campagna Docker con E2EReplay $versione: comandi"';
  assert.ok(/(?<!`)\$([A-Za-z_]\w*):/.test(vecchia.replace(/'[^'\n]*'/g, "''")));
  assert.ok(!/(?<!`)\$([A-Za-z_]\w*):/.test('Write-Host "Campagna Docker con E2EReplay ${versione}: comandi"'));
});
