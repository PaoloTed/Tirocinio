'use strict';
// Ricette per applicazione: preparazione scritta una volta sola quando l'avvio standard non basta, ma poi l'analisi dello storico
// procede da sola. File: dati/ricette.json (oppure --ricette <file>). Chiave = "owner/repo" in minuscolo.
//
//   config         percorso della configurazione Playwright da usare (anche dentro examples/, o tra piu configurazioni)
//   prima          comando o elenco di comandi eseguiti nella cartella di installazione, dopo l'installazione e prima della raccolta
//                  dei test, per OGNI versione (baseline e storico): es. il build di un'estensione
//   installazione  comando che sostituisce quello di installazione (es. Yarn moderno: "corepack enable && yarn install --immutable")
//   env            variabili d'ambiente aggiunte a installazione, ricetta, raccolta, avvio e suite
//   budget         limiti di tempo/versioni per questa applicazione: appMin, installazioneMin, baselineMin, versioneMin, buildMin, serverMin, massimoVersioni,
//                  profonditaRicerca (quanti commit scaricare per cercare quelli che toccano la cartella dell'applicazione: predefinito 300)
//   note           testo libero (provenienza della ricetta, dubbi)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CHIAVI = new Set(['config', 'prima', 'installazione', 'env', 'budget', 'note']);
const BUDGET = new Set(['appMin', 'installazioneMin', 'baselineMin', 'versioneMin', 'buildMin', 'serverMin', 'massimoVersioni', 'profonditaRicerca']);

const fileRicette = () => process.env.E2EREPLAY_RICETTE || path.join(__dirname, '..', 'dati', 'ricette.json');

function normalizza(progetto, r) {
  const err = (m) => { throw new Error(`Ricetta non valida per ${progetto}: ${m}`); };
  if (!r || typeof r !== 'object' || Array.isArray(r)) err('deve essere un oggetto');
  for (const k of Object.keys(r)) if (!CHIAVI.has(k)) err(`chiave sconosciuta "${k}" (ammesse: ${[...CHIAVI].join(', ')})`);
  const testo = (v, nome) => { if (v !== undefined && typeof v !== 'string') err(`${nome} deve essere un testo`); return v ? v : null; };
  let prima = r.prima === undefined ? [] : r.prima;
  if (typeof prima === 'string') prima = [prima];
  if (!Array.isArray(prima) || prima.some((c) => typeof c !== 'string' || !c.trim())) err('prima deve essere un comando o un elenco di comandi');
  const env = r.env === undefined ? {} : r.env;
  if (typeof env !== 'object' || env === null || Array.isArray(env) || Object.values(env).some((v) => typeof v !== 'string')) err('env deve essere un oggetto di testi');
  const budget = r.budget === undefined ? {} : r.budget;
  if (typeof budget !== 'object' || budget === null || Array.isArray(budget)) err('budget deve essere un oggetto');
  for (const [k, v] of Object.entries(budget)) {
    if (!BUDGET.has(k)) err(`budget: chiave sconosciuta "${k}" (ammesse: ${[...BUDGET].join(', ')})`);
    if (!Number.isFinite(v) || v < 0) err(`budget.${k} deve essere un numero >= 0`);
  }
  return {
    config: testo(r.config, 'config') ? r.config.replace(/\\/g, '/').replace(/^\.\//, '') : null,
    prima: prima.map((c) => c.trim()),
    installazione: testo(r.installazione, 'installazione'),
    env,
    budget,
    note: testo(r.note, 'note'),
  };
}

// Restituisce la ricetta normalizzata dell'applicazione, o null se non ce n'e. Un file non valido e un errore (un refuso non va ignorato).
function caricaRicetta(progetto, file = fileRicette()) {
  if (!fs.existsSync(file)) return null;
  let dati;
  try {
    dati = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`File di ricette non leggibile (${file}): ${e.message}`);
  }
  const mappa = dati.ricette || {};
  const chiave = Object.keys(mappa).find((k) => k.toLowerCase() === String(progetto).toLowerCase());
  return chiave ? normalizza(chiave, mappa[chiave]) : null;
}

// Controlla tutte le ricette del file (usato da "verifica"): restituisce l'elenco dei nomi o lancia l'errore.
function elencaRicette(file = fileRicette()) {
  if (!fs.existsSync(file)) return [];
  const dati = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Object.keys(dati.ricette || {}).map((k) => { normalizza(k, dati.ricette[k]); return k; });
}

const impronta = (ricetta) => (ricetta ? crypto.createHash('sha1').update(JSON.stringify(ricetta)).digest('hex').slice(0, 12) : '');

module.exports = { caricaRicetta, elencaRicette, impronta, fileRicette, normalizza };
