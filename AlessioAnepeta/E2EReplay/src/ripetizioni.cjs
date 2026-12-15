'use strict';
// Ripetizione dei fallimenti osservati: stessa versione, stesso assetto (Chromium, un worker, zero retry, CI=true), solo i test falliti.
// Separa tre cose: sintomo (cosa si vede nel log), ripetibilita (questo modulo) e causa (non si cerca).
//   - transizione passa->fallisce: si ripete il test sulla versione in cui fallisce e sulla versione precedente in cui passava;
//   - fallimento gia presente alla baseline: si ripete sulla baseline.
// Un esito ripetuto non dimostra un difetto dell'applicazione: dice solo se il rosso si ripete.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const pw = require('./playwright.cjs');
const { leggiApp, blobDaClone, analizzaApp, scriviRisultati, leggiRipetizioni, workersDiCampagna, massimoTestDiCampagna } = require('./finestre.cjs');
const { cartellaLavoro, cartelleCampagna } = require('./percorsi.cjs');
const { scriviHtml } = require('./html.cjs');
const { slug, scarica } = require('./ispezione.cjs');
const { scegliRuntime } = require('./runtime.cjs');
const { Lavoro, Arresto } = require('./app.cjs');
const { rimuoviDipendenzeApp } = require('./processi.cjs');
const { casoPerId, confrontaCaso, scriviControllo } = require('./casi.cjs');

const sha8 = (s) => String(s).slice(0, 8);
const { utile, riassumiLato, verdettoTransizione, verdettoFallimento, esitiDi, lettera } = require('./verdetti.cjs');

// Dall'analisi delle finestre (analizzaApp) ai bersagli da ripetere.
// cosa: "transizioni" (predefinito), "baseline" (falliti alla baseline), "iniziali" (falliti alla prima osservazione della loro finestra) o "tutti" (transizioni e falliti alla baseline).
// Restituisce { coppie: [{ test, tipo, shaFallimento, shaPrecedente }], bersagli: Map "sha|ruolo" -> { sha, ruolo, ids:Set } }.
function selezionaBersagli(analisi, { cosa = 'transizioni' } = {}) {
  const coppie = [];
  const bersagli = new Map();
  const aggiungi = (sha, ruolo, id) => {
    const k = `${sha}|${ruolo}`;
    if (!bersagli.has(k)) bersagli.set(k, { sha, ruolo, ids: new Set() });
    bersagli.get(k).ids.add(id);
  };
  if (cosa === 'transizioni' || cosa === 'tutti') {
    for (const f of analisi.finestre) {
      if (f.classe !== 'passa_poi_fallisce' || !f.primaTransizione) continue;
      coppie.push({ test: f.test, tipo: 'transizione', shaFallimento: f.primaTransizione.aVersione, shaPrecedente: f.primaTransizione.daVersione });
      aggiungi(f.primaTransizione.aVersione, 'fallimento', f.test);
      aggiungi(f.primaTransizione.daVersione, 'precedente', f.test);
    }
  }
  // "iniziali": i test gia falliti alla prima osservazione della loro finestra (la versione piu vecchia con quel file di test), ripetuti su quella versione
  if (cosa === 'iniziali') {
    for (const f of analisi.finestre) {
      if (f.classe !== 'fallito_dall_inizio' || !f.daVersione) continue;
      coppie.push({ test: f.test, tipo: 'iniziale', shaFallimento: f.daVersione, shaPrecedente: null });
      aggiungi(f.daVersione, 'fallimento', f.test);
    }
  }
  if (cosa === 'baseline' || cosa === 'tutti') {
    for (const o of analisi.osservazioni) {
      if (o.ordine !== 0 || o.stato !== 'fallito') continue;
      if (coppie.some((c) => c.test === o.test && c.shaFallimento === o.sha)) continue; // gia coperto dalla transizione
      coppie.push({ test: o.test, tipo: 'baseline', shaFallimento: o.sha, shaPrecedente: null });
      aggiungi(o.sha, 'fallimento', o.test);
    }
  }
  return { coppie, bersagli };
}

