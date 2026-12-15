#!/usr/bin/env node
'use strict';
// E2EReplay - riesegue i test E2E Playwright di un'applicazione su una serie di versioni storiche (commit) e misura se continuano a passare
// quando il file del test non cambia. Si usa dentro il contenitore Docker, lanciato da E2EReplay.ps1 (vedere README.md).
//
//   node e2ereplay.cjs verifica                    controlla ambiente e rete, senza toccare repository
//   node e2ereplay.cjs scegli                      classifica i candidati (solo lettura Git, nessuna installazione)
//   node e2ereplay.cjs ripeti <campagna|ultima>    ripete i fallimenti di una campagna (stessa versione, fino a --volte 5)
//   node e2ereplay.cjs esegui --caso <id>           esegue un caso noto (controllo positivo); poi: controllo <campagna|ultima>
//   node e2ereplay.cjs esegui                      scegli + setup + baseline + storico entro il budget
//   node e2ereplay.cjs riepiloga <cartella>        rigenera riepilogo e tabelle di una campagna
//   node e2ereplay.cjs finestre <campagna|ultima|--tutte <risultati>>   analisi delle finestre di test invariati (nessuna esecuzione di test)
//
// Opzioni: --config <file>  --candidati <file>  --solo <owner/repo[@commit]>  --max-app <n>
//          --ore <h>  --classi facile,da_provare  --riprendi <cartella>  --escludi <file>
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { ispeziona, slug, scarica } = require('./src/ispezione.cjs');
const { controllaVersioneNode, rimuoviDipendenzeApp } = require('./src/processi.cjs');
const { VERSIONE, DATA } = require('./src/versione.cjs');
const { cartellaLavoro } = require('./src/percorsi.cjs');
const { completaIspezioni } = require('./src/screening.cjs');
const { runtimeDisponibili, coerenzaNpm, MESSAGGIO_INCOERENZA, controllaXvfb, scegliRuntime } = require('./src/runtime.cjs');
const { caricaRicetta, elencaRicette, fileRicette } = require('./src/ricette.cjs');
const rip = require('./src/ripetizioni.cjs');
const { casoPerId, candidatoDaCaso } = require('./src/casi.cjs');
const audit = require('./src/audit.cjs');
const catalogo = require('./src/catalogo.cjs');
const confronto = require('./src/confronto.cjs');
const { ambienteBase, Lavoro, Arresto } = require('./src/app.cjs');
const { ordina } = require('./src/classifica.cjs');
const { lavoraApp } = require('./src/app.cjs');
const { riepiloga } = require('./src/riepilogo.cjs');

const PREDEFINITI = {
  candidati: 'dati/candidati.json',
  base: '.',
  massimoTest: 100,
  classi: ['facile', 'da_provare'],
  browser: 'chromium',
  workers: 1,
  xvfb: false,
  liberaPorte: false,
  puliziaVersione: false,
  ci: true,
  installaBrowser: true,
  pulisciDipendenze: true,
  node: { runtime: {} },
  escludi: [],
  concorrenzaIspezione: 4,
  budget: {
    totaleOre: 8,
    appMin: 30,
    installazioneMin: 8,
    browserMin: 5,
    buildMin: 8,
    serverMin: 2,
    baselineMin: 10,
    versioneMin: 10,
    massimoVersioni: 20,
    profonditaRicerca: 300,
    minimoPerNuovaAppMin: 5,
  },
};

function leggiArgomenti(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

function espandi(v) {
  if (typeof v === 'string') return v.replace(/\$\{(\w+)\}/g, (_, n) => process.env[n] || '');
  if (Array.isArray(v)) return v.map(espandi);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, espandi(x)]));
  return v;
}
function unisci(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? unisci(a[k] || {}, v) : v;
  return out;
}

