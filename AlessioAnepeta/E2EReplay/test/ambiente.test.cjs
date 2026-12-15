'use strict';
// Ambiente documentato (1.2.1): oltre a Docker, la versione di Windows, il processore, la memoria e Docker Desktop.
// PowerShell non e disponibile ovunque: qui si controllano testo e struttura dello script; l'esecuzione e provata su Windows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const sorgente = fs.readFileSync(path.join(__dirname, '..', 'E2EReplay.ps1'), 'utf8');

function corpoFunzione(testo, nome) {
  const i = testo.indexOf(`function ${nome} {`);
  assert.ok(i >= 0, `funzione ${nome} non trovata`);
  let livello = 0;
  for (let k = testo.indexOf('{', i); k < testo.length; k++) {
    if (testo[k] === '{') livello++;
    else if (testo[k] === '}') { livello--; if (livello === 0) return testo.slice(i, k + 1); }
  }
  throw new Error(`funzione ${nome} non chiusa`);
}

test('Info-Host: legge Windows (nome, rilascio, versione, build), processore, memoria, PowerShell e Docker Desktop', () => {
  const f = corpoFunzione(sorgente, 'Info-Host');
  for (const pezzo of ['Win32_OperatingSystem', 'DisplayVersion', 'UBR', 'BuildNumber', 'Win32_Processor', 'TotalVisibleMemorySize', 'PSVersionTable', 'Docker Desktop', 'docker info --format']) {
    assert.ok(f.includes(pezzo), `manca ${pezzo}`);
  }
  // ogni lettura e protetta: un errore non ferma la campagna
  assert.ok((f.match(/\btry\s*\{/g) || []).length >= 3, 'tre blocchi try almeno');
  assert.ok((f.match(/\bcatch\s*\{/g) || []).length >= 3, 'tre blocchi catch almeno');
  assert.ok(/return \$r/.test(f), 'restituisce le righe');
});

test('Info-Host: e richiamata nel file ambiente-docker, subito dopo la versione di Docker, per esegui, ripeti e verifica', () => {
  const blocco = sorgente.slice(sorgente.indexOf('# Documentazione dell\'ambiente'), sorgente.indexOf('$comune = @('));
  assert.ok(blocco.includes("'PC (host):'"), 'intestazione PC (host)');
  assert.ok(blocco.includes('(Info-Host)'), 'chiamata a Info-Host');
  assert.ok(blocco.indexOf('docker version') < blocco.indexOf('(Info-Host)'), 'dopo la versione di Docker');
  assert.ok(blocco.includes("'esegui', 'ripeti', 'verifica'"), 'comandi che documentano l\'ambiente');
});

test('E2EReplay.ps1 resta ASCII e con le graffe bilanciate', () => {
  assert.ok(!/[^\x00-\x7f]/.test(sorgente), 'ASCII puro');
  const senzaStringhe = sorgente.replace(/'[^'\n]*'/g, "''").replace(/"[^"\n]*"/g, '""').replace(/<#[\s\S]*?#>/, '');
  const aperte = (senzaStringhe.match(/\{/g) || []).length;
  const chiuse = (senzaStringhe.match(/\}/g) || []).length;
  assert.strictEqual(aperte, chiuse, `graffe: ${aperte} aperte, ${chiuse} chiuse`);
});