// id del test -> { file, riga } leggendo il report salvato per quella versione.
function posizioniDaReport(dirApp, sha, repoRoot) {
  const f = path.join(dirApp, 'report', `report-${sha8(sha)}.json.gz`);
  if (!fs.existsSync(f)) return new Map();
  const rep = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'));
  const m = new Map();
  for (const t of pw.leggiReport(rep, { repoRoot }).test) m.set(t.id, { file: t.file, riga: t.riga ?? null });
  return m;
}

const filtriPer = (ids, posizioni) => {
  const out = new Set();
  for (const id of ids) {
    const p = posizioni.get(id);
    if (!p || !p.file || !p.riga) return null; // senza riga non si puo selezionare: si ripete la suite intera
    out.add(`${p.file}:${p.riga}`);
  }
  return [...out];
};

// Esegue le ripetizioni di una versione. Restituisce { sha, ruolo, modo, tentativi:[{k, esito, durataSec, arresto, risultati:{id:{stato,sintomo,durataMs}}}] }.
async function ripetiBersaglio(lavoro, bersaglio, posizioni, { volte, Arresto, modo = 'soli' }) {
  const { sha, ruolo } = bersaglio;
  const out = { sha, ruolo, ids: [...bersaglio.ids], modo: null, preparazione: null, tentativi: [] };
  try {
    lavoro.checkout(sha);
    await lavoro.installa(sha);
    await lavoro.preparaRicetta(sha);
    await lavoro.preparaBuild(sha);
    const lista = await lavoro.elencaConBuild(sha);
    await lavoro.installaBrowser(lista.selezione);
    await lavoro.preparaBuild(sha);
    // modo "suite": si ripete l'intera suite (stesso assetto della campagna) e si leggono solo i test cercati; "soli" (predefinito): solo i test falliti, selezionati per file:riga
    const filtri = modo === 'suite' ? null : filtriPer(bersaglio.ids, posizioni);
    out.modo = filtri ? 'soli_falliti' : 'suite_intera';
    out.filtri = filtri;
    for (let k = 1; k <= volte; k++) {
      const t0 = Date.now();
      try {
        const s = await lavoro.suite(sha, lista.selezione, lavoro.bud('versioneMin'), { filtri: filtri || [], etichetta: `${sha8(sha)}-${ruolo}-r${k}`, senzaValidita: true });
        const risultati = {};
        for (const t of s.letto.test) if (bersaglio.ids.has(t.id)) risultati[t.id] = { stato: t.stato, sintomo: t.sintomo ? `${t.sintomo.categoria}/${t.sintomo.dettaglio}` : null, durataMs: t.durataMs };
        out.tentativi.push({ k, esito: Object.keys(risultati).length ? 'completa' : 'test_non_trovati', durataSec: Math.round((Date.now() - t0) / 1000), risultati });
        if (!Object.keys(risultati).length) out.tentativi[out.tentativi.length - 1].dettaglio = `la suite e finita ma nessuno dei ${bersaglio.ids.size} test cercati compare nel report (${s.letto.test.length} test nel report)`;
      } catch (e) {
        if (!(e instanceof Arresto)) throw e;
        out.tentativi.push({ k, esito: 'bloccata', durataSec: Math.round((Date.now() - t0) / 1000), arresto: `${e.fase}:${e.causa}`, dettaglio: String(e.dettaglio || '').slice(0, 200) });
        if (e.causa === 'budget_esaurito') break;
      }
      // Due tentativi consecutivi senza risultato per lo stesso motivo: ripetere ancora costa tempo e non cambia nulla.
      const ultimi = out.tentativi.slice(-2);
      const senzaRis = (t) => t.esito !== 'completa';
      if (ultimi.length === 2 && ultimi.every(senzaRis) && (ultimi[0].arresto || ultimi[0].esito) === (ultimi[1].arresto || ultimi[1].esito)) {
        out.interrotto = `due tentativi consecutivi senza risultato (${ultimi[0].arresto || ultimi[0].esito}): ripetizioni interrotte`;
        break;
      }
    }
  } catch (e) {
    if (!(e instanceof Arresto)) throw e;
    out.preparazione = { arresto: `${e.fase}:${e.causa}`, dettaglio: String(e.dettaglio || '').slice(0, 200) };
  }
  return out;
}