function caricaConfig(args) {
  const file = typeof args.config === 'string' ? args.config : path.join(__dirname, 'configurazione.json');
  let cfg = PREDEFINITI;
  if (fs.existsSync(file)) cfg = unisci(PREDEFINITI, espandi(JSON.parse(fs.readFileSync(file, 'utf8'))));
  if (args.classi) cfg.classi = String(args.classi).split(',');
  if (args.ore) cfg.budget.totaleOre = Number(args.ore);
  if (args.candidati) cfg.candidati = args.candidati;
  cfg.node = cfg.node || { runtime: {} };
  cfg.node.runtime = cfg.node.runtime || {};
  for (const m of ['18', '20', '22']) if (typeof args[`runtime${m}`] === 'string') cfg.node.runtime[m] = args[`runtime${m}`];
  cfg.base = path.resolve(path.isAbsolute(cfg.base) ? cfg.base : path.join(__dirname, cfg.base));
  cfg.candidati = path.resolve(path.isAbsolute(cfg.candidati) ? cfg.candidati : path.join(__dirname, cfg.candidati));
  return cfg;
}

function caricaCandidati(cfg, args) {
  let lista = JSON.parse(fs.readFileSync(cfg.candidati, 'utf8'));
  const escludi = new Set(cfg.escludi.map((s) => s.toLowerCase()));
  if (typeof args.escludi === 'string') for (const r of fs.readFileSync(args.escludi, 'utf8').split(/\r?\n/)) if (r.trim()) escludi.add(r.trim().toLowerCase());
  // Caso noto (dati/casi_noti.json): la sua applicazione con le sue versioni fisse, come controllo positivo del flusso
  if (typeof args.caso === 'string') return [candidatoDaCaso(casoPerId(args.caso), lista)];
  if (typeof args.solo === 'string') {
    // Piu applicazioni separate da virgola: --solo a/b,c/d@commit
    return args.solo.split(',').map((voce) => {
      const [progetto, commit] = voce.trim().split('@');
      const trovato = lista.find((c) => c.progetto.toLowerCase() === progetto.toLowerCase());
      const c = trovato ? { ...trovato } : { progetto };
      if (commit) c.commit_dataset = commit;
      if (!c.commit_dataset) throw new Error(`Commit sconosciuto per ${progetto}: usare --solo ${progetto}@<commit>`);
      return c;
    });
  }
  lista = lista.filter((c) => (c.test_gui_totali ?? 0) <= cfg.massimoTest && !escludi.has(c.progetto.toLowerCase()));
  return lista;
}

// Ispeziona in parallelo con processi figli (le letture Git sono bloccanti).
function ispezionaParallelo(candidati, cfg, dirLavoro, nodeMajors) {
  fs.mkdirSync(dirLavoro, { recursive: true });
  const fdLog = fs.openSync(path.join(dirLavoro, 'ispezioni.log'), 'a'); // errori dei processi figli, altrimenti invisibili
  return new Promise((resolve) => {
    let prossimo = 0;
    let attivi = 0;
    const risultati = new Map();
    let fatti = 0;
    const avanza = () => {
      while (attivi < cfg.concorrenzaIspezione && prossimo < candidati.length) {
        const c = candidati[prossimo++];
        attivi++;
        const f = spawn(process.execPath, [__filename, '__ispeziona', c.progetto, c.commit_dataset, dirLavoro, nodeMajors.join(',')], { stdio: ['ignore', fdLog, fdLog], windowsHide: true });
        let chiuso = false; // un figlio puo emettere sia error sia close: va contato una volta sola
        const chiudi = () => {
          if (chiuso) return;
          chiuso = true;
          attivi--;
          fatti++;
          if (fatti % 10 === 0 || fatti === candidati.length) console.log(`  ispezionati ${fatti}/${candidati.length}`);
          avanza();
        };
        f.once('close', chiudi);
        f.once('error', chiudi);
      }
      if (fatti === candidati.length) resolve(risultati);
    };
    if (!candidati.length) return resolve(risultati);
    avanza();
  }).then(() => {
    fs.closeSync(fdLog);
    // Chi non ha un risultato valido viene ispezionato di nuovo qui, uno alla volta; se fallisce ancora e "non valutato".
    return completaIspezioni(candidati, dirLavoro, (c) => ispeziona(c, { dirLavoro, nodeMajor: nodeMajors[0], nodeMajors, usaCache: false }));
  });
}

