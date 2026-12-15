'use strict';
// Lavorazione di una singola applicazione: setup uniforme -> baseline -> storico entro un budget.
// Ogni fase ha un tempo massimo proprio, cosi un repository non fattibile viene scartato in pochi minuti.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { esegui, comando, avviaServer, attendiPorta, portaAperta, codaLog, causaDaLog, mancaArtefatto, motivoDaLog, scriptRadiceFallito, diagnosiScriptRadice, nomiPacchettiSuperiori, comandoLockfileAggiornato, rimuoviNodeModules, togliStatoInstallazione, terminaProcessiInAscolto } = require('./processi.cjs');
const { caricaRicetta } = require('./ricette.cjs');
const { scegliRuntime } = require('./runtime.cjs');
const { git, slug, scarica, blob, ispeziona } = require('./ispezione.cjs');
const pw = require('./playwright.cjs');
const { completaCommitInfo } = require('./storia.cjs');

class Arresto extends Error {
  constructor(fase, causa, dettaglio = '') {
    super(`${fase}:${causa}`);
    this.fase = fase;
    this.causa = causa;
    this.dettaglio = dettaglio;
  }
}
const min = (m) => Math.round(m * 60000);
const sha8 = (s) => s.slice(0, 8);
const posix = (p) => p.split(path.sep).join('/');
const hash = (...parti) => crypto.createHash('sha256').update(parti.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(String(p)))).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0))).digest('hex');
const ha = (cmd) => spawnSync(`${cmd} --version`, { shell: true, stdio: 'ignore', windowsHide: true }).status === 0;

function ambienteBase(ctx, rt) {
  const dirNode = rt ? rt.dir : path.dirname(process.execPath);
  const verNode = rt ? rt.versione : process.versions.node;
  const e = {
    CI: ctx.cfg.ci ? 'true' : '',
    HUSKY: '0',
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1',
    PUPPETEER_SKIP_DOWNLOAD: '1',
    CYPRESS_INSTALL_BINARY: '0',
    ADBLOCK: '1',
    DISABLE_OPENCOLLECTIVE: '1',
    FORCE_COLOR: '0',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_cache: path.join(ctx.base, 'cache-npm'),
  };
  if (!ctx.cfg.ci) delete e.CI;
  // Da Node 22.6 lo "strip dei tipi" nativo entra in conflitto con le versioni vecchie di Playwright:
  // il flag esiste solo da quella versione, quindi si aggiunge solo li (su Node 18/20 sarebbe un errore).
  const [ma, mi] = verNode.split('.').map(Number);
  if (ma > 22 || (ma === 22 && mi >= 6)) e.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --no-experimental-strip-types`.trim();
  const davanti = [dirNode];
  // I processi figli (npm, npx, playwright, script di build) devono usare il runtime Node scelto per l'applicazione,
  // non quello che capita per primo nel PATH. Su Windows la variabile si chiama "Path": si rispetta il nome esistente.
  const chiavePath = Object.keys(process.env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  e[chiavePath] = `${davanti.join(path.delimiter)}${path.delimiter}${process.env[chiavePath] || ''}`;
  return e;
}

// Righe del lockfile cambiate dall'installazione di ripiego (aggiunte + rimosse, da git diff --numstat): misura quanto le dipendenze si sono discostate dal lock del commit.
// Dopo la misura il lockfile torna a quello del commit: non resta tra i file tracciati modificati (indicatore di validita) e l'impronta dell'installazione resta coerente.
function misuraERipristinaLock(repo, lockAssoluto) {
  let righe = null;
  try {
    const rel = path.relative(repo, lockAssoluto).split(path.sep).join('/');
    const out = git(repo, ['diff', '--numstat', '--', rel], { tollera: true });
    const m = String(out || '').trim().match(/^(\d+)\s+(\d+)/);
    righe = m ? Number(m[1]) + Number(m[2]) : 0;
    git(repo, ['checkout', '-q', '--', rel], { tollera: true });
  } catch {
    /* misura non disponibile */
  }
  return righe;
}

// Versione maggiore di pnpm per un'applicazione: quella dichiarata in packageManager oppure dedotta dalla versione del lockfile.
function pnpmMajorDi(piano, dirInst) {
  if (piano.pnpmMajor) return piano.pnpmMajor;
  const testa = fs.readFileSync(path.join(dirInst, 'pnpm-lock.yaml'), 'utf8').slice(0, 400);
  const v = (testa.match(/lockfileVersion:\s*'?(\d+)/) || [])[1];
  return v >= 9 ? '9' : v === '6' ? '8' : '7';
}
// Cartella con un comando "pnpm" che esegue la versione giusta. Alcune configurazioni Playwright avviano il server con "pnpm ...": il comando di sistema
// non c'e, e quello di corepack senza packageManager sceglie l'ultima versione disponibile (12.18.0), che il corepack di Node 20.11 non sa eseguire
// (Cannot find module .../pnpm/12.18.0/bin/pnpm.cjs: nx e spacedrive, 14 novembre).
function cartellaShimPnpm(base, major) {
  const dir = path.join(base, `shim-pnpm-${major}`);
  const file = path.join(dir, 'pnpm');
  const contenuto = `#!/bin/sh\nexec npx --yes pnpm@${major} "$@"\n`;
  fs.mkdirSync(dir, { recursive: true });
  let attuale = null;
  try {
    attuale = fs.readFileSync(file, 'utf8');
  } catch {
    /* non c'e ancora */
  }
  if (attuale !== contenuto) fs.writeFileSync(file, contenuto, { mode: 0o755 });
  return dir;
}