// Cosa e successo ai tentativi di una versione, a parole: "2 completa; 1 bloccata (suite:report_assente)".
function descriviTentativi(bers) {
  if (!bers) return 'non eseguita';
  if (bers.preparazione) return `non eseguibile (${bers.preparazione.arresto})`;
  const per = {};
  for (const t of bers.tentativi) {
    const k = t.esito === 'bloccata' ? `bloccata (${t.arresto})` : t.esito;
    per[k] = (per[k] || 0) + 1;
  }
  const testo = Object.entries(per).map(([k, v]) => `${v} ${k}`).join('; ') || 'nessun tentativo';
  return bers.interrotto ? `${testo}; interrotta` : testo;
}


// Righe del riepilogo: una per test ripetuto.
function costruisciRighe(progetto, coppie, risultati) {
  const per = (sha, ruolo) => risultati.find((r) => r.sha === sha && r.ruolo === ruolo) || null;
  return coppie.map((c) => {
    const bf = per(c.shaFallimento, 'fallimento');
    const bp = c.shaPrecedente ? per(c.shaPrecedente, 'precedente') : null;
    const ef = esitiDi(bf, c.test);
    const ep = esitiDi(bp, c.test);
    const lf = riassumiLato(ef);
    const lp = c.shaPrecedente ? riassumiLato(ep) : null;
    const sintomi = [...new Set((bf ? bf.tentativi : []).flatMap((t) => (t.risultati ? Object.entries(t.risultati).filter(([id, r]) => id === c.test && r.sintomo).map(([, r]) => r.sintomo) : [])))];
    const durate = (bf ? bf.tentativi : []).map((t) => t.risultati?.[c.test]?.durataMs).filter((d) => Number.isFinite(d));
    return {
      progetto, test: c.test, tipo: c.tipo, shaFallimento: c.shaFallimento, shaPrecedente: c.shaPrecedente,
      esitiFallimento: ef.map(lettera).join(' '), tentativiFallimento: lf.tentativi,
      esitiPrecedente: ep.map(lettera).join(' '), tentativiPrecedente: lp ? lp.tentativi : 0,
      verdetto: c.tipo === 'transizione' ? verdettoTransizione(lf, lp) : verdettoFallimento(lf),
      sintomi: sintomi.join(' | '), durataMediaMs: durate.length ? Math.round(durate.reduce((a, b) => a + b, 0) / durate.length) : null,
      modo: bf ? bf.modo : null, provaFallimento: descriviTentativi(bf), provaPrecedente: c.shaPrecedente ? descriviTentativi(bp) : '',
      arresto: [...new Set([bf, bp].filter(Boolean).flatMap((b) => [b.preparazione && b.preparazione.arresto, ...b.tentativi.map((t) => t.arresto)]).filter(Boolean))].join(' | '),
    };
  });
}

const csv = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const COLONNE = ['progetto', 'test', 'tipo', 'shaFallimento', 'shaPrecedente', 'esitiFallimento', 'tentativiFallimento', 'esitiPrecedente', 'tentativiPrecedente', 'verdetto', 'sintomi', 'durataMediaMs', 'modo', 'provaFallimento', 'provaPrecedente', 'arresto'];