function scriviScelta(outDir, ispezioni) {
  const ord = ordina(ispezioni);
  fs.writeFileSync(path.join(outDir, 'scelta.json'), JSON.stringify(ord, null, 2));
  const conta = {};
  for (const i of ord) conta[i.classe] = (conta[i.classe] || 0) + 1;
  const motiviConta = {};
  for (const i of ord) for (const m of i.motivi) if (m.tipo !== 'info') motiviConta[`${m.tipo}:${m.codice}`] = (motiviConta[`${m.tipo}:${m.codice}`] || 0) + 1;
  const md = ['# Scelta dei candidati', '', `Candidati ispezionati: **${ord.length}**. ${Object.entries(conta).map(([k, v]) => `${k}: ${v}`).join(', ')}.`, '', 'Il punteggio ordina i candidati dentro la stessa classe ed e una somma di regole dichiarate in `src/classifica.cjs`: non e una probabilita di successo.', '', '## Motivi piu frequenti', '', '| Motivo | Candidati |', '| --- | ---: |'];
  for (const [k, v] of Object.entries(motiviConta).sort((a, b) => b[1] - a[1])) md.push(`| ${k} | ${v} |`);
  md.push('', '## Elenco ordinato', '', '| # | Progetto | Classe | Punteggio | Avvio | Gestore | DB dichiarato | Docker (Dockerfile/Compose) | Rischi o blocchi | Note |', '| ---: | --- | --- | ---: | --- | --- | --- | --- | --- | --- |');
  ord.forEach((i, n) => {
    md.push(`| ${n + 1} | ${i.progetto} | ${i.classe} | ${i.punteggio} | ${i.piano?.avvio || '-'} | ${i.piano?.gestore || '-'} | ${(i.info?.database || []).join(', ') || '-'} | ${i.docker ? `${i.docker.dockerfile.length}/${i.docker.compose.length}` : '-'} | ${i.motivi.filter((m) => m.tipo !== 'info').map((m) => m.codice).join(', ') || '-'} | ${i.motivi.filter((m) => m.tipo === 'info').map((m) => m.codice).join(', ') || '-'} |`);
  });
  fs.writeFileSync(path.join(outDir, 'scelta.md'), md.join('\n') + '\n');
  return { ord, conta };
}

function cartellaUscita(cfg, args, prefisso) {
  if (typeof args.riprendi === 'string') return path.resolve(args.riprendi);
  const t = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  return path.join(cfg.base, 'risultati', `${prefisso}-${stamp}`);
}