function comandoInstallazione(piano, dirInst) {
  // --foreground-scripts: senza, npm nasconde l'output degli script di installazione (prepare, postinstall) e un errore resta muto.
  if (piano.gestore === 'npm') return 'npm ci --no-audit --no-fund --loglevel=error --foreground-scripts';
  if (piano.gestore === 'yarn') return `${ha('yarn') ? 'yarn' : 'npx --yes yarn@1.22.22'} install --frozen-lockfile --non-interactive --network-timeout 300000`;
  const major = pnpmMajorDi(piano, dirInst);
  return `npx --yes pnpm@${major} install --frozen-lockfile`;
}
const comandoScript = (piano, script) => (piano.gestore === 'npm' ? `npm run ${script}` : piano.gestore === 'yarn' ? `${ha('yarn') ? 'yarn' : 'npx --yes yarn@1.22.22'} run ${script}` : `npx --yes pnpm@${piano.pnpmMajor || '8'} run ${script}`);

// ---------------------------------------------------------------------------------------------
class Lavoro {
  constructor(cand, isp, ctx) {
    this.cand = cand;
    this.isp = isp;
    this.ctx = ctx;
    this.piano = isp.piano;
    this.ricetta = caricaRicetta(cand.progetto);
    this.repo = path.join(ctx.lavoroDir, slug(cand.progetto), 'repo');
    this.dirApp = path.join(ctx.outDir, 'app', slug(cand.progetto));
    this.dirInst = path.join(this.repo, this.piano.dirInstallazione);
    this.rt = ctx.runtimePreferito ? ctx.runtime.get(ctx.runtimePreferito) : null;
    this.scadenza = Infinity;
    this.statoInst = path.join(this.repo, '.git', 'e2ereplay-installazione.json');
    // Cloni creati dalla versione precedente dello strumento ("Facile E2EGit"): lo stato dell'installazione si chiamava facile-installazione.json; lo si adotta cosi
    // le dipendenze gia installate non vengono rifatte.
    try {
      const vecchio = path.join(this.repo, '.git', 'facile-installazione.json');
      if (fs.existsSync(vecchio) && !fs.existsSync(this.statoInst)) fs.renameSync(vecchio, this.statoInst);
    } catch { /* nessun clone ancora: niente da adottare */ }
  }
  restante() {
    return Math.min(this.scadenza, this.ctx.scadenzaTotale) - Date.now();
  }
  // Ambiente dei comandi: quello di base piu le variabili della ricetta.
  amb() {
    const e = { ...ambienteBase(this.ctx, this.rt), ...(this.ricetta ? this.ricetta.env : {}) };
    // Applicazioni pnpm su Linux: il comando "pnpm" (usato dai webServer delle configurazioni) e quello della versione del lockfile.
    if (this.piano && this.piano.gestore === 'pnpm' && process.platform === 'linux') {
      try {
        const dir = cartellaShimPnpm(this.ctx.base, pnpmMajorDi(this.piano, this.dirInst));
        const chiave = Object.keys(e).find((k) => k.toLowerCase() === 'path') || 'PATH';
        e[chiave] = `${dir}${path.delimiter}${e[chiave] || ''}`;
      } catch {
        /* lockfile non leggibile: nessuno shim, resta il comportamento precedente */
      }
    }
    return e;
  }
  // Limite di tempo/versioni: quello della ricetta se c'e, altrimenti quello della configurazione.
  bud(nome) {
    const r = this.ricetta ? this.ricetta.budget[nome] : undefined;
    return Number.isFinite(r) ? r : this.ctx.cfg.budget[nome];
  }
  // Comandi "prima" della ricetta: nella cartella di installazione, dopo l'installazione e prima della raccolta dei test.
  async preparaRicetta(sha) {
    if (!this.ricetta || !this.ricetta.prima.length) return;
    for (let i = 0; i < this.ricetta.prima.length; i++) {
      const log = this.log(`ricetta-${sha8(sha)}-${i + 1}.txt`);
      const r = await esegui(this.ricetta.prima[i], { cwd: this.dirInst, env: this.amb(), timeoutMs: this.tempoPer(this.bud('buildMin'), 'preparazione'), log });
      if (r.codice !== 0 || r.scaduto) {
        const coda = codaLog(log, 400);
        throw new Arresto('preparazione', r.scaduto ? 'timeout' : 'ricetta_fallita', `comando ${i + 1} della ricetta: ${this.ricetta.prima[i].slice(0, 80)} | ${motivoDaLog(log)}`);
      }
    }
  }
  tempoPer(capMin, fase) {
    const r = this.restante();
    if (r < 15000) throw new Arresto(fase, 'budget_esaurito', 'tempo residuo insufficiente');
    return Math.min(min(capMin), r);
  }
  log(nome) {
    return path.join(this.dirApp, 'log', nome);
  }

  checkout(sha) {
    this.costruitaPer = null; // il checkout (e la pulizia) cambiano l'albero: la costruzione va rifatta
    git(this.repo, ['reset', '--hard', '-q'], { tollera: true });
    try {
      git(this.repo, ['checkout', '-q', '--force', sha], { timeoutMs: min(10) });
    } catch (e) {
      throw new Arresto('clone', causaDaLog(e.message) === 'altro' ? 'checkout_fallito' : causaDaLog(e.message), e.message.slice(0, 200));
    }
    // Opzione puliziaVersione: senza, i file non tracciati o ignorati da Git (build, dist, test-results) lasciati da una versione precedente
    // restano nella cartella: la baseline gira per prima, quindi una versione piu vecchia potrebbe ereditare file generati da quella piu recente.
    // Con l'opzione si rimuove tutto cio che Git non traccia, node_modules compresa, e si cancella lo stato dell'installazione: la versione si reinstalla
    // da zero. (Una versione precedente conservava node_modules e l'installazione riusata: gli script "prepare" e "postinstall" che generano file fuori da
    // node_modules non rigiravano e Fabric.js non completava nessuna versione storica.)
    if (this.ctx.cfg.puliziaVersione) {
      git(this.repo, ['clean', '-fdxq'], { tollera: true });
      fs.rmSync(this.statoInst, { force: true });
    }
  }

