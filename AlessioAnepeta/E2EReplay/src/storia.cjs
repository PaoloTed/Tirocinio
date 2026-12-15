'use strict';
// Data e tipo dei commit delle versioni visitate.
//
// "20 versioni" non dice quanto tempo coprano, e un commit che tocca la cartella dell'applicazione puo essere solo un aggiornamento delle dipendenze
// oppure un semplice commit di rilascio (cambio del numero di versione). Qui si legge dal clone, per ogni commit:
//   data   data del commit (committer date, formato ISO 8601 di Git: %cI). Per un commit portato da un altro ramo o riscritto non e la data in cui e stato scritto.
//   tipo   solo_dipendenze      i soli file modificati nella cartella sono manifest o lockfile e le dipendenze sono davvero cambiate
//                               (un lockfile modificato, oppure un campo di dipendenze di package.json diverso: dependencies, devDependencies, ...)
//          solo_manifest        solo package.json modificato, senza cambi nei campi delle dipendenze (tipico: commit di rilascio, cambio di versione o di script)
//          codice_e_dipendenze  dipendenze cambiate insieme ad altri file
//          codice               nessun cambio di dipendenze (anche solo test, configurazione o altri campi di package.json)
//          nessun_file          nessun file modificato nella cartella (per esempio un merge)
//          sconosciuto          non determinabile (commit senza genitore o al confine di un clone superficiale)
//   file   numero di file modificati nella cartella rispetto al primo genitore (esclusi i .md, come nell'elenco delle versioni)
//   dipendenze  true/false/null: le dipendenze sono cambiate (null = non verificabile: package.json non leggibile dal clone)
// Limite: se il lockfile sta in una cartella superiore a quella dell'applicazione (rischio "lock_in_cartella_superiore") un aggiornamento delle dipendenze
// non compare tra i file visti e il commit risulta "codice" o "nessun_file".
// La lista dei file usa solo gli alberi dei commit (nessuna ricerca di rinominazioni): funziona anche nei cloni senza contenuto dei file (--filter=blob:none);
// i package.json si leggono con "git show" (se il contenuto manca e la rete non c'e, il confronto resta null e il tipo si ricava dai soli nomi dei file).
const fs = require('node:fs');
const path = require('node:path');
const { git } = require('./ispezione.cjs');

const LOCKFILE = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock']);
const MANIFEST = 'package.json';
const FILE_DIPENDENZE = new Set([MANIFEST, ...LOCKFILE]);
const CAMPI_DIPENDENZE = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies', 'bundledDependencies', 'bundleDependencies', 'overrides', 'resolutions', 'packageManager'];
const MS_GIORNO = 86400000;

const nomeFile = (x) => path.posix.basename(x);

// Serializzazione con chiavi ordinate: un cambio di ordine delle chiavi non conta come cambio di dipendenze.
function canonico(v) {
  if (Array.isArray(v)) return v.map(canonico);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonico(v[k])]));
  return v;
}

// Le dipendenze dichiarate da due versioni di un package.json (testi JSON) sono diverse? null se uno dei due non si legge.
function dipendenzeDiverse(prima, dopo) {
  let a;
  let b;
  try {
    a = prima === null || prima === '' ? {} : JSON.parse(prima);
    b = dopo === null || dopo === '' ? {} : JSON.parse(dopo);
  } catch {
    return null;
  }
  if (!a || typeof a !== 'object' || !b || typeof b !== 'object') return null;
  return CAMPI_DIPENDENZE.some((c) => JSON.stringify(canonico(a[c])) !== JSON.stringify(canonico(b[c])));
}

// Tipo di un commit dai file modificati e da "le dipendenze sono cambiate" (true/false/null = non verificabile).
function tipoCommit(files, dipendenze = null) {
  const f = (files || []).filter(Boolean);
  if (!f.length) return 'nessun_file';
  const soloManifestELock = f.every((x) => FILE_DIPENDENZE.has(nomeFile(x)));
  const lock = f.some((x) => LOCKFILE.has(nomeFile(x)));
  const dip = lock ? true : dipendenze;
  if (soloManifestELock) return dip === true ? 'solo_dipendenze' : 'solo_manifest';
  return dip === true ? 'codice_e_dipendenze' : 'codice';
}