function scriviRiepilogo(dirCampagna, righe, { volte, cosa }) {
  fs.writeFileSync(path.join(dirCampagna, 'ripetizioni.csv'), `${COLONNE.join(',')}\n${righe.map((r) => COLONNE.map((c) => csv(r[c])).join(',')).join('\n')}\n`);
  const conta = {};
  for (const r of righe) conta[r.verdetto] = (conta[r.verdetto] || 0) + 1;
  const md = [
    '# Ripetizione dei fallimenti', '',
    `Ripetizioni per versione: fino a ${volte}. Cosa: ${cosa}. Stesso assetto della campagna (Chromium, un worker, zero retry), solo i test indicati.`,
    'Una lettera per tentativo completato: P = passato, F = fallito. Il verdetto descrive la ripetibilita, non la causa.', '',
    '| Verdetto | Test |', '| --- | ---: |', ...Object.entries(conta).map(([k, v]) => `| ${k} | ${v} |`), '',
    '- `transizione_riprodotta`: fallisce in tutti i tentativi sulla versione che fallisce e passa in tutti sulla precedente.',
    '- `instabile`: nella stessa versione passa e fallisce (evidenza di flakiness).',
    '- `non_riprodotta`: il rosso originale non si e ripetuto nei tentativi fatti.',
    '- `precedente_gia_fallisce` / `precedente_instabile`: la versione "buona" non e stabile, quindi il passaggio non e una transizione pulita.',
    '- `fallimento_riprodotto`: fallisce sempre alla baseline (stesso assetto).',
    '- `non_verificata`: nessun tentativo utile (versione bloccata, test non trovati, budget).', '',
    '| Applicazione | Test | Fallisce | Passava | Tentativi | Verdetto | Cosa e successo |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...righe.map((r) => `| ${r.progetto} | ${r.test.slice(0, 80)} | ${r.shaFallimento.slice(0, 8)} ${r.esitiFallimento} | ${r.shaPrecedente ? `${r.shaPrecedente.slice(0, 8)} ${r.esitiPrecedente}` : '-'} | ${r.tentativiFallimento}/${r.tentativiPrecedente} | ${r.verdetto} | fallisce: ${r.provaFallimento}${r.provaPrecedente ? `; passava: ${r.provaPrecedente}` : ''} |`),
  ];
  fs.writeFileSync(path.join(dirCampagna, 'ripetizioni.md'), `${md.join('\n')}\n`);
  scriviHtml(path.join(dirCampagna, 'ripetizioni.md'));
  return conta;
}


// Cartella di una campagna: percorso, nome sotto "risultati" oppure "ultima".
function trovaCampagna(cfg, arg, uso) {
  const radice = path.join(cfg.base, 'risultati');
  let dir = arg;
  if (!dir) throw new Error(uso);
  // "ultima" e una parola chiave anche se arriva come percorso (/risultati/ultima) e quella cartella non esiste
  if (dir !== 'ultima' && path.basename(dir) === 'ultima' && !fs.existsSync(dir)) dir = 'ultima';
  if (dir === 'ultima') {
    const elenco = cartelleCampagna(radice);
    if (!elenco.length) throw new Error(`Nessuna campagna (replay-* o facile-*) in ${radice}`);
    dir = path.join(radice, elenco[elenco.length - 1]);
  } else if (!path.isAbsolute(dir) && !fs.existsSync(dir)) dir = path.join(radice, dir);
  dir = path.resolve(dir);
  if (!fs.existsSync(path.join(dir, 'app'))) throw new Error(`Cartella di campagna non valida (manca "app"): ${dir}`);
  return dir;
}

// Controllo positivo: confronta le versioni di una campagna eseguita con --caso <id> con gli esiti attesi del caso noto.
//   node e2ereplay.cjs controllo <campagna|ultima> [--caso id]
function controlloCampagna(args, cfg) {
  const dir = trovaCampagna(cfg, args._[1] || 'ultima', 'Uso: node e2ereplay.cjs controllo <cartella-campagna|ultima> [--caso id]');
  let fatti = 0;
  for (const nome of fs.readdirSync(path.join(dir, 'app')).sort()) {
    const app = leggiApp(path.join(dir, 'app', nome));
    if (!app) continue;
    const id = typeof args.caso === 'string' ? args.caso : app.esito.caso;
    if (!id) continue;
    const caso = casoPerId(id);
    if (caso.progetto.toLowerCase() !== app.esito.progetto.toLowerCase()) continue;
    const r = confrontaCaso(caso, app.versioni);
    scriviControllo(dir, caso, r);
    fatti++;
    console.log(`Caso ${caso.id}: versioni eseguite ${r.versioniEseguite}/${r.versioniPreviste}; ${r.riprodotto ? 'RIPRODOTTO dal flusso automatico' : 'NON riprodotto del tutto'}.`);
    for (const riga of r.righe) console.log(`  ${riga.riprodotto ? 'ok     ' : 'diverso'} ${riga.test}: ${riga.ruoli.map((x) => `${x.ruolo}=${x.osservato}${x.ok ? '' : `(atteso ${x.atteso})`}`).join(', ')}`);
    console.log(`  Scritto in ${dir}: controllo-${caso.id}.md`);
  }
  if (!fatti) console.log('Nessun caso noto in questa campagna: eseguire con --caso <id> (casi disponibili in dati/casi_noti.json).');
  return 0;
}