  async installa(sha) {
    const p = this.piano;
    const lock = path.join(this.dirInst, path.basename(p.lockfile));
    const pk = path.join(this.dirInst, 'package.json');
    if (!fs.existsSync(lock) || !fs.existsSync(pk)) throw new Arresto('installazione', 'file_assenti_al_commit', `${p.lockfile} o package.json mancanti`);
    const impronta = hash(fs.readFileSync(lock), fs.readFileSync(pk));
    let stato = {};
    try {
      stato = JSON.parse(fs.readFileSync(this.statoInst, 'utf8'));
    } catch {
      /* primo uso */
    }
    if (stato.impronta === impronta && fs.existsSync(path.join(this.dirInst, 'node_modules'))) return { riusata: true, senzaScript: Boolean(stato.senzaScript), lockfileAggiornato: stato.lockfileAggiornato || null };
    // Da qui l'installazione puo cambiare node_modules: lo stato precedente non vale piu (si riscrive solo a installazione riuscita).
    togliStatoInstallazione(this.repo);
    let cmd = this.ricetta && this.ricetta.installazione ? this.ricetta.installazione : comandoInstallazione(p, this.dirInst);
    let log = this.log(`installazione-${sha8(sha)}.txt`);
    let r;
    for (let tentativo = 1; tentativo <= 2; tentativo++) {
      r = await esegui(cmd, { cwd: this.dirInst, env: this.amb(), timeoutMs: this.tempoPer(this.bud('installazioneMin'), 'installazione'), log });
      if (r.codice === 0 && !r.scaduto) break;
      const coda = codaLog(log, 400);
      const causa = r.scaduto ? 'timeout' : causaDaLog(coda);
      // Un'installazione interrotta prima (rete, tempo) lascia cartelle a meta che npm non riesce a rinominare (lexical, 14 novembre: ENOTEMPTY):
      // si tolgono le node_modules del repository e si riprova.
      const residui = !r.scaduto && /ENOTEMPTY|EEXIST/.test(coda);
      if ((causa !== 'rete' && !residui) || tentativo === 2) break; // si ritenta una sola volta, e solo per problemi di rete o cartelle residue
      if (residui) {
        rimuoviNodeModules(this.repo);
        fs.rmSync(this.statoInst, { force: true });
      }
    }
    // Ripiego sul lockfile non allineato al manifest: bemuse e Magick si fermavano qui. Si riprova senza l'obbligo di rispettare il lock;
    // le versioni gia fissate nel lock restano, cambiano solo le voci non coerenti. La deviazione si registra (righe del lock modificate) e finisce nei risultati.
    let ripiegoLock = null; // comando di ripiego sul lockfile, se e stato usato (anche se poi serve il ripiego senza script: il flag non si perde: difetto trovato su Magick)
    if ((r.codice !== 0 || r.scaduto) && !r.scaduto && !(this.ricetta && this.ricetta.installazione) && causaDaLog(codaLog(log, 400)) === 'lockfile_non_coerente') {
      const cmdAgg = comandoLockfileAggiornato(cmd);
      if (cmdAgg) {
        const logAgg = this.log(`installazione-lockfile-aggiornato-${sha8(sha)}.txt`);
        const rAgg = await esegui(cmdAgg, { cwd: this.dirInst, env: this.amb(), timeoutMs: this.tempoPer(this.bud('installazioneMin'), 'installazione'), log: logAgg });
        // Da qui il comando, il log e l'esito sono quelli del ripiego: lo script del progetto che dovesse fallire e gestito dal ripiego senza script, piu sotto.
        ripiegoLock = cmdAgg;
        cmd = cmdAgg;
        log = logAgg;
        r = rAgg;
      }
    }
    let senzaScript = false;
    let senza = null; // ripiego senza script tentato e fallito: se ne conserva l'esito per l'arresto
    let diagRipiego = ''; // se il ripiego non si applica, il motivo (per l'arresto)
    if ((r.codice !== 0 || r.scaduto) && !r.scaduto) {
      // Fallimento in uno script del progetto stesso (es. prepare che costruisce la libreria): le dipendenze ci sono gia.
      // I nomi da riconoscere sono quelli del pacchetto di installazione e delle cartelle superiori (workspace npm: lo script e della radice).
      const nomiRadice = nomiPacchettiSuperiori(this.dirInst, this.repo);
      const nomeRadice = nomiRadice.length ? nomiRadice : null;
      let testoLog = '';
      try {
        testoLog = fs.readFileSync(log, 'utf8');
      } catch {
        /* log assente */
      }
      if (this.ricetta && this.ricetta.installazione) diagRipiego = 'installazione indicata dalla ricetta: nessun ripiego senza script';
      else if (!scriptRadiceFallito(testoLog, { gestore: p.gestore, nomeRadice })) diagRipiego = `ripiego senza script non applicato ${JSON.stringify(diagnosiScriptRadice(testoLog, { gestore: p.gestore, nomeRadice }))}`;
      if (!(this.ricetta && this.ricetta.installazione) && scriptRadiceFallito(testoLog, { gestore: p.gestore, nomeRadice })) {
        const log2 = this.log(`installazione-senza-script-${sha8(sha)}.txt`);
        const r2 = await esegui(`${cmd} --ignore-scripts`, { cwd: this.dirInst, env: this.amb(), timeoutMs: this.tempoPer(this.bud('installazioneMin'), 'installazione'), log: log2 });
        if (r2.codice === 0 && !r2.scaduto) {
          senzaScript = true;
          r = r2;
        } else {
          senza = { log2, scaduto: r2.scaduto };
        }
      }
    }
    if (r.codice !== 0 || r.scaduto) {
      if (senza && !senza.scaduto) {
        // Anche senza script l'installazione fallisce: la causa utile e quella, non lo script del progetto.
        throw new Arresto('installazione', causaDaLog(codaLog(senza.log2, 400)), `senza script: ${motivoDaLog(senza.log2)} | con script: ${motivoDaLog(log)}`);
      }
      const coda = codaLog(log, 400);
      throw new Arresto('installazione', r.scaduto && causaDaLog(coda) === 'altro' ? 'timeout' : causaDaLog(coda), `${motivoDaLog(log)}${diagRipiego ? ` | ${diagRipiego}` : ''}`);
    }
    // Il ripiego sul lockfile e dichiarato solo a installazione riuscita; le righe del lock cambiate si misurano ora (dopo l'ultimo comando) e il lock torna a quello del commit.
    const lockfileAggiornato = ripiegoLock ? { comando: senzaScript ? `${cmd} --ignore-scripts` : cmd, esito: 'riuscito', righeModificate: misuraERipristinaLock(this.repo, lock) } : null;
    fs.writeFileSync(this.statoInst, JSON.stringify({ impronta, browser: false, sha, senzaScript, lockfileAggiornato }));
    return { riusata: false, durataMs: r.durataMs, senzaScript, lockfileAggiornato };
  }

