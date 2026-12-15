'use strict';
// Operazioni Git per ispezionare e preparare un repository senza clone completo.
// Si scarica solo il commit richiesto e i suoi alberi (--filter=blob:none): i file vengono letti a richiesta.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { classifica } = require('./classifica.cjs');
const { caricaRicetta, impronta } = require('./ricette.cjs');

const VERSIONE_ISPEZIONE = 9;
const slug = (progetto) => progetto.replace(/[^\w.-]+/g, '__');

function git(dir, args, { timeoutMs = 180000, tollera = false } = {}) {
  try {
    return execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      timeout: timeoutMs,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo', LC_ALL: 'C' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (e) {
    if (tollera) return null;
    const msg = String(e.stderr || e.message || e).trim().split('\n').slice(-3).join(' | ');
    const err = new Error(`git ${args[0]}: ${msg}`);
    err.timeout = e.code === 'ETIMEDOUT' || e.signal === 'SIGTERM';
    throw err;
  }
}

function inizializza(dir, progetto) {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('git', ['init', '-q', dir], { stdio: 'ignore', windowsHide: true });
    git(dir, ['config', 'core.autocrlf', 'false']); // evita differenze fittizie di fine riga nei lockfile
    git(dir, ['config', 'core.longpaths', 'true']);
    git(dir, ['config', 'advice.detachedHead', 'false']);
    git(dir, ['config', 'gc.auto', '0']);
    git(dir, ['remote', 'add', 'origin', `https://github.com/${progetto}.git`]);
  }
}

// Scarica il commit e, se profondita > 1, la sua storia recente (solo commit e alberi).
function scarica(dir, progetto, sha, profondita = 1) {
  inizializza(dir, progetto);
  const ho = git(dir, ['cat-file', '-t', sha], { tollera: true });
  if (profondita <= 1 && ho && ho.trim() === 'commit') return;
  git(dir, ['fetch', '-q', `--depth=${profondita}`, '--filter=blob:none', 'origin', sha], { timeoutMs: 300000 });
}

const albero = (dir, sha) => git(dir, ['ls-tree', '-r', '--name-only', '-z', sha]).split('\0').filter(Boolean);

function leggiAlCommit(dir, sha, percorso) {
  const t = git(dir, ['show', `${sha}:${percorso}`], { tollera: true, timeoutMs: 120000 });
  return t === null ? null : t;
}

const blob = (dir, sha, percorso) => (git(dir, ['rev-parse', '-q', '--verify', `${sha}:${percorso}`], { tollera: true }) || '').trim() || null;

// Ispeziona un candidato e ne restituisce la classificazione (con cache su disco).
function ispeziona(cand, { dirLavoro, nodeMajor, nodeMajors = null, usaCache = true }) {
  const chiaveNode = JSON.stringify(nodeMajors || [nodeMajor]);
  const ricetta = caricaRicetta(cand.progetto);
  const chiaveRicetta = impronta(ricetta);
  const dirApp = path.join(dirLavoro, slug(cand.progetto));
  const fileCache = path.join(dirApp, 'ispezione.json');
  if (usaCache && fs.existsSync(fileCache)) {
    try {
      const c = JSON.parse(fs.readFileSync(fileCache, 'utf8'));
      if (c.commit === cand.commit && c.versione === VERSIONE_ISPEZIONE && c.chiaveNode === chiaveNode && (c.chiaveRicetta || '') === chiaveRicetta) return c;
    } catch {
      /* cache illeggibile: si rifà */
    }
  }
  const dir = path.join(dirApp, 'repo');
  let out;
  try {
    scarica(dir, cand.progetto, cand.commit, 1);
    const files = albero(dir, cand.commit);
    const cache = new Map();
    const leggi = (p) => {
      if (!cache.has(p)) cache.set(p, leggiAlCommit(dir, cand.commit, p));
      return cache.get(p);
    };
    out = { ...classifica({ progetto: cand.progetto, files, leggi, nodeMajor, nodeMajors, ricetta }), fileNellAlbero: files.length };
  } catch (e) {
    // Solo un commit davvero irraggiungibile e un'esclusione; timeout e altri errori sono "non valutato" e non si memorizzano.
    const irraggiungibile = /not our ref|couldn't find remote ref|Repository not found|repository .* not found|does not exist|unadvertised object/i.test(e.message);
    out = {
      progetto: cand.progetto,
      classe: irraggiungibile ? 'escluso' : 'non_valutato',
      punteggio: 0,
      motivi: [{ tipo: 'blocco', codice: irraggiungibile ? 'commit_non_raggiungibile' : e.timeout ? 'ispezione_timeout' : 'ispezione_non_riuscita', dettaglio: e.message.slice(0, 200) }],
    };
  }
  out.commit = cand.commit;
  out.versione = VERSIONE_ISPEZIONE;
  out.chiaveNode = chiaveNode;
  out.chiaveRicetta = chiaveRicetta;
  out.testGui = cand.test_gui_totali ?? null;
  if (out.classe !== 'non_valutato') {
    // Scrittura atomica: un processo che legge mentre un altro scrive non vede mai un file a meta.
    fs.mkdirSync(dirApp, { recursive: true });
    const tmp = `${fileCache}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2));
    fs.renameSync(tmp, fileCache);
  }
  return out;
}

module.exports = { git, slug, scarica, albero, leggiAlCommit, blob, ispeziona, inizializza };
