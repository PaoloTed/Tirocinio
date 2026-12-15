'use strict';
// Esecuzione di comandi con limite di tempo, log su file e arresto dell'intero albero di processi.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

// Quoting minimo, valido sia per sh sia per cmd.exe con percorsi e argomenti ordinari.
function quota(arg) {
  const s = String(arg);
  if (/^[\w@%+=:,./\\-]+$/.test(s)) return s;
  return '"' + s.replace(/"/g, '\\"') + '"';
}
const comando = (...parti) => parti.map(quota).join(' ');

function arresta(figlio) {
  if (!figlio || figlio.exitCode !== null || figlio.signalCode) return Promise.resolve();
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(figlio.pid), '/T', '/F'], { windowsHide: true, timeout: 15000 });
    return Promise.resolve();
  }
  const manda = (sig) => {
    try {
      process.kill(-figlio.pid, sig);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
    }
  };
  manda('SIGTERM');
  return attendi(2500).then(() => manda('SIGKILL'));
}

function apriLog(log, intestazione) {
  if (!log) return null;
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const fd = fs.openSync(log, 'a');
  fs.writeSync(fd, `\n$ ${intestazione}\n`);
  return fd;
}

// Esegue un comando e attende la fine (o il timeout). Non lancia eccezioni: restituisce l'esito.
function esegui(cmd, { cwd, env = {}, timeoutMs = 600000, log = null } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const fd = apriLog(log, cmd);
    let scaduto = false;
    let figlio;
    try {
      figlio = spawn(cmd, {
        cwd,
        env: { ...process.env, ...env },
        shell: true,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', fd ?? 'ignore', fd ?? 'ignore'],
      });
    } catch (e) {
      if (fd !== null) fs.closeSync(fd);
      return resolve({ codice: null, scaduto: false, durataMs: 0, errore: e.message });
    }
    const timer = setTimeout(() => {
      scaduto = true;
      arresta(figlio);
    }, Math.max(1000, timeoutMs));
    const fine = (codice, errore) => {
      clearTimeout(timer);
      // Eventuali processi rimasti nel gruppo (server di sviluppo avviati da script) vengono chiusi.
      if (process.platform !== 'win32') {
        try {
          process.kill(-figlio.pid, 'SIGKILL');
        } catch {
          /* gruppo gia terminato */
        }
      }
      if (fd !== null) {
        // Chiusura del comando nel log: un arresto "muto" (nessun output) resta comunque leggibile.
        try {
          fs.writeSync(fd, `\n[fine comando: codice=${codice} scaduto=${scaduto} durata=${Math.round((Date.now() - t0) / 1000)}s${errore ? ' errore=' + errore : ''}]\n`);
        } catch {
          /* il log e facoltativo */
        }
        fs.closeSync(fd);
      }
      resolve({ codice, scaduto, durataMs: Date.now() - t0, errore: errore || null });
    };
    figlio.once('error', (e) => fine(null, e.message));
    figlio.once('close', (codice) => fine(codice));
  });
}

// Avvia un processo di lunga durata (server) e restituisce un oggetto per fermarlo.
function avviaServer(cmd, { cwd, env = {}, log = null } = {}) {
  const fd = apriLog(log, cmd);
  const figlio = spawn(cmd, {
    cwd,
    env: { ...process.env, ...env },
    shell: true,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', fd ?? 'ignore', fd ?? 'ignore'],
  });
  const job = { figlio, terminato: false, codice: null };
  figlio.once('close', (c) => {
    job.terminato = true;
    job.codice = c;
    if (fd !== null) fs.closeSync(fd);
  });
  figlio.once('error', () => {
    job.terminato = true;
  });
  job.ferma = async () => {
    await arresta(figlio);
  };
  return job;
}

function portaAperta(porta, host = '127.0.0.1', timeoutMs = 1000) {
  return new Promise((resolve) => {
    const s = net.connect({ port: porta, host });
    const fine = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs, () => fine(false));
    s.once('connect', () => fine(true));
    s.once('error', () => fine(false));
  });
}

async function attendiPorta(porta, timeoutMs, job) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (job && job.terminato) return false;
    if ((await portaAperta(porta, '127.0.0.1')) || (await portaAperta(porta, '::1'))) return true;
    await attendi(1000);
  }
  return false;
}