  versionePlaywright() {
    for (const c of [this.dirInst, path.join(this.repo, this.piano.dirPackage ?? this.piano.dirInstallazione), this.repo, path.join(this.repo, this.piano.dirConfig)]) {
      try {
        return JSON.parse(fs.readFileSync(path.join(c, 'node_modules', '@playwright', 'test', 'package.json'), 'utf8')).version;
      } catch {
        /* prossimo */
      }
    }
    return null;
  }

  // Cartella da cui lanciare Playwright: la radice dell'installazione; se li il comando "playwright" non esiste (workspace con
  // Playwright installato solo nel pacchetto: pnpm, o npm con @playwright/test annidato) si usa la cartella del pacchetto.
  cwdPw() {
    const nomi = process.platform === 'win32' ? ['playwright.cmd', 'playwright'] : ['playwright'];
    const presente = (d) => nomi.some((n) => fs.existsSync(path.join(d, 'node_modules', '.bin', n)));
    if (presente(this.dirInst)) return this.dirInst;
    const pacchetto = path.join(this.repo, this.piano.dirPackage ?? this.piano.dirInstallazione);
    return pacchetto !== this.dirInst && presente(pacchetto) ? pacchetto : this.dirInst;
  }

  argsPw(sotto, extra = []) {
    const cfgRel = posix(path.relative(this.cwdPw(), path.join(this.repo, this.piano.config)));
    // Display virtuale (Linux, opzione xvfb): i test che aprono un browser con finestra (headless: false, estensioni) non partono senza display.
    // Non serve per la sola raccolta (--list) e non cambia il comportamento dei test headless.
    const display = this.ctx.cfg.xvfb && process.platform === 'linux' && sotto === 'test' && !extra.includes('--list') ? 'xvfb-run -a -s "-screen 0 1280x1024x24" ' : '';
    return `${display}npx --no-install playwright ${sotto} -c ${comando(cfgRel)} ${extra.join(' ')}`.trim();
  }
  envTest(fileReport) {
    return { ...this.amb(), PLAYWRIGHT_JSON_OUTPUT_NAME: fileReport, PLAYWRIGHT_JSON_OUTPUT_FILE: fileReport };
  }

  leggiFileReport(fileReport, log) {
    let testo = null;
    try {
      testo = fs.readFileSync(fileReport, 'utf8');
    } catch {
      try {
        testo = fs.readFileSync(log, 'utf8');
      } catch {
        /* nessun report */
      }
    }
    return pw.estraiJson(testo);
  }