// Ripete i fallimenti osservati in una campagna gia eseguita: stessa versione, stesso assetto, solo i test indicati.
//   node e2ereplay.cjs ripeti <cartella-campagna|ultima> [--volte 5] [--cosa transizioni|baseline|iniziali|tutti] [--solo owner/repo[,..]] [--ore N]
async function ripetiCampagna(args, cfg, runtime, nodeMajor) {
  const dir = trovaCampagna(cfg, args._[1], 'Uso: node e2ereplay.cjs ripeti <cartella-campagna|ultima> [--volte 5] [--cosa transizioni|baseline|iniziali|tutti] [--modo soli|suite] [--solo owner/repo] [--ore N]');
  // "Stesso assetto della campagna" vale anche per i worker: si usa il numero con cui e stata eseguita la campagna, salvo --workers esplicito.
  const wCampagna = workersDiCampagna(dir);
  if (args.workers === undefined && wCampagna !== null && wCampagna !== cfg.workers) cfg.workers = wCampagna;
  // Stesso limite di test della campagna: le applicazioni ammesse con un limite piu alto non si fermano alla ripetizione.
  const mCampagna = massimoTestDiCampagna(dir);
  if (args['massimo-test'] === undefined && mCampagna !== null && mCampagna > cfg.massimoTest) cfg.massimoTest = mCampagna;
  const volte = Math.min(20, Math.max(1, Number(args.volte) || 5));
  const cosa = ['transizioni', 'baseline', 'iniziali', 'tutti'].includes(args.cosa) ? args.cosa : 'transizioni';
  const modo = args.modo === 'suite' ? 'suite' : 'soli';
  const solo = typeof args.solo === 'string' ? args.solo.split(',').map((s) => s.trim().toLowerCase()) : null;
  const lavoroDir = cartellaLavoro(cfg.base);
  const ctx = { cfg, outDir: dir, lavoroDir, base: cfg.base, nodeMajor, runtime, runtimePreferito: nodeMajor, scadenzaTotale: Date.now() + (args.ore ? Number(args.ore) : cfg.budget.totaleOre) * 3600000 };
  console.log(`Campagna: ${dir}\nRipetizioni: fino a ${volte} per versione; cosa: ${cosa}; modo: ${modo === 'suite' ? 'intera suite' : 'soli test falliti'}; worker: ${cfg.workers}.`);
  const righeTutte = [];
  for (const nome of fs.readdirSync(path.join(dir, 'app')).sort()) {
    const app = leggiApp(path.join(dir, 'app', nome));
    if (!app || !app.esito.baseline || !app.esito.piano) continue;
    const progetto = app.esito.progetto;
    if (solo && !solo.includes(progetto.toLowerCase())) continue;
    const repoApp = path.join(lavoroDir, slug(progetto), 'repo');
    const analisi = analizzaApp(app, { risolviBlob: (sha, file) => blobDaClone(repoApp, sha, file) });
    if (analisi.sintesi.senzaPassati) { console.log(`  ${progetto}: nessun test passato in nessuna versione: riportata a parte, non si ripete`); continue; }
    const { coppie, bersagli } = selezionaBersagli(analisi, { cosa });
    if (!coppie.length) { console.log(`  ${progetto}: nessun test da ripetere`); continue; }
    console.log(`  ${progetto}: ${coppie.length} test su ${bersagli.size} versioni da ripetere...`);
    const cand = { progetto, commit: app.esito.commit };
    const lavoro = new Lavoro(cand, { piano: app.esito.piano }, ctx);
    lavoro.rt = scegliRuntime(app.esito.piano.engineNode, runtime, nodeMajor) || lavoro.rt;
    lavoro.scadenza = Date.now() + lavoro.bud('appMin') * 60000;
    const risultati = [];
    for (const b of [...bersagli.values()].sort((x, y) => (x.ruolo > y.ruolo ? -1 : 1))) {
      if (Date.now() > ctx.scadenzaTotale) { console.log('  budget totale esaurito: le versioni rimaste restano non verificate'); break; }
      try {
        scarica(lavoro.repo, progetto, b.sha, 1);
      } catch (e) {
        risultati.push({ sha: b.sha, ruolo: b.ruolo, ids: [...b.ids], modo: null, preparazione: { arresto: 'clone:fetch_fallito', dettaglio: String(e.message).slice(0, 200) }, tentativi: [] });
        console.log(`    ${b.ruolo} ${b.sha.slice(0, 8)}: versione non raggiungibile (${String(e.message).slice(0, 80)})`);
        continue;
      }
      const posizioni = posizioniDaReport(lavoro.dirApp, b.sha, lavoro.repo);
      const r = await ripetiBersaglio(lavoro, b, posizioni, { volte, Arresto, modo });
      risultati.push(r);
      fs.mkdirSync(path.join(dir, 'ripetizioni', slug(progetto)), { recursive: true });
      fs.writeFileSync(path.join(dir, 'ripetizioni', slug(progetto), `${b.sha.slice(0, 8)}-${b.ruolo}.json`), JSON.stringify(r, null, 2));
      const t = r.tentativi.filter((x) => x.esito === 'completa').length;
      console.log(`    ${b.ruolo} ${b.sha.slice(0, 8)}: ${r.preparazione ? `non eseguibile (${r.preparazione.arresto})` : `${t}/${volte} tentativi completati (${r.modo})${t < r.tentativi.length ? `; ${r.tentativi.filter((x) => x.esito !== 'completa').map((x) => x.arresto || x.esito).join(', ')}` : ''}${r.interrotto ? `; ${r.interrotto}` : ''}`}`);
    }
    righeTutte.push(...costruisciRighe(progetto, coppie, risultati));
    // le ripetizioni ridanno la pulizia delle dipendenze fatta dopo ogni applicazione
    if (cfg.pulisciDipendenze) rimuoviDipendenzeApp(lavoro.repo, lavoro.dirInst);
  }
  if (!righeTutte.length) { console.log('Niente da ripetere (nessuna transizione o fallimento nei criteri scelti).'); return 0; }
  const conta = scriviRiepilogo(dir, righeTutte, { volte, cosa });
  console.log(`\nVerdetti: ${Object.entries(conta).map(([k, v]) => `${k} ${v}`).join(', ')}.\nScritti in ${dir}: ripetizioni.md, ripetizioni.csv, ripetizioni/`);
  // Riepilogo delle finestre aggiornato con le ripetizioni (lo stesso che produce finestre.cjs)
  try {
    const analisi = [];
    for (const nome of fs.readdirSync(path.join(dir, 'app')).sort()) {
      const app = leggiApp(path.join(dir, 'app', nome));
      if (!app) continue;
      const repoApp = path.join(lavoroDir, slug(app.esito.progetto), 'repo');
      analisi.push(analizzaApp(app, { risolviBlob: (sha, file) => blobDaClone(repoApp, sha, file), ripetizioni: leggiRipetizioni(path.join(dir, 'ripetizioni', nome)) }));
    }
    scriviRisultati(path.join(dir, 'finestre'), analisi);
    console.log(`Finestre aggiornate con le ripetizioni: ${path.join(dir, 'finestre', 'riepilogo-finestre.md')}`);
  } catch (e) {
    console.log(`Finestre non aggiornate (${String(e.message).slice(0, 100)}): lanciare finestre.cjs sulla campagna.`);
  }
  return 0;
}


module.exports = { trovaCampagna, controlloCampagna, ripetiCampagna, riassumiLato, verdettoTransizione, verdettoFallimento, selezionaBersagli, posizioniDaReport, filtriPer, ripetiBersaglio, costruisciRighe, scriviRiepilogo, esitiDi };