function codaLog(file, righe = 25) {
  try {
    const t = fs.readFileSync(file, 'utf8');
    return t.split(/\r?\n/).slice(-righe).join('\n');
  } catch {
    return '';
  }
}

// Riconosce le cause piu frequenti di blocco a partire dal testo del log.
// L'ordine conta: prima gli errori specifici (shell Unix, lockfile), poi quelli generici.
const UNIX_CMD = 'rm|cp|mv|cat|ls|grep|sed|awk|chmod|exec|export|touch|ln|sh|bash|\\.';
function causaDaLog(testo) {
  const t = String(testo || '');
  if (/WSL.*ERROR|execvpe\(\/bin\/bash\)|'bash' is not recognized|"bash" non è riconosciuto|bash: command not found/i.test(t)) return 'shell_unix_assente';
  if (new RegExp(`["']?[A-Z][A-Z0-9_]{2,}["']?\\s+(non è riconosciuto|is not recognized)|["'](${UNIX_CMD})["']\\s+(non è riconosciuto|is not recognized)`).test(t)) return 'sintassi_unix_su_windows';
  if (/Your lockfile needs to be updated|npm ci can only install packages when|package-lock\.json.*(are|is) not in sync|code EUSAGE|Missing: .* from lock file|lockfile.*out of date/i.test(t)) return 'lockfile_non_coerente';
  if (/EBADENGINE|Unsupported engine|engine "node" is incompatible|npm error notsup|Not compatible with your version of node|Unexpected identifier 'assert'|with \{ type: 'json' \}|ERR_REQUIRE_ESM|ERR_UNKNOWN_FILE_EXTENSION|digital envelope routines|ERR_OSSL_EVP_UNSUPPORTED/i.test(t)) return 'versione_node';
  if (/ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|getaddrinfo|Could not resolve host|EAI_FAIL|network timeout/i.test(t)) return 'rete';
  if (/ENOSPC|no space left/i.test(t)) return 'disco_pieno';
  if (/node-gyp|gyp ERR|node-pre-gyp ERR|MSBuild|Could not find any Visual Studio|prebuild-install|make: not found/i.test(t)) return 'modulo_nativo';
  if (/ERESOLVE/i.test(t)) return 'dipendenze_incompatibili';
  if (/xvfb-run: error/i.test(t)) return 'display_virtuale_non_disponibile';
  if (/ENOENT: no such file or directory, (open|stat|lstat|scandir|readdir|access)\b/i.test(t) && !/is not recognized as an internal|command not found|: not found|spawn \S+ ENOENT/i.test(t)) return 'file_mancante';
  if (/is not recognized as an internal|non è riconosciuto come comando|command not found|: not found|ENOENT/i.test(t)) return 'comando_assente';
  return 'altro';
}

// Le righe piu informative di un log: gli errori veri, non solo la coda (che spesso contiene solo testo di aiuto di npm).
const RIGA_UTILE = /(^|\s)(npm )?(error|ERR!)\b|Error:|ERR_|notsup|Required:|Actual:|Missing:|non è riconosciuto|is not recognized|Cannot find module|gyp ERR!|lockfile|ELIFECYCLE|EUSAGE|engine "node"|ESOCKETTIMEDOUT|WSL|Failed|failed/i;
function motivoDaLog(file, { max = 700 } = {}) {
  let righe = [];
  try {
    righe = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((r) => r.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '').trim()).filter(Boolean);
  } catch {
    return '';
  }
  const utili = [];
  for (const r of righe) if (RIGA_UTILE.test(r) && !/A complete log of this run|npm help |^npm error (aliases|Run )/.test(r) && !utili.includes(r)) utili.push(r.slice(0, 160));
  const scelte = [...utili.slice(0, 7), ...utili.slice(-3)].filter((r, i, a) => a.indexOf(r) === i);
  const testo = (scelte.length ? scelte : righe.slice(-6)).join(' | ');
  return testo.slice(0, max);
}

// Versioni di Node con cui il tool e le applicazioni da provare funzionano.
// Provate: 20 (consigliata) e 22 (con un flag aggiunto dal tool). Node 24 e incompatibile con le versioni vecchie
// di Playwright molto diffuse nei repository: la raccolta dei test si blocca o non trova test (riprodotto).
function controllaVersioneNode(versione) {
  const major = Number(String(versione).replace(/^v/, '').split('.')[0]);
  if (major < 18) return { ok: false, messaggio: `Node ${versione} e troppo vecchio: servono Node 18, 20 o 22 (consigliato 20).` };
  if (major > 22) return { ok: false, messaggio: `Node ${versione} non e supportato: con le versioni vecchie di Playwright la raccolta dei test si blocca. Usare Node 20 (consigliato) o 22, ad esempio con -Node <percorso\\node.exe>.` };
  return { ok: true, messaggio: major === 20 ? '' : `Node ${versione}: funziona, ma la versione provata di piu e la 20.` };
}

