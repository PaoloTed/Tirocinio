'use strict';
// Runtime Node: elenco dei Node utilizzabili, scelta per applicazione in base a engines.node e controllo che
// npm giri davvero sul Node scelto. Su Windows npm.cmd usa il node.exe che si trova accanto a se: con un node.exe
// "isolato" e un npm di sistema, npm girerebbe su un altro Node (successo con Node 20 + npm di Node 24).
// Servono quindi distribuzioni portatili COMPLETE (zip ufficiale di nodejs.org: node.exe, npm.cmd e npx.cmd insieme).
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { soddisfaMajor } = require('./classifica.cjs');

function versioneDi(exe) {
  const r = spawnSync(`"${exe}" -v`, { shell: true, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  return r.status === 0 ? String(r.stdout).trim().replace(/^v/, '') : null;
}

// Il Node con cui gira il tool ha la precedenza per la sua versione maggiore; poi quelli configurati.
function runtimeDisponibili(cfg) {
  const out = new Map();
  const proprio = { major: Number(process.versions.node.split('.')[0]), versione: process.versions.node, exe: process.execPath, dir: path.dirname(process.execPath) };
  out.set(proprio.major, proprio);
  for (const exe of Object.values((cfg.node && cfg.node.runtime) || {})) {
    if (!exe || !fs.existsSync(exe)) continue;
    const v = versioneDi(exe);
    if (!v) continue;
    const major = Number(v.split('.')[0]);
    if (!out.has(major)) out.set(major, { major, versione: v, exe, dir: path.dirname(exe) });
  }
  return out;
}

// Sceglie il runtime piu adatto a engines.node. Ordine di preferenza: quello del tool, poi 20, 22, 18.
function scegliRuntime(engine, disponibili, preferito) {
  const ordine = [preferito, 20, 22, 18, ...[...disponibili.keys()].sort((a, b) => b - a)];
  const visti = new Set();
  for (const m of ordine) {
    if (visti.has(m) || !disponibili.has(m)) continue;
    visti.add(m);
    if (!engine || soddisfaMajor(engine, m)) return disponibili.get(m);
  }
  return disponibili.get(preferito) || [...disponibili.values()][0];
}

// Legge l'output di "npm version --json".
function leggiVersioniNpm(testo) {
  try {
    const d = JSON.parse(testo);
    return d && d.npm && d.node ? { npm: String(d.npm), node: String(d.node).replace(/^v/, '') } : null;
  } catch {
    return null;
  }
}

// Verifica che npm, con l'ambiente costruito per il runtime, giri sullo stesso Node del runtime.
function coerenzaNpm(rt, env) {
  const r = spawnSync('npm version --json', { shell: true, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60000, windowsHide: true, cwd: require('node:os').tmpdir() });
  const v = leggiVersioniNpm(r.stdout);
  if (!v) return { ok: null, npm: null, node: null };
  return { ok: v.node === rt.versione, npm: v.npm, node: v.node };
}

const MESSAGGIO_INCOERENZA = (rt, c) =>
  `npm gira su Node ${c.node} ma il runtime scelto e Node ${rt.versione} (${rt.exe}). Su Windows npm.cmd usa il node.exe accanto a se: ` +
  'serve una distribuzione portatile completa (zip ufficiale di nodejs.org, con node.exe e npm.cmd nella stessa cartella).';

// Controllo preliminare del display virtuale: xvfb-run esiste ma non funziona senza xauth (non e installato da install-deps di Playwright).
function controllaXvfb(cfg, { env = process.env, platform = process.platform } = {}) {
  if (!cfg.xvfb || platform !== 'linux') return { ok: true, saltato: true, dettaglio: 'non richiesto' };
  const r = require('node:child_process').spawnSync('xvfb-run -a -s "-screen 0 1280x1024x24" true', { shell: true, encoding: 'utf8', timeout: 30000, env });
  if (r.status === 0) return { ok: true, saltato: false, dettaglio: 'xvfb-run funziona' };
  const msg = `${r.stderr || ''}${r.stdout || ''}`.split('\n').map((x) => x.trim()).filter(Boolean)[0] || `uscita ${r.status}`;
  return { ok: false, saltato: false, dettaglio: msg };
}

module.exports = { runtimeDisponibili, scegliRuntime, leggiVersioniNpm, coerenzaNpm, MESSAGGIO_INCOERENZA , controllaXvfb };