  // Elenco dei test (senza eseguirli): verifica la dimensione e individua i progetti/browser.
  async elenca(sha) {
    const file = path.join(this.dirApp, 'tmp', `lista-${sha8(sha)}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.rmSync(file, { force: true });
    const log = this.log(`lista-${sha8(sha)}.txt`);
    const r = await esegui(this.argsPw('test', ['--list', '--reporter=json']), { cwd: this.cwdPw(), env: this.envTest(file), timeoutMs: this.tempoPer(3, 'raccolta'), log });
    const rep = this.leggiFileReport(file, log);
    if (!rep) {
      const coda = codaLog(log, 400);
      const causa = r.scaduto ? 'timeout' : /could not determine executable|not found|Cannot find module/i.test(coda) ? 'playwright_o_modulo_mancante' : causaDaLog(coda);
      throw new Arresto('raccolta', causa, motivoDaLog(log));
    }
    const letto = pw.leggiReport(rep, { repoRoot: this.repo });
    const sel = pw.scegliProgetti(letto.progetti, this.ctx.cfg.browser);
    const scelti = letto.test.filter((t) => sel.tutti || sel.nomi.includes(t.progetto));
    if (!scelti.length) {
      const motivo = [...letto.erroriGlobali, codaLog(log, 12)].join(' | ').replace(/\s+/g, ' ').slice(0, 400);
      throw new Arresto('raccolta', /SyntaxError|Cannot find module|Error:/.test(motivo) && !/No tests found$/.test(motivo.trim()) ? 'errore_nel_caricare_i_test' : 'nessun_test', motivo);
    }
    if (scelti.length > this.ctx.cfg.massimoTest) throw new Arresto('raccolta', 'suite_troppo_grande', `${scelti.length} esecuzioni, limite ${this.ctx.cfg.massimoTest}`);
    return { selezione: sel, totale: scelti.length, progetti: letto.progetti };
  }

  // Elenco dei test; se manca l'esito di una build (es. dist/index.node.cjs) si esegue "build" e si riprova una volta.
  async elencaConBuild(sha) {
    try {
      return await this.elenca(sha);
    } catch (e) {
      if (!(e instanceof Arresto) || e.fase !== 'raccolta' || !mancaArtefatto(e.dettaglio) || this.piano.buildPrima || this.costruisciSempre || !this.haScriptBuild()) throw e;
      this.costruisciSempre = true; // le versioni successive costruiscono subito, senza fallire prima
      await this.preparaBuild(sha, true);
      return this.elenca(sha);
    }
  }

  async installaBrowser(selezione) {
    if (!this.ctx.cfg.installaBrowser) return;
    let stato = {};
    try {
      stato = JSON.parse(fs.readFileSync(this.statoInst, 'utf8'));
    } catch {
      /* stato assente */
    }
    const chiave = selezione.tutti ? 'tutti' : 'chromium';
    if (stato.browser === chiave) return;
    const log = this.log('browser.txt');
    const quali = selezione.tutti ? '' : 'chromium';
    const r = await esegui(`npx --no-install playwright install ${quali}`.trim(), { cwd: this.cwdPw(), env: { ...this.amb(), PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '' }, timeoutMs: this.tempoPer(this.ctx.cfg.budget.browserMin, 'browser'), log });
    if (r.codice !== 0 || r.scaduto) {
      throw new Arresto('browser', r.scaduto ? 'timeout' : causaDaLog(codaLog(log, 400)), motivoDaLog(log));
    }
    stato.browser = chiave;
    fs.writeFileSync(this.statoInst, JSON.stringify(stato));
  }

  haScriptBuild() {
    try {
      const pk = JSON.parse(fs.readFileSync(path.join(this.repo, this.piano.dirPackage ?? this.piano.dirInstallazione, 'package.json'), 'utf8'));
      return Boolean(pk.scripts && pk.scripts.build);
    } catch {
      return false;
    }
  }

  // Esegue "build" se pianificata, oppure se una raccolta precedente ha mostrato che manca il risultato di una build.
  async preparaBuild(sha, forza = false) {
    if (!this.piano.buildPrima && !this.costruisciSempre && !forza) return;
    if (!this.haScriptBuild()) return;
    if (this.costruitaPer === sha) return; // gia costruita per questa versione (la costruzione puo precedere la raccolta)
    const dir = path.join(this.repo, this.piano.dirPackage ?? this.piano.dirInstallazione);
    const log = this.log(`build-${sha8(sha)}.txt`);
    const r = await esegui(comandoScript(this.piano, 'build'), { cwd: dir, env: this.amb(), timeoutMs: this.tempoPer(this.bud('buildMin'), 'preparazione'), log });
    if (r.codice !== 0 || r.scaduto) {
      // pnpm in un workspace: il build di un pacchetto puo richiedere prima quello dei pacchetti da cui dipende (es. packages/utils/dist).
      // Ripiego: "pnpm --filter <pacchetto>... run build" costruisce prima le dipendenze del workspace, nell'ordine giusto.
      const nome = this.piano.gestore === 'pnpm' && dir !== this.dirInst ? this.nomePacchetto(dir) : null;
      if (nome && !r.scaduto) {
        const log2 = this.log(`build-dipendenze-${sha8(sha)}.txt`);
        const r2 = await esegui(`npx --yes pnpm@${this.piano.pnpmMajor || '8'} --filter ${comando(`${nome}...`)} run build`, { cwd: this.dirInst, env: this.amb(), timeoutMs: this.tempoPer(this.bud('buildMin'), 'preparazione'), log: log2 });
        if (r2.codice === 0 && !r2.scaduto) return;
      }
      const coda = codaLog(log, 400);
      throw new Arresto('preparazione', r.scaduto ? 'timeout' : causaDaLog(coda) === 'altro' ? 'build_fallita' : causaDaLog(coda), motivoDaLog(log));
    }
    this.costruitaPer = sha;
  }

  // Installa un canale di browser del sistema (Google Chrome, Microsoft Edge) con "playwright install <canale>" (serve root: dentro il contenitore lo e).
  async installaCanale(canale) {
    const log = this.log(`canale-${canale}.txt`);
    const r = await esegui(`npx --no-install playwright install ${canale}`, { cwd: this.cwdPw(), env: { ...this.amb(), PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '' }, timeoutMs: this.tempoPer(Math.max(this.bud('browserMin'), 10), 'browser'), log });
    if (r.codice !== 0 || r.scaduto) throw new Arresto('browser', r.scaduto ? 'timeout' : 'canale_non_installabile', `playwright install ${canale}: ${motivoDaLog(log)}`);
  }

  nomePacchetto(dir) {
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name || null;
    } catch {
      return null;
    }
  }

  // Esegue la suite e restituisce i risultati; non conta i fallimenti come blocchi.
  // opz: filtri (elenco di "file:riga" per eseguire solo quei test), etichetta (nome dei file di log e report), senzaValidita (le ripetizioni non si scartano come suite non valide)
  async suite(sha, selezione, capMin, opz = {}) {
    const p = this.piano;
    const etichetta = opz.etichetta || sha8(sha);
    const file = path.join(this.dirApp, 'tmp', `report-${etichetta}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.rmSync(file, { force: true });
    const log = this.log(`suite-${etichetta}.txt`);
    // I filtri "file:riga" vanno PRIMA delle opzioni, e i progetti con "--project=nome": "--project" accetta piu valori e un filtro che lo segue
    // verrebbe preso per il nome di un secondo progetto ("Project(s) ... not found", report vuoto): difetto corretto in ripeti.
    const extra = [...(opz.filtri || []).map((f) => comando(f)), '--reporter=json', `--workers=${this.ctx.cfg.workers}`, '--retries=0', `--output=${comando(path.join(this.dirApp, 'artefatti', etichetta))}`];
    if (!selezione.tutti) for (const n of selezione.nomi) extra.push(`--project=${comando(n)}`);
    // Server rimasti vivi da una prova precedente (processi orfani dopo un timeout) occuperebbero la porta ("already used"): si liberano prima e dopo.
    const liberaPorta = (quando) => {
      if (!this.ctx.cfg.liberaPorte || !p.porta) return;
      const k = terminaProcessiInAscolto(p.porta);
      if (k.length) fs.appendFileSync(this.log(`porte-${etichetta}.txt`), `[e2ereplay] ${quando}: terminati ${k.length} processi in ascolto sulla porta ${p.porta} (PID ${k.join(', ')})\n`);
    };
    liberaPorta('prima della suite');
    let server = null;
    if (p.avvio === 'npm_start') {
      if (await portaAperta(p.porta)) throw new Arresto('server', 'porta_occupata', `la porta ${p.porta} e gia in uso`);
      server = avviaServer(comandoScript(p, p.scriptAvvio), { cwd: path.join(this.repo, p.dirPackage ?? p.dirInstallazione), env: this.amb(), log: this.log(`server-${etichetta}.txt`) });
      const su = await attendiPorta(p.porta, min(this.bud('serverMin')), server);
      if (!su) {
        await server.ferma();
        throw new Arresto('server', 'non_risponde', codaLog(this.log(`server-${etichetta}.txt`), 15).slice(-300));
      }
    }
    let r;
    try {
      r = await esegui(this.argsPw('test', extra), { cwd: this.cwdPw(), env: this.envTest(file), timeoutMs: this.tempoPer(capMin, 'suite'), log });
    } finally {
      if (server) await server.ferma();
      liberaPorta('dopo la suite');
    }
    const rep = this.leggiFileReport(file, log);
    if (!rep) {
      const coda = codaLog(log, 30);
      if (!r.scaduto && causaDaLog(coda) === 'display_virtuale_non_disponibile') throw new Arresto('suite', 'display_virtuale_non_disponibile', (/xvfb-run: error[^\n]*/.exec(coda) || [coda.slice(-200)])[0]);
      throw new Arresto('suite', r.scaduto ? 'timeout' : 'report_assente', coda.slice(-400));
    }
    fs.mkdirSync(path.join(this.dirApp, 'report'), { recursive: true });
    fs.writeFileSync(path.join(this.dirApp, 'report', `report-${etichetta}.json.gz`), zlib.gzipSync(JSON.stringify(rep)));
    const letto = pw.leggiReport(rep, { repoRoot: this.repo });
    // Progetti che usano un canale di browser installato nel sistema (channel: "chrome" o "msedge"): se manca, si installa e si riprova una volta.
    const canale = letto.conteggi.passati === 0 && !opz.canaleTentato ? /distribution '(chrome|msedge|chrome-beta|msedge-beta)' is not found/i.exec(letto.test.map((t) => t.messaggio).find((m) => /distribution '/.test(m)) || '') : null;
    if (canale) {
      await this.installaCanale(canale[1]);
      return this.suite(sha, selezione, capMin, { ...opz, canaleTentato: true });
    }
    const val = pw.valuta(letto);
    if (!val.valida && !opz.senzaValidita) {
      let causa = val.avvisi[0] || 'nessun_test_eseguito';
      const dalLog = causaDaLog(codaLog(log, 60));
      if (causa === 'nessun_test_eseguito' && (dalLog === 'sintassi_unix_su_windows' || dalLog === 'shell_unix_assente')) causa = dalLog;
      const esempio = letto.test.find((t) => t.messaggio)?.messaggio || '';
      throw new Arresto(causa === 'browser_non_avviabile' || causa === 'display_assente' ? 'browser' : causa === 'tutti_i_test_falliti_per_connessione' || causa === 'sintassi_unix_su_windows' || causa === 'shell_unix_assente' ? 'server' : 'suite', causa, (esempio || letto.erroriGlobali.join(' | ') || codaLog(log, 15)).replace(/\s+/g, ' ').slice(0, 300));
    }
    const tracciati = (git(this.repo, ['status', '--porcelain', '--untracked-files=no'], { tollera: true }) || '').split('\n').filter(Boolean).slice(0, 20);
    return { letto, avvisi: val.avvisi, durataMs: r.durataMs, uscita: r.codice, tracciatiModificati: tracciati };
  }

  // Una versione completa: checkout, installazione se cambia il lockfile, elenco, build, suite.
  async versione(sha, capSuiteMin) {
    this.checkout(sha);
    if (!fs.existsSync(path.join(this.repo, this.piano.config))) throw new Arresto('raccolta', 'config_assente_alla_versione');
    const inst = await this.installa(sha);
    await this.preparaRicetta(sha);
    // Se per questa applicazione la costruzione e gia nota come necessaria (buildPrima o rilevata sulla baseline), va fatta prima della raccolta:
    // dopo la pulizia o su un albero nuovo i file costruiti mancano e la raccolta fallirebbe (caso Fabric.js).
    await this.preparaBuild(sha);
    const lista = await this.elencaConBuild(sha);
    await this.installaBrowser(lista.selezione);
    await this.preparaBuild(sha);
    const s = await this.suite(sha, lista.selezione, capSuiteMin);
    return { inst, lista, ...s };
  }
}

// ---------------------------------------------------------------------------------------------
function compatta(r) {
  return {
    conteggi: r.letto.conteggi,
    progettiEseguiti: [...new Set(r.letto.test.map((t) => t.progetto))],
    durataSec: Math.round(r.durataMs / 1000),
    avvisi: r.avvisi,
    uscitaProcesso: r.uscita,
    installazioneRiusata: r.inst.riusata,
    lockfileAggiornato: r.inst.lockfileAggiornato || null,
    tracciatiModificati: r.tracciatiModificati,
    test: r.letto.test.map((t) => ({ id: t.id, file: t.file, titolo: t.titolo, progetto: t.progetto, stato: t.stato, durataMs: t.durataMs ?? null, sintomo: t.sintomo, messaggio: t.stato === 'fallito' ? t.messaggio : '' })),
  };
}
// Identificativo Git (blob) del file di ogni test e della configurazione in quella versione.
// Serve all'analisi delle finestre: "file di test invariato" = stesso identificativo in due versioni.
function impronte(repo, piano, sha, test) {
  const blobTest = {};
  for (const f of new Set(test.map((t) => t.file).filter(Boolean))) blobTest[f] = blob(repo, sha, f);
  return { blobTest, blobConfig: piano.config ? blob(repo, sha, piano.config) : null };
}
function salvaVersione(dirApp, ordine, sha, dati) {
  const d = path.join(dirApp, 'versioni');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, `${String(ordine).padStart(2, '0')}-${sha8(sha)}.json`), JSON.stringify({ sha, ordine, ...dati }, null, 2));
}
function arresto(e) {
  if (e instanceof Arresto) return { fase: e.fase, causa: e.causa, dettaglio: e.dettaglio };
  return { fase: 'interno', causa: 'eccezione', dettaglio: String(e.stack || e.message).slice(0, 400) };
}

// Versioni storiche da visitare, dalla piu recente: il percorso fisso del candidato (casi noti) oppure i commit first-parent che toccano la cartella
// dell'applicazione (esclusi i .md), al massimo massimoVersioni.
function elencoStorico(lavoro, cand, rel) {
  if (Array.isArray(cand.percorso) && cand.percorso.length) return cand.percorso.filter((s) => s !== cand.commit);
  const massimo = lavoro.bud('massimoVersioni');
  // In un clone superficiale il commit al confine non ha genitori e git lo mostra come se avesse aggiunto tutti i file: apparirebbe tra i commit che
  // "toccano" la cartella anche se non e vero (caso Turbo: 2e9eed4e nella campagna con 300 commit, assente con 3000). Si escludono i commit elencati in .git/shallow.
  let confine = new Set();
  try {
    confine = new Set(fs.readFileSync(path.join(lavoro.repo, '.git', 'shallow'), 'utf8').split('\n').map((x) => x.trim()).filter(Boolean));
  } catch {
    /* clone non superficiale */
  }
  return (git(lavoro.repo, ['log', '--first-parent', '--format=%H', '-n', String(massimo + 2), cand.commit, '--', rel, ':(exclude)*.md'], { tollera: true }) || '')
    .split('\n').filter(Boolean).filter((s) => s !== cand.commit && !confine.has(s)).slice(0, massimo);
}

async function lavoraApp(cand, ctx) {
  const t0 = Date.now();
  const dirApp = path.join(ctx.outDir, 'app', slug(cand.progetto));
  fs.mkdirSync(dirApp, { recursive: true });
  const fileEsito = path.join(dirApp, 'esito.json');
  const esito = {
    progetto: cand.progetto,
    commit: cand.commit_dataset || cand.commit,
    caso: cand.caso || null,
    percorso: cand.percorso || null,
    inizio: new Date().toISOString(),
    fasiRaggiunte: [],
    classe: null,
    baseline: null,
    storico: { considerate: 0, complete: 0, bloccate: 0, arrestoStorico: null, versioni: [] },
    transizioni: [],
    arresto: null,
    concluso: false,
  };
  const salva = () => fs.writeFileSync(fileEsito, JSON.stringify(esito, null, 2));
  const fase = (n) => esito.fasiRaggiunte.push(n);
  cand = { ...cand, commit: esito.commit };
  let lavoro = null;
  // Commit visitati e cartella dell'applicazione: servono a salvare data e tipo di ogni commit (src/storia.cjs) anche se la campagna si ferma a meta.
  const shaVisitati = [];
  let relStorico = '.';
  try {
    const isp = ispeziona(cand, { dirLavoro: ctx.lavoroDir, nodeMajor: ctx.nodeMajor });
    fase('ispezione');
    Object.assign(esito, { classe: isp.classe, punteggio: isp.punteggio, motivi: isp.motivi, piano: isp.piano || null, informazioni: isp.info || null });
    if (!ctx.cfg.classi.includes(isp.classe)) {
      const m = isp.motivi.find((x) => x.tipo === 'blocco') || isp.motivi[0];
      throw new Arresto('selezione', m ? m.codice : isp.classe, m ? m.dettaglio : '');
    }
    if (!isp.piano) {
      // Classe forzata (-Classi ...,escluso) ma il blocco e di quelli senza piano (nessuna configurazione, lockfile assente, ...): non c'e nulla da eseguire
      const m = isp.motivi.find((x) => x.tipo === 'blocco') || isp.motivi[0];
      throw new Arresto('selezione', m ? m.codice : 'senza_piano', m ? m.dettaglio : 'nessun piano di esecuzione per questo candidato');
    }
    lavoro = new Lavoro(cand, isp, ctx);
    lavoro.rt = scegliRuntime(isp.piano.engineNode, ctx.runtime, ctx.runtimePreferito) || lavoro.rt;
    lavoro.scadenza = t0 + min(lavoro.bud('appMin'));
    esito.ricetta = lavoro.ricetta;
    salva();

    try {
      scarica(lavoro.repo, cand.progetto, cand.commit, 1);
    } catch (e) {
      throw new Arresto('clone', causaDaLog(e.message) === 'altro' ? 'fetch_fallito' : causaDaLog(e.message), e.message.slice(0, 200));
    }
    lavoro.checkout(cand.commit);
    fase('clone');
    esito.ambiente = { node: `v${lavoro.rt ? lavoro.rt.versione : process.versions.node}`, runtime: lavoro.rt ? lavoro.rt.exe : process.execPath, engineRichiesto: isp.piano.engineNode, piattaforma: process.platform, workers: ctx.cfg.workers, browser: ctx.cfg.browser, ci: ctx.cfg.ci };

    // --- baseline: la versione del dataset ---
    const inst = await lavoro.installa(cand.commit);
    fase('installazione');
    await lavoro.preparaRicetta(cand.commit);
    esito.ambiente.playwright = lavoro.versionePlaywright();
    if (inst.senzaScript) esito.installazioneSenzaScript = true;
    if (inst.lockfileAggiornato) esito.installazioneLockfileAggiornato = inst.lockfileAggiornato;
    await lavoro.preparaBuild(cand.commit);
    const lista = await lavoro.elencaConBuild(cand.commit);
    fase('raccolta');
    esito.dimensioneSuite = { esecuzioni: lista.totale, progetti: lista.selezione };
    await lavoro.installaBrowser(lista.selezione);
    fase('browser');
    await lavoro.preparaBuild(cand.commit);
    if (isp.piano.avvio === 'npm_start') fase('server_atteso');
    const base = await lavoro.suite(cand.commit, lista.selezione, lavoro.bud('baselineMin'));
    fase('suite');
    fase('baseline_valida');
    esito.baseline = { sha: cand.commit, ...compatta({ ...base, inst }) };
    Object.assign(esito.baseline, impronte(lavoro.repo, lavoro.piano, cand.commit, esito.baseline.test));
    salvaVersione(dirApp, 0, cand.commit, esito.baseline);
    shaVisitati.push(cand.commit);
    salva();

    // --- storico: commit first-parent che toccano la cartella dell'applicazione, dal piu recente ---
    const rel = lavoro.piano.dirInstallazione || '.';
    relStorico = rel;
    // Percorso fisso (caso noto): si scarica ognuna delle versioni indicate; altrimenti la storia recente per cercare i commit che toccano la cartella.
    if (Array.isArray(cand.percorso) && cand.percorso.length) for (const s of cand.percorso) scarica(lavoro.repo, cand.progetto, s, 1);
    else scarica(lavoro.repo, cand.progetto, cand.commit, lavoro.bud('profonditaRicerca'));
    const elenco = elencoStorico(lavoro, cand, rel);
    const versioni = [{ sha: cand.commit, ordine: 0, esito: 'completa', baseline: true, dati: esito.baseline }];
    esito.storico.considerate = elenco.length;
    for (let i = 0; i < elenco.length; i++) {
      if (lavoro.restante() < min(2)) {
        esito.storico.arrestoStorico = 'budget_esaurito';
        break;
      }
      const sha = elenco[i];
      shaVisitati.push(sha);
      const v = { sha, ordine: i + 1 };
      try {
        const r = await lavoro.versione(sha, lavoro.bud('versioneMin'));
        v.esito = 'completa';
        v.dati = compatta(r);
        Object.assign(v.dati, impronte(lavoro.repo, lavoro.piano, sha, v.dati.test));
        salvaVersione(dirApp, i + 1, sha, v.dati);
        esito.storico.complete++;
      } catch (e) {
        v.esito = 'bloccata';
        v.arresto = arresto(e);
        esito.storico.bloccate++;
        if (v.arresto.causa === 'budget_esaurito') {
          esito.storico.arrestoStorico = 'budget_esaurito';
          esito.storico.versioni.push(v);
          break;
        }
      }
      esito.storico.versioni.push({ ...v, dati: v.dati ? { ...v.dati, test: undefined } : undefined });
      versioni.push(v);
      salva();
    }
    fase(esito.storico.complete >= 1 ? 'storico_1' : 'storico_0');
    if (esito.storico.complete >= 4) fase('storico_5'); // baseline inclusa: almeno cinque versioni complete
    esito.transizioni = confrontaVersioni(lavoro, versioni);
    esito.storicoVersioniTotali = versioni.length;
  } catch (e) {
    esito.arresto = arresto(e);
  } finally {
    // Data e tipo dei commit (1.0.2): non devono mai fermare ne falsare la campagna.
    if (lavoro) {
      try {
        completaCommitInfo(dirApp, lavoro.repo, relStorico, shaVisitati);
      } catch {
        /* informazione accessoria */
      }
    }
    // lavoro e null se l'applicazione si ferma prima della preparazione (selezione, ispezione): prima della 1.0.2 questa riga lanciava un TypeError che nascondeva l'arresto
    if (lavoro) esito.build = { haScriptBuild: lavoro.haScriptBuild(), buildPrima: Boolean(lavoro.piano.buildPrima), costruisciSempre: Boolean(lavoro.costruisciSempre), ricetta: Boolean(lavoro.ricetta && lavoro.ricetta.prima.length) };
    esito.concluso = true;
    esito.durataSec = Math.round((Date.now() - t0) / 1000);
    salva();
  }
  return esito;
}

// Confronta ogni versione completa con la successiva piu vecchia completa.
function confrontaVersioni(lavoro, versioni) {
  const complete = versioni.filter((v) => v.esito === 'completa').sort((a, b) => a.ordine - b.ordine);
  const out = [];
  for (let k = 0; k < complete.length - 1; k++) {
    const nuova = complete[k];
    const vecchia = complete[k + 1];
    const { transizioni } = pw.confronta(vecchia.dati.test, nuova.dati.test);
    for (const t of transizioni) {
      const f = t.dopo.file;
      const bVecchio = f ? blob(lavoro.repo, vecchia.sha, f) : null;
      const bNuovo = f ? blob(lavoro.repo, nuova.sha, f) : null;
      const cfgV = blob(lavoro.repo, vecchia.sha, lavoro.piano.config);
      const cfgN = blob(lavoro.repo, nuova.sha, lavoro.piano.config);
      // Andamento cronologico di questo test su tutte le versioni complete (dalla piu vecchia alla piu recente).
      const cronologia = [...complete].sort((x, y) => y.ordine - x.ordine).map((v) => ({ sha: sha8(v.sha), stato: v.dati.test.find((x) => x.id === t.dopo.id)?.stato || 'assente' }));
      const andamento = pw.classificaAndamento(cronologia.map((c) => c.stato));
      out.push({
        daVersione: vecchia.sha,
        aVersione: nuova.sha,
        adiacente: vecchia.ordine - nuova.ordine === 1,
        file: f,
        titolo: t.dopo.titolo,
        progettoBrowser: t.dopo.progetto,
        sintomo: t.dopo.sintomo,
        andamentoCronologico: cronologia,
        tipoAndamento: andamento.tipo,
        messaggio: t.dopo.messaggio.slice(0, 300),
        testModificato: bVecchio && bNuovo ? bVecchio !== bNuovo : null,
        configModificata: cfgV && cfgN ? cfgV !== cfgN : null,
        regressioneCandidata: bVecchio && bNuovo ? bVecchio === bNuovo && andamento.tipo === 'gradino' : null,
        confermata: false,
        nota: 'transizione osservata passato->fallito; "alternante" indica probabile instabilita; in ogni caso va ripetuta prima di chiamarla regressione',
      });
    }
  }
  return out;
}

module.exports = { elencoStorico, lavoraApp, Arresto, confrontaVersioni, ambienteBase, impronte, Lavoro };