// Un test o la config importano il risultato di una build (dist, build, lib, out) che non esiste ancora.
const MANCA_ARTEFATTO = /Cannot find module ['"]?[^\n'"]*[\\/](dist|build|lib|out|storybook-static|\.next|generated)[\\/]/i;
const mancaArtefatto = (testo) => MANCA_ARTEFATTO.test(String(testo || ''));

// Nomi dei pacchetti (campo "name" di package.json) dalla cartella di installazione fino alla radice del repository, dal piu interno al piu esterno.
// Serve quando l'installazione parte da una sottocartella di un workspace npm (openmct: e2e = "openmct-e2e", radice = "openmct"): npm esegue gli
// script del pacchetto radice (prepare, postinstall) con il nome della radice, non con quello della sottocartella.
function nomiPacchettiSuperiori(dirInst, dirRepo) {
  const nomi = [];
  let d = path.resolve(dirInst);
  const stop = path.resolve(dirRepo || dirInst);
  for (let i = 0; i < 12; i++) {
    try {
      const n = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).name;
      if (n && !nomi.includes(n)) nomi.push(n);
    } catch {
      /* package.json assente o illeggibile in questa cartella */
    }
    if (d === stop || path.dirname(d) === d) break;
    d = path.dirname(d);
  }
  return nomi;
}
const comeElenco = (nomeRadice) => (Array.isArray(nomeRadice) ? nomeRadice : nomeRadice ? [nomeRadice] : []).filter(Boolean);

// Vero se l'installazione e fallita in uno script del progetto stesso (prepare, postinstall...) e non in una dipendenza.
// In quel caso le dipendenze sono gia al loro posto e si puo riprovare senza eseguire gli script.
// nomeRadice: il nome del pacchetto di installazione oppure un elenco di nomi (cartella di installazione e cartelle superiori).
function scriptRadiceFallito(testo, { gestore, nomeRadice = null } = {}) {
  const t = String(testo || '').replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
  if (gestore === 'npm') {
    const nomi = comeElenco(nomeRadice);
    if (!nomi.length) return false;
    const intest = [...t.matchAll(/^> ((?:@[^\s/@]+\/)?[^\s/@]+)@\S+ (?:preinstall|install|postinstall|prepublish|preprepare|prepare|postprepare)\s*$/gm)];
    const ultima = intest[intest.length - 1];
    return Boolean(ultima) && nomi.includes(ultima[1]) && /npm (?:ERR!|error) (?:code|command failed)/.test(t);
  }
  if (gestore === 'yarn') return /Building fresh packages/.test(t) && /error Command failed/.test(t) && !/error [^\n]*node_modules[\\/]/.test(t);
  if (gestore === 'pnpm') return /^\. (?:preinstall|install|postinstall|prepare): Failed/m.test(t);
  return false;
}

// Perche il ripiego "installazione senza script" si applica o no: serve a leggere un arresto di installazione senza dover rileggere il log.
function diagnosiScriptRadice(testo, { gestore, nomeRadice = null } = {}) {
  const t = String(testo || '').replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
  const intest = [...t.matchAll(/^> ((?:@[^\s/@]+\/)?[^\s/@]+)@\S+ (?:preinstall|install|postinstall|prepublish|preprepare|prepare|postprepare)\s*$/gm)];
  const nomi = comeElenco(nomeRadice);
  return { gestore, nomeRadice: nomi.length === 1 ? nomi[0] : nomeRadice, ultimaIntestazione: intest.length ? intest[intest.length - 1][1] : null, erroreNpm: /npm (?:ERR!|error) (?:code|command failed)/.test(t), byteLog: t.length };
}