async function comandoVerifica(cfg, runtime) {
  const controlli = [];
  const ok = (nome, v, dett = '') => controlli.push({ nome, ok: Boolean(v), dett });
  const git = spawnSync('git --version', { encoding: 'utf8', shell: true });
  ok('git', git.status === 0, (git.stdout || '').trim());
  const vn = controllaVersioneNode(process.version);
  ok('node (18, 20 o 22)', vn.ok, `${process.version} ${vn.messaggio}`.trim());
  const npm = spawnSync('npm --version', { encoding: 'utf8', shell: true });
  ok('npm', npm.status === 0, (npm.stdout || '').trim());
  const lr = spawnSync('git', ['ls-remote', 'https://github.com/microsoft/playwright.git', 'HEAD'], { encoding: 'utf8', timeout: 30000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  ok('rete: GitHub raggiungibile da git', lr.status === 0, lr.status === 0 ? '' : String(lr.stderr).trim().slice(0, 120));
  try {
    const r = await fetch('https://registry.npmjs.org/semver', { method: 'HEAD', signal: AbortSignal.timeout(20000) });
    ok('rete: registro npm raggiungibile', r.ok, `HTTP ${r.status}`);
  } catch (e) {
    ok('rete: registro npm raggiungibile', false, e.message);
  }
  fs.mkdirSync(cfg.base, { recursive: true });
  try {
    const s = fs.statfsSync(cfg.base);
    const gib = (s.bavail * s.bsize) / 2 ** 30;
    ok('spazio libero nel volume Docker (8 GiB per la prova, 20 per una campagna completa)', gib >= 8, `${gib.toFixed(1)} GiB${gib < 20 ? ' (sotto i 20 GiB una campagna completa puo fermarsi: libera spazio o compatta il disco di Docker, vedi README)' : ''}`);
  } catch {
    ok('spazio libero', true, 'non misurabile con questa versione di Node');
  }
  ok('candidati leggibili', fs.existsSync(cfg.candidati), cfg.candidati);
  { const x = controllaXvfb(cfg); if (!x.saltato) ok('display virtuale (xvfb-run)', x.ok, x.dettaglio); }
  try {
    const nomi = elencaRicette();
    ok('ricette per applicazione', true, `${nomi.length} (${fileRicette()})`);
  } catch (e) {
    ok('ricette per applicazione', false, e.message);
  }
  for (const rt of [...runtime.values()].sort((x, y) => y.major - x.major)) {
    const c = coerenzaNpm(rt, ambienteBase({ cfg, base: cfg.base }, rt));
    if (c.ok === false) ok(`runtime Node ${rt.major}: npm sullo stesso Node`, false, MESSAGGIO_INCOERENZA(rt, c));
    else ok(`runtime Node ${rt.major}: npm sullo stesso Node`, true, `Node ${rt.versione}, npm ${c.npm || '?'}${c.ok === null ? ' (coerenza non verificabile)' : ''} - ${rt.exe}`);
  }
  if (!runtime.has(18)) console.log('INFO    nessun runtime Node 18 configurato: le applicazioni che richiedono Node 18 (es. engines ^18) non partiranno. Opzione: -Node18 <percorso\\node.exe>');
  for (const c of controlli) console.log(`${c.ok ? 'OK    ' : 'FALLITO'}  ${c.nome}${c.dett ? ' - ' + c.dett : ''}`);
  const male = controlli.filter((c) => !c.ok);
  if (male.length) console.log(`\n${male.length} controllo/i da sistemare prima di una campagna lunga.`);
  return male.length ? 1 : 0;
}

async function main() {
  const args = leggiArgomenti(process.argv.slice(2));
  const cmd = args._[0];
  if (typeof args.ricette === 'string') process.env.E2EREPLAY_RICETTE = path.resolve(args.ricette); // ereditata anche dai processi figli dell'ispezione
  if (cmd === '__ispeziona') {
    const [, progetto, commit, dirLavoro, majors] = args._;
    const lista = String(majors).split(',').map(Number);
    try {
      ispeziona({ progetto, commit_dataset: commit, commit }, { dirLavoro, nodeMajor: lista[0], nodeMajors: lista, usaCache: true });
    } catch (e) {
      console.error(`[${progetto}] ${e && e.stack ? e.stack : e}`);
      return 1;
    }
    return 0;
  }
  if (cmd === 'finestre') return require('./src/cmd-finestre.cjs').eseguiFinestre(process.argv.slice(3));
  if (['verifica', 'scegli', 'esegui', 'riepiloga', 'ripeti', 'controllo', 'audit', 'confronta', 'catalogo'].includes(cmd)) console.log(`E2EReplay ${VERSIONE} (${DATA})`);
  const cfg = caricaConfig(args);
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const dirLavoro = cartellaLavoro(cfg.base);
  const runtime = runtimeDisponibili(cfg);
  const nodeMajors = [...runtime.keys()].sort((a, b) => b - a);

  if (cmd === 'verifica') return comandoVerifica(cfg, runtime);
  if (cmd === 'controllo') return rip.controlloCampagna(args, cfg);
  if (cmd === 'catalogo') {
    // node e2ereplay.cjs catalogo              elenca il catalogo distribuito (dati/applicazioni_eseguibili.json); non servono campagne
    // node e2ereplay.cjs catalogo --rigenera   lo ricostruisce da tutte le campagne in risultati/ (scrive .json e .md in risultati/catalogo-<data>)
    if (!args.rigenera) {
      console.log(catalogo.testoElenco(catalogo.leggiCatalogo(path.join(__dirname, 'dati', 'applicazioni_eseguibili.json'))).join('\n'));
      return 0;
    }
    const radice = path.join(cfg.base, 'risultati');
    const campagne = catalogo.campagneRecenti(radice);
    if (!campagne.length) throw new Error(`Nessuna campagna (replay-* o facile-*) in ${radice}`);
    const candidati = JSON.parse(fs.readFileSync(path.join(__dirname, 'dati', 'candidati.json'), 'utf8'));
    const righe = catalogo.costruisciCatalogo(campagne, candidati);
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const out = path.join(radice, `catalogo-${stamp.slice(0, 8)}-${stamp.slice(8)}`);
    catalogo.scriviCatalogo(out, righe);
    console.log(`Applicazioni eseguibili: ${righe.length}. Scritto in ${out}: applicazioni_eseguibili.json, applicazioni_eseguibili.md`);
    return 0;
  }
  if (cmd === 'confronta') {
    // node e2ereplay.cjs confronta <campagnaA> <campagnaB>   (nomi sotto risultati, percorsi oppure "ultima")
    const uso = 'Uso: node e2ereplay.cjs confronta <campagna-A> <campagna-B|tutte>';
    const a = rip.trovaCampagna(cfg, args._[1], uso);
    if (args._[2] === 'tutte') {
      // una campagna contro tutte le altre: ripetibilita della procedura applicazione per applicazione
      const radice = path.join(cfg.base, 'risultati');
      const rt = confronto.confrontaConTutte(a, radice);
      const nomeT = confronto.scriviConfrontoTutte(radice, rt);
      console.log(`Totale: ${rt.totali.confronti} confronti, ${rt.totali.celle} test x versione, ${rt.totali.uguali} uguali, ${rt.totali.diversi} diversi.`);
      for (const x of rt.righe.filter((y) => y.diverse.length)) console.log(`  ${x.progetto} contro ${x.campagnaB}: ${x.diverse.length} diversi su ${x.celle}`);
      console.log(`Scritto in ${radice}: ${nomeT}.md`);
      return 0;
    }
    const b = rip.trovaCampagna(cfg, args._[2], uso);
    const r = confronto.confrontaCampagne(a, b);
    const nome = confronto.scriviConfronto(path.join(cfg.base, 'risultati'), r);
    for (const x of r.apps) console.log(`  ${x.progetto}: ${x.esito} (versioni comuni ${x.versioniComuni}, test x versione ${x.celle}, diversi ${x.diverse.length})`);
    if (!r.apps.length) console.log('Nessuna applicazione in comune tra le due campagne.');
    console.log(`Scritto in ${path.join(cfg.base, 'risultati')}: ${nome}.md`);
    return 0;
  }
  if (cmd === 'audit') {
    // node e2ereplay.cjs audit   (cartella dei risultati e dei cloni dalla configurazione)
    const radice = path.join(cfg.base, 'risultati');
    const campagne = audit.campagneRecenti(radice);
    if (!campagne.length) throw new Error(`Nessuna campagna (replay-* o facile-*) in ${radice}`);
    const righe = audit.auditCostruzione(campagne, cartellaLavoro(cfg.base));
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const out = path.join(radice, `audit-${stamp.slice(0, 8)}-${stamp.slice(8)}`);
    const conta = audit.scriviAudit(out, righe);
    console.log(`Applicazioni esaminate: ${righe.length}. ${Object.entries(conta).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
    for (const r of righe.filter((x) => x.esito === 'rischio_artefatti_non_ricostruiti' || x.esito === 'da_verificare')) console.log(`  ${r.esito}: ${r.progetto} - ${r.nota}`);
    console.log(`Scritto in ${out}: audit-costruzione.md, audit-costruzione.csv`);
    return 0;
  }

  if (args['senza-xvfb']) cfg.xvfb = false;
  if (args['pulisci-versione']) cfg.puliziaVersione = true;
  // Sonda a piu worker (indipendenza dei test): il protocollo di base resta un worker; il numero usato finisce in configurazione-usata.json.
  if (args.workers !== undefined) cfg.workers = Math.max(1, parseInt(args.workers, 10) || 1);
  // Limite di esecuzioni per applicazione (predefinito 100): oltre, la raccolta si ferma con suite_troppo_grande. Alzarlo allunga il tempo per versione: va con -AppMin.
  if (args['massimo-test'] !== undefined) cfg.massimoTest = Math.max(1, parseInt(args['massimo-test'], 10) || cfg.massimoTest);
  if (cmd === 'esegui' || cmd === 'ripeti') {
    const x = controllaXvfb(cfg);
    if (!x.ok) {
      console.error(`ERRORE  display virtuale richiesto (xvfb) ma non funziona: ${x.dettaglio}\n        Ricostruire l'immagine Docker (xauth) oppure lanciare con --senza-xvfb.`);
      return 1;
    }
  }

  if (cmd === 'riepiloga') {
    const dir = args._[1];
    if (!dir) throw new Error('Uso: node e2ereplay.cjs riepiloga <cartella-campagna>');
    const r = riepiloga(path.resolve(dir));
    console.log(`Riepilogo scritto in ${dir} (${r.applicazioniConEsito} applicazioni).`);
    return 0;
  }

  if ((cmd === 'esegui' || cmd === 'ripeti') && !args['ignora-versione-node']) {
    const vn = controllaVersioneNode(process.version);
    if (!vn.ok) {
      console.error(`ERRORE: ${vn.messaggio}\nPer forzare comunque: --ignora-versione-node`);
      return 1;
    }
  }

  if ((cmd === 'esegui' || cmd === 'ripeti') && !args['ignora-versione-node']) {
    for (const [m, rt] of [...runtime]) {
      const c = coerenzaNpm(rt, ambienteBase({ cfg, base: cfg.base }, rt));
      if (c.ok !== false) continue;
      if (m === nodeMajor) {
        console.error(`ERRORE: ${MESSAGGIO_INCOERENZA(rt, c)}\nPer forzare comunque: --ignora-versione-node`);
        return 1;
      }
      console.warn(`ATTENZIONE: runtime Node ${m} escluso. ${MESSAGGIO_INCOERENZA(rt, c)}`);
      runtime.delete(m);
    }
    nodeMajors.splice(0, nodeMajors.length, ...[...runtime.keys()].sort((a, b) => b - a));
  }

  if (cmd === 'ripeti') return rip.ripetiCampagna(args, cfg, runtime, nodeMajor);

  if (cmd === 'scegli' || cmd === 'esegui') {
    const outDir = cartellaUscita(cfg, args, cmd === 'scegli' ? 'scelta' : 'replay');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'configurazione-usata.json'), JSON.stringify({ versioneStrumento: `${VERSIONE} (${DATA})`, ...cfg, nodeMajor, runtimeDisponibili: Object.fromEntries([...runtime].map(([k, v]) => [k, v.exe])), piattaforma: process.platform, nodeDelTool: process.version }, null, 2));
    const candidati = caricaCandidati(cfg, args).map((c) => ({ ...c, commit: c.commit_dataset }));
    const ricetteUsate = {};
    for (const c of candidati) {
      const r = caricaRicetta(c.progetto);
      if (r) ricetteUsate[c.progetto] = r;
    }
    if (Object.keys(ricetteUsate).length) {
      fs.writeFileSync(path.join(outDir, 'ricette-usate.json'), JSON.stringify({ file: fileRicette(), ricette: ricetteUsate }, null, 2));
      console.log(`Ricette applicate a ${Object.keys(ricetteUsate).length} applicazioni (${fileRicette()}); copia in ricette-usate.json.`);
    }
    console.log(`Candidati in ingresso: ${candidati.length} (limite test GUI ${cfg.massimoTest}).`);
    console.log('Fase 1: ispezione statica (solo lettura Git)...');
    const ispezioni = await ispezionaParallelo(candidati, cfg, dirLavoro, nodeMajors);
    const { ord, conta } = scriviScelta(outDir, ispezioni);
    const nonValutati = ord.filter((i) => i.classe === 'non_valutato');
    if (nonValutati.length) {
      console.warn(`\nATTENZIONE: ${nonValutati.length} candidati NON valutati (ispezione fallita, non sono esclusi per merito). Primi motivi:`);
      for (const i of nonValutati.slice(0, 8)) console.warn(`  ${i.progetto}: ${i.motivi[0].dettaglio}`);
      console.warn(`Errori dei processi di ispezione: ${path.join(dirLavoro, 'ispezioni.log')}`);
      if (cmd === 'esegui' && !args['ignora-ispezioni-fallite']) {
        console.error('Campagna NON avviata, per non produrre risultati incompleti. Rilanciare (di solito e transitorio), oppure usare --ignora-ispezioni-fallite.');
        return 1;
      }
    }
    console.log(`Classi: ${Object.entries(conta).map(([k, v]) => `${k} ${v}`).join(', ')}. Elenco in ${path.join(outDir, 'scelta.md')}`);
    if (cmd === 'scegli') return 0;

    const ctx = { cfg, outDir, lavoroDir: dirLavoro, base: cfg.base, nodeMajor, runtime, runtimePreferito: nodeMajor, scadenzaTotale: Date.now() + cfg.budget.totaleOre * 3600000 };
    const coda = ord.filter((i) => cfg.classi.includes(i.classe));
    const max = args['max-app'] ? Number(args['max-app']) : Infinity;
    console.log(`Fase 2: prova di ${Math.min(coda.length, max)} applicazioni (budget totale ${cfg.budget.totaleOre} h, ${cfg.budget.appMin} min per app).`);
    let fatte = 0;
    for (const i of coda) {
      if (fatte >= max) break;
      if (ctx.scadenzaTotale - Date.now() < cfg.budget.minimoPerNuovaAppMin * 60000) {
        console.log('Budget totale esaurito: nessuna nuova applicazione.');
        break;
      }
      const esistente = path.join(outDir, 'app', slug(i.progetto), 'esito.json');
      if (fs.existsSync(esistente) && JSON.parse(fs.readFileSync(esistente, 'utf8')).concluso) {
        console.log(`  [salto] ${i.progetto}: gia concluso`);
        continue;
      }
      const cand = candidati.find((c) => c.progetto === i.progetto);
      process.stdout.write(`  [${fatte + 1}] ${i.progetto} (${i.classe}, punteggio ${i.punteggio}) ... `);
      const e = await lavoraApp(cand, ctx);
      fatte++;
      const stato = e.fasiRaggiunte.includes('baseline_valida') ? `baseline avviata ${e.baseline.conteggi.passati}/${e.baseline.conteggi.totale}, storico ${e.storico.complete}/${e.storico.considerate}, transizioni ${e.transizioni.length}` : `arresto ${e.arresto ? e.arresto.fase + ':' + e.arresto.causa : '?'}`;
      console.log(`${stato} (${e.durataSec}s)`);
      if (cfg.pulisciDipendenze) {
        const repoApp = path.join(dirLavoro, slug(i.progetto), 'repo');
        rimuoviDipendenzeApp(repoApp, path.join(repoApp, i.piano?.dirInstallazione || ''));
      }
      riepiloga(outDir);
    }
    const r = riepiloga(outDir);
    console.log(`\nFine. In questa esecuzione provate ${fatte} applicazioni. Nella campagna: ${r.applicazioniConEsito} con esito, ${r.imbuto.baseline_valida} con baseline avviata. Riepilogo: ${path.join(outDir, 'riepilogo.md')}`);
    return 0;
  }

  console.log('Comandi: verifica | scegli | esegui | ripeti <campagna|ultima> | controllo <campagna|ultima> | audit | confronta <A> <B> | catalogo | finestre <campagna|ultima|tutte> | riepiloga <cartella>. Vedere README.md.');
  return cmd ? 2 : 0;
}

main().then((c) => process.exit(c || 0)).catch((e) => {
  console.error(`ERRORE: ${e.message}`);
  process.exit(1);
});