// { data, tipo, file, dipendenze } di un commit letto da un clone; null se il commit non si trova.
function infoCommit(repo, sha, rel = '.') {
  if (!repo || !sha || !fs.existsSync(path.join(repo, '.git'))) return null;
  const d = git(repo, ['show', '-s', '--format=%cI', sha], { tollera: true });
  const data = d ? d.trim().split('\n')[0] : '';
  if (!data) return null;
  const elenco = git(repo, ['diff', '--name-only', '--no-renames', `${sha}^`, sha, '--', rel || '.', ':(exclude)*.md'], { tollera: true });
  if (elenco === null) return { data, tipo: 'sconosciuto', file: null, dipendenze: null };
  const files = elenco.split('\n').map((x) => x.trim()).filter(Boolean);
  // Dipendenze cambiate: un lockfile modificato basta; altrimenti si confrontano i campi dei package.json modificati.
  let dipendenze = files.some((x) => LOCKFILE.has(nomeFile(x))) ? true : false;
  if (!dipendenze) {
    for (const m of files.filter((x) => nomeFile(x) === MANIFEST)) {
      // Un file assente in una delle due versioni (aggiunto o tolto) si legge come vuoto; un file presente ma non leggibile (contenuto non scaricato) rende il confronto null.
      const leggi = (rif) => {
        const presente = git(repo, ['ls-tree', '--name-only', rif.split(':')[0], '--', m], { tollera: true });
        if (presente === null) return undefined;
        if (!presente.trim()) return '';
        const t = git(repo, ['show', rif], { tollera: true, timeoutMs: 60000 });
        return t === null ? undefined : t;
      };
      const prima = leggi(`${sha}^:${m}`);
      const dopo = leggi(`${sha}:${m}`);
      const diverse = prima === undefined || dopo === undefined ? null : dipendenzeDiverse(prima, dopo);
      if (diverse === true) {
        dipendenze = true;
        break;
      }
      if (diverse === null) dipendenze = null;
    }
  }
  return { data, tipo: tipoCommit(files, dipendenze), file: files.length, dipendenze };
}

const giorniTra = (da, a) => (da && a ? Math.round(((Date.parse(a) - Date.parse(da)) / MS_GIORNO) * 10) / 10 : null);

const mediana = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
};

// Riassunto del tempo coperto da una serie di versioni: [{ ordine, sha, data, tipo }] (ordine 0 = piu recente).
function riassuntoStoria(versioni) {
  const conData = versioni.filter((v) => v.data).sort((a, b) => Date.parse(a.data) - Date.parse(b.data));
  const intervalli = [];
  for (let i = 1; i < conData.length; i++) intervalli.push(giorniTra(conData[i - 1].data, conData[i].data));
  const tipi = {};
  for (const v of versioni) if (v.tipo) tipi[v.tipo] = (tipi[v.tipo] || 0) + 1;
  return {
    versioni: versioni.length,
    conData: conData.length,
    primaData: conData.length ? conData[0].data : null,
    ultimaData: conData.length ? conData[conData.length - 1].data : null,
    giorniCoperti: conData.length > 1 ? giorniTra(conData[0].data, conData[conData.length - 1].data) : null,
    medianaGiorniTraVersioni: mediana(intervalli),
    massimoGiorniTraVersioni: intervalli.length ? Math.max(...intervalli) : null,
    tipi,
  };
}

// File accanto ai risultati di una applicazione: { sha: { data, tipo, file } }. Si scrive alla fine di una campagna e,
// per le campagne vecchie, la prima volta che "finestre" trova i cloni (--lavoro).
const FILE_COMMIT_INFO = 'commit-info.json';

function leggiCommitInfo(dirApp) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dirApp, FILE_COMMIT_INFO), 'utf8'));
  } catch {
    return {};
  }
}

function scriviCommitInfo(dirApp, mappa) {
  try {
    fs.writeFileSync(path.join(dirApp, FILE_COMMIT_INFO), JSON.stringify(mappa, null, 2));
    return true;
  } catch {
    return false;
  }
}

// Calcola (e salva) data e tipo dei commit indicati che non sono ancora nel file; non lancia eccezioni: la campagna non deve fermarsi per questo.
function completaCommitInfo(dirApp, repo, rel, shas) {
  const mappa = leggiCommitInfo(dirApp);
  let nuovi = 0;
  for (const sha of shas) {
    if (!sha || mappa[sha]) continue;
    let info = null;
    try {
      info = infoCommit(repo, sha, rel);
    } catch {
      info = null;
    }
    if (info) {
      mappa[sha] = info;
      nuovi++;
    }
  }
  if (nuovi) scriviCommitInfo(dirApp, mappa);
  return { mappa, nuovi };
}

module.exports = { tipoCommit, dipendenzeDiverse, infoCommit, giorniTra, mediana, riassuntoStoria, leggiCommitInfo, scriviCommitInfo, completaCommitInfo, FILE_DIPENDENZE, FILE_COMMIT_INFO };