// Lo stato dell'installazione (.git/e2ereplay-installazione.json) dice "le dipendenze di questo lockfile sono gia installate". Va tolto PRIMA di toccare
// node_modules (pulizia dopo un'applicazione, nuova installazione): se il processo si interrompe a meta (Ctrl+C, arresto del contenitore) non deve
// restare uno stato valido accanto a una node_modules incompleta (prova su volume nuovo, 14 novembre: "next: not found" perche l'installazione risultava fatta).
function togliStatoInstallazione(repo) {
  for (const nome of ['e2ereplay-installazione.json', 'facile-installazione.json']) fs.rmSync(path.join(repo, '.git', nome), { force: true });
}

// Pulizia delle dipendenze dopo un'applicazione (recupera spazio): prima lo stato, poi node_modules. Facoltativa: un errore non ferma la campagna.
function rimuoviDipendenzeApp(repo, dirInst) {
  try {
    togliStatoInstallazione(repo);
    fs.rmSync(path.join(dirInst, 'node_modules'), { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

// Rimuove tutte le cartelle node_modules sotto una radice (senza entrare in .git ne seguire i collegamenti). Serve dopo un'installazione interrotta:
// npm non riesce a rinominare le cartelle rimaste a meta (ENOTEMPTY). Restituisce quante ne ha tolte.
function rimuoviNodeModules(radice) {
  let tolte = 0;
  const visita = (dir) => {
    let voci = [];
    try {
      voci = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const v of voci) {
      if (!v.isDirectory() || v.name === '.git') continue;
      const p = path.join(dir, v.name);
      if (v.name === 'node_modules') {
        fs.rmSync(p, { recursive: true, force: true });
        tolte++;
      } else visita(p);
    }
  };
  visita(path.resolve(radice));
  return tolte;
}

// Ripiego per un lockfile non allineato al manifest (npm ci, yarn --frozen-lockfile, pnpm --frozen-lockfile): lo stesso comando senza l'obbligo di
// rispettare il lockfile. npm install e yarn install tengono le versioni gia fissate nel lock e risolvono solo le voci non coerenti; la deviazione
// dal protocollo (le dipendenze non sono esattamente quelle del lock del commit) va dichiarata nei risultati. Restituisce null se non si applica.
function comandoLockfileAggiornato(cmd) {
  const c = String(cmd || '');
  if (/^npm ci\b/.test(c)) return c.replace(/^npm ci\b/, 'npm install');
  if (/--frozen-lockfile/.test(c)) return /pnpm/.test(c) ? c.replace('--frozen-lockfile', '--no-frozen-lockfile') : c.replace(/\s*--frozen-lockfile/, '');
  return null;
}

// Termina i processi che ascoltano su una porta (Linux, tipicamente dentro il contenitore). Serve a liberare i server rimasti vivi
// dopo una prova interrotta per tempo: Playwright avvia il suo webServer in un gruppo di processi a parte e, se viene ucciso, quello resta.
// Restituisce i PID terminati. Su altri sistemi non fa nulla.
function terminaProcessiInAscolto(porta, { segnale = 'SIGKILL' } = {}) {
  if (process.platform !== 'linux' || !Number.isInteger(porta)) return [];
  const hex = porta.toString(16).toUpperCase().padStart(4, '0');
  const inodi = new Set();
  for (const f of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let testo;
    try {
      testo = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    for (const riga of testo.split('\n').slice(1)) {
      const c = riga.trim().split(/\s+/);
      if (c.length >= 10 && c[3] === '0A' && c[1].split(':')[1] === hex) inodi.add(c[9]);
    }
  }
  if (!inodi.size) return [];
  const pids = [];
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d) || Number(d) === process.pid) continue;
    try {
      for (const fd of fs.readdirSync(`/proc/${d}/fd`)) {
        const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${d}/fd/${fd}`));
        if (m && inodi.has(m[1])) {
          pids.push(Number(d));
          break;
        }
      }
    } catch {
      /* processo terminato o non leggibile */
    }
  }
  for (const pid of pids) {
    try {
      process.kill(pid, segnale);
    } catch {
      /* gia terminato */
    }
  }
  return pids;
}

module.exports = { terminaProcessiInAscolto, diagnosiScriptRadice, scriptRadiceFallito, nomiPacchettiSuperiori, comandoLockfileAggiornato, rimuoviNodeModules, togliStatoInstallazione, rimuoviDipendenzeApp, motivoDaLog, mancaArtefatto, controllaVersioneNode, attendi, quota, comando, esegui, avviaServer, attendiPorta, portaAperta, codaLog, causaDaLog, arresta };
