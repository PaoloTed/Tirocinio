'use strict';
// Pulizia delle dipendenze dopo un'applicazione e stato dell'installazione: uno stato valido non deve restare accanto a una node_modules a meta.
// Caso reale (prova su volume nuovo, 14 novembre): pulizia o installazione interrotte, poi "next: not found" perche l'installazione risultava fatta.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const P = require('../src/processi.cjs');

const nuovoRepo = () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-pul-'));
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'app', 'node_modules', '.bin'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'app', 'node_modules', '.bin', 'next'), 'x');
  fs.writeFileSync(path.join(repo, '.git', 'e2ereplay-installazione.json'), '{"impronta":"abc"}');
  return repo;
};

test('rimuoviDipendenzeApp: toglie lo stato dell\'installazione e node_modules', () => {
  const repo = nuovoRepo();
  fs.writeFileSync(path.join(repo, '.git', 'facile-installazione.json'), '{}');
  assert.strictEqual(P.rimuoviDipendenzeApp(repo, path.join(repo, 'app')), true);
  assert.ok(!fs.existsSync(path.join(repo, 'app', 'node_modules')));
  assert.ok(!fs.existsSync(path.join(repo, '.git', 'e2ereplay-installazione.json')));
  assert.ok(!fs.existsSync(path.join(repo, '.git', 'facile-installazione.json')));
  assert.ok(fs.existsSync(path.join(repo, '.git')), 'il repository resta');
  assert.strictEqual(P.rimuoviDipendenzeApp(repo, path.join(repo, 'app')), true, 'ripetibile: niente da togliere');
});

test('rimuoviDipendenzeApp: se la rimozione di node_modules si interrompe lo stato e gia tolto (e l\'errore non si propaga)', () => {
  const repo = nuovoRepo();
  const originale = fs.rmSync;
  fs.rmSync = (p, o) => {
    if (String(p).endsWith('node_modules')) throw new Error('interrotta');
    return originale(p, o);
  };
  let esito;
  try {
    esito = P.rimuoviDipendenzeApp(repo, path.join(repo, 'app'));
  } finally {
    fs.rmSync = originale;
  }
  assert.strictEqual(esito, false);
  assert.ok(fs.existsSync(path.join(repo, 'app', 'node_modules')), 'node_modules e rimasta (a meta)');
  assert.ok(!fs.existsSync(path.join(repo, '.git', 'e2ereplay-installazione.json')), 'ma lo stato non c\'e piu: la prossima volta si reinstalla');
});

test('installa: prima di una nuova installazione lo stato precedente viene tolto (codice)', () => {
  const sorgente = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.cjs'), 'utf8');
  const i = sorgente.indexOf('async installa(sha)');
  const corpo = sorgente.slice(i, sorgente.indexOf('versionePlaywright()', i));
  const iTogli = corpo.indexOf('togliStatoInstallazione(this.repo)');
  const iEsegui = corpo.indexOf('await esegui(cmd');
  assert.ok(iTogli > 0 && iEsegui > 0 && iTogli < iEsegui, 'lo stato si toglie prima del comando di installazione');
  const iRiuso = corpo.indexOf('riusata: true');
  assert.ok(iRiuso > 0 && iRiuso < iTogli, 'l\'installazione gia fatta si riusa prima di togliere lo stato');
});

test('finestre senza campagne: il messaggio dice dove ha cercato e cosa fare (non solo l\'uso)', () => {
  const vuota = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-vuota-'));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'e2ereplay.cjs'), 'finestre', '--tutte', vuota], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.ok(r.stderr.includes(`Nessuna campagna`) && r.stderr.includes(vuota), r.stderr);
  assert.match(r.stderr, /copiate in questa cartella|-Risultati/);
  assert.match(r.stderr, /Uso: node e2ereplay\.cjs finestre/);
});
