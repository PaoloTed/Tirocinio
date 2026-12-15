'use strict';
// Modo guidato (E2EReplay.ps1 senza argomenti): risposte simulate da standard input, con -SoloMostra (stampa il comando senza eseguirlo).
// Richiede PowerShell (pwsh): altrimenti si salta.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PWSH = ['pwsh', '/opt/pwsh/pwsh'].find((p) => { const r = spawnSync(p, ['-NoProfile', '-Command', '1'], { encoding: 'utf8' }); return r.status === 0; });
const saltare = PWSH ? false : 'PowerShell (pwsh) non disponibile';
const script = path.join(__dirname, '..', 'E2EReplay.ps1');
const guidato = (risposte, extra = []) => {
  const r = spawnSync(PWSH, ['-NoProfile', '-File', script, '-SoloMostra', ...extra], { input: `${risposte.join('\n')}\n`, encoding: 'utf8', env: { ...process.env, USERPROFILE: os.tmpdir() }, timeout: 60000 });
  return { comando: (/^COMANDO: (.*)$/m.exec(r.stdout) || [])[1], uscita: r.stdout + r.stderr, stato: r.status };
};
// Cartella dei risultati con due campagne (la piu recente ha 4 worker); una e del vecchio strumento (facile-*) per verificare che si leggano ancora.
const campagneFinte = () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-guid-'));
  const risultati = path.join(base, 'risultati');
  for (const n of ['facile-20261113-090000', 'replay-20261113-100000']) fs.mkdirSync(path.join(risultati, n, 'app', 'x'), { recursive: true });
  fs.writeFileSync(path.join(risultati, 'replay-20261113-100000', 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: '1.0.0 (2026)', workers: 4 }));
  return risultati;
};

test('guidato: 1) prova rapida', { skip: saltare }, () => {
  assert.strictEqual(guidato(['1']).comando, '.\\E2EReplay.ps1 prova');
  assert.strictEqual(guidato(['']).comando, '.\\E2EReplay.ps1 prova', 'Invio sceglie la prova rapida');
});

test('guidato: 2) campagna sulle eseguibili del catalogo con i valori predefiniti (20 versioni)', { skip: saltare }, () => {
  // versioni, ore, opzioni avanzate: tre Invio
  assert.strictEqual(guidato(['2', '', '', '']).comando, '.\\E2EReplay.ps1 campagna -Lotto eseguibili -Versioni 20 -Ore 12');
});

test('guidato: 3) campagna su un elenco proprio, con opzioni avanzate', { skip: saltare }, () => {
  const g = guidato(['3', 'paperless-ngx/paperless-ngx, fabricjs/fabric.js', '20', '', 's', '210', '4', 's']);
  assert.strictEqual(g.comando, ".\\E2EReplay.ps1 campagna -Solo 'paperless-ngx/paperless-ngx,fabricjs/fabric.js' -Versioni 20 -Ore 2 -MassimoTest 210 -Workers 4 -PulisciVersione");
});

test('guidato: 3) una sola applicazione scelta dal catalogo (la quarta e killedbygoogle)', { skip: saltare }, () => {
  assert.strictEqual(guidato(['3', '', '4', '', '', '']).comando, ".\\E2EReplay.ps1 campagna -Solo 'codyogden/killedbygoogle' -Versioni 20 -Ore 2");
});

test('guidato: risposta non valida richiesta di nuovo; formato dei nomi controllato', { skip: saltare }, () => {
  const g = guidato(['9', '2', '', '', '']);
  assert.match(g.uscita, /Numero non valido/);
  assert.strictEqual(g.comando, '.\\E2EReplay.ps1 campagna -Lotto eseguibili -Versioni 20 -Ore 12');
  const n = guidato(['3', 'solo-nome', 'a/b', '', '', '']);
  assert.match(n.uscita, /Formato: owner\/repo/);
  assert.strictEqual(n.comando, ".\\E2EReplay.ps1 campagna -Solo 'a/b' -Versioni 20 -Ore 2");
});

test('guidato: 4) riprendere l\'ultima campagna', { skip: saltare }, () => {
  assert.strictEqual(guidato(['4']).comando, '.\\E2EReplay.ps1 campagna -Riprendi');
});

test('guidato: 5) riepilogo delle finestre di una campagna o di tutte (le campagne facile-* si vedono ancora)', { skip: saltare }, () => {
  const ris = campagneFinte();
  assert.strictEqual(guidato(['5', '1'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 finestre -Campagna replay-20261113-100000');
  assert.strictEqual(guidato(['5', '2'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 finestre -Campagna facile-20261113-090000');
  assert.strictEqual(guidato(['5', '3'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 finestre -Campagna tutte');
  const lista = guidato(['5', '1'], ['-Risultati', ris]).uscita;
  assert.match(lista, /replay-20261113-100000 {2}\(1 applicazioni, 1\.0\.0, 4 worker\)/, 'nella lista si vedono versione dello strumento e worker');
});

test('guidato: 6) altro: ripeti, confronta, sonda a 4 worker', { skip: saltare }, () => {
  const ris = campagneFinte();
  assert.strictEqual(guidato(['6', '1', '2', '2', '', '1'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 ripeti -Campagna facile-20261113-090000 -Cosa iniziali -Volte 5');
  assert.strictEqual(guidato(['6', '1', '1', '3', '3', '1'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 ripeti -Campagna replay-20261113-100000 -Cosa baseline -Volte 3');
  assert.strictEqual(guidato(['6', '1', '1', '1', '', '2'], ['-Risultati', ris]).comando, '.\\E2EReplay.ps1 ripeti -Campagna replay-20261113-100000 -Cosa transizioni -Volte 5 -Modo suite');
  assert.strictEqual(guidato(['6', '2', '1', '3'], ['-Risultati', ris]).comando, ".\\E2EReplay.ps1 confronta -Campagna 'replay-20261113-100000,tutte'");
  assert.strictEqual(guidato(['6', '3', 'paperless-ngx/paperless-ngx, fabricjs/fabric.js', '20']).comando, ".\\E2EReplay.ps1 esegui -Solo 'paperless-ngx/paperless-ngx,fabricjs/fabric.js' -Workers 4 -Versioni 20");
});

test('guidato: 6) altro: controllo positivo, verifica, catalogo, audit, ricostruzione e shell; nessuna campagna -> messaggio chiaro', { skip: saltare }, () => {
  assert.strictEqual(guidato(['6', '4']).comando, '.\\E2EReplay.ps1 esegui -Caso mathlive-cache-json');
  assert.strictEqual(guidato(['6', '5']).comando, '.\\E2EReplay.ps1 verifica');
  assert.strictEqual(guidato(['6', '6']).comando, '.\\E2EReplay.ps1 catalogo');
  assert.strictEqual(guidato(['6', '7']).comando, '.\\E2EReplay.ps1 audit');
  assert.strictEqual(guidato(['6', '8']).comando, '.\\E2EReplay.ps1 costruisci');
  assert.strictEqual(guidato(['6', '9']).comando, '.\\E2EReplay.ps1 shell');
  const v = guidato(['5'], ['-Risultati', path.join(os.tmpdir(), 'non-esiste-replay')]);
  assert.match(v.uscita, /Nessuna campagna/);
});
