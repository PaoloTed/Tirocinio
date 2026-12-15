'use strict';
// Analisi delle "finestre" di test invariati.
//
// Una FINESTRA e una serie di versioni consecutive (in ordine cronologico) in cui il FILE di un test e identico
// (stesso identificativo Git) e il test e presente. Dentro una finestra l'unica cosa che puo cambiare l'esito di quel
// test, per quello che osserviamo, e l'applicazione (o l'ambiente): per questo e il criterio scelto con il professore.
// Limite dichiarato: configurazione, fixture e helper possono cambiare anche se il file del test e identico.
// Di questi controlliamo solo la configurazione Playwright (campo configCambiata).
//
// Classi (esclusive) assegnate a ogni finestra valutabile, in quest'ordine di priorita:
//   passa_poi_fallisce   almeno un passaggio passato -> fallito tra due osservazioni utili consecutive
//   fallito_dall_inizio  la prima osservazione della finestra e gia un fallimento (poi resta fallito o si corregge)
//   sempre_passante      tutte le osservazioni utili sono passate
//   non_valutabile       meno di due osservazioni utili, oppure file non verificabile (vedi "motivo")
// Una transizione NON e una regressione: e una transizione osservata. Senza ripetizioni lo stato e "non_verificato".
const fs = require('node:fs');
const path = require('node:path');
const { sintomoAggiornato, classificaAndamento } = require('./playwright.cjs');
const { git } = require('./ispezione.cjs');
const { cartelleCampagna, versioneRiconosciuta } = require('./percorsi.cjs');
const { scriviHtml } = require('./html.cjs');
const { giorniTra, riassuntoStoria, leggiCommitInfo } = require('./storia.cjs');

const sha8 = (s) => String(s || '').slice(0, 8);
const utile = (stato) => stato === 'passato' || stato === 'fallito';

// ---------------------------------------------------------------------------------------------
// Lettura dei risultati di una applicazione (cartella app/<slug>/ scritta da "esegui")
const V = require('./verdetti.cjs');

function leggiApp(dirApp) {
  const fileEsito = path.join(dirApp, 'esito.json');
  if (!fs.existsSync(fileEsito)) return null;
  const esito = JSON.parse(fs.readFileSync(fileEsito, 'utf8'));
  const dirVersioni = path.join(dirApp, 'versioni');
  const versioni = fs.existsSync(dirVersioni)
    ? fs.readdirSync(dirVersioni).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dirVersioni, f), 'utf8')))
    : [];
  return { esito, versioni, dirApp, commitInfo: leggiCommitInfo(dirApp) };
}

// Identificativo Git (blob) di un file a un commit, letto da un clone locale. null se non disponibile.
function blobDaClone(repo, sha, file) {
  if (!repo || !fs.existsSync(path.join(repo, '.git'))) return null;
  const out = git(repo, ['rev-parse', '-q', '--verify', `${sha}:${file}`], { tollera: true });
  return out && out.trim() ? out.trim() : null;
}

// ---------------------------------------------------------------------------------------------
// Classificazione di una finestra. "osservazioni" e in ordine cronologico (dalla piu vecchia alla piu recente);
// ogni elemento ha almeno { stato, ordine } dove "ordine" e la posizione nel percorso (0 = piu recente).
function classificaFinestra(osservazioni, { fileVerificato = true } = {}) {
  const utili = osservazioni.filter((o) => utile(o.stato));
  const primo = utili[0]?.stato || null;
  const ultimo = utili[utili.length - 1]?.stato || null;
  const base = { osservazioniUtili: utili.length, primoEsito: primo, ultimoEsito: ultimo, transizioni: [], andamento: null };
  if (!fileVerificato) return { ...base, classe: 'non_valutabile', motivo: 'file_non_verificato' };
  if (utili.length < 2) return { ...base, classe: 'non_valutabile', motivo: utili.length ? 'una_sola_osservazione' : 'nessuna_osservazione_utile' };

  const andamento = classificaAndamento(utili.map((o) => o.stato));
  const transizioni = [];
  for (let i = 1; i < utili.length; i++) {
    if (utili[i - 1].stato === 'passato' && utili[i].stato === 'fallito') transizioni.push({ prima: utili[i - 1], dopo: utili[i] });
  }
  const comune = { ...base, andamento, transizioni };
  if (transizioni.length) return { ...comune, classe: 'passa_poi_fallisce', motivo: null };
  if (primo === 'fallito') return { ...comune, classe: 'fallito_dall_inizio', motivo: ultimo === 'passato' ? 'poi_corretto' : 'resta_fallito' };
  return { ...comune, classe: 'sempre_passante', motivo: null };
}

// Ripetizioni dei soli test falliti sulla stessa versione e con lo stesso assetto (fino a 5, protocollo dichiarato).
// Il primo esito (quello che ha generato il sospetto) non conta come ripetizione.
function classificaRipetizioni(esitiRipetizioni) {
  const r = (esitiRipetizioni || []).filter(utile);
  const passati = r.filter((s) => s === 'passato').length;
  const falliti = r.length - passati;
  let stato;
  if (!r.length) stato = 'non_verificato';
  else if (passati && falliti) stato = 'instabile'; // passa e fallisce a parita di versione e assetto
  else if (falliti) stato = 'riprodotto'; // fallisce in tutti i tentativi fatti
  else stato = 'non_riprodotto'; // il rosso originale non si e ripetuto
  return { stato, tentativi: r.length, passati, falliti };
}

// ---------------------------------------------------------------------------------------------
// Analisi di una applicazione.
//  app = { esito, versioni, dirApp }   (da leggiApp)
//  risolviBlob(sha, file) -> blob|null  (ripiego per risultati vecchi, senza blobTest)
// Risultati di "ripeti" per un'applicazione: tutti i file ripetizioni/<app>/*.json della campagna.
function leggiRipetizioni(dirRipetizioniApp) {
  if (!dirRipetizioniApp || !fs.existsSync(dirRipetizioniApp)) return [];
  return fs.readdirSync(dirRipetizioniApp).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dirRipetizioniApp, f), 'utf8')));
}

// Unisce le ripetizioni alle finestre: per una transizione, il verdetto sulle due versioni; per un fallimento iniziale, quello sulla prima osservazione della finestra (o, se manca, sulla baseline).
function applicaRipetizioni(finestre, ripetizioni, shaBaseline) {
  if (!ripetizioni || !ripetizioni.length) return;
  const trova = (sha, ruolo, id) => ripetizioni.find((r) => r.sha === sha && r.ruolo === ruolo && (r.ids || []).includes(id)) || null;
  for (const f of finestre) {
    if (f.classe === 'passa_poi_fallisce' && f.primaTransizione) {
      const bf = trova(f.primaTransizione.aVersione, 'fallimento', f.test);
      const bp = trova(f.primaTransizione.daVersione, 'precedente', f.test);
      if (!bf && !bp) continue;
      const lf = V.riassumiLato(V.esitiDi(bf, f.test));
      const lp = bp ? V.riassumiLato(V.esitiDi(bp, f.test)) : null;
      const v = V.verdettoTransizione(lf, lp);
      f.ripetizione = v === 'non_verificata' ? 'non_verificato' : v;
      f.ripetizioneEsitiFallimento = V.esitiDi(bf, f.test).map(V.lettera).join(' ');
      f.ripetizioneEsitiPrecedente = V.esitiDi(bp, f.test).map(V.lettera).join(' ');
    } else if (f.classe === 'fallito_dall_inizio' && (f.daVersione || shaBaseline)) {
      const bf = (f.daVersione && trova(f.daVersione, 'fallimento', f.test)) || (shaBaseline && trova(shaBaseline, 'fallimento', f.test));
      if (!bf) continue;
      const lf = V.riassumiLato(V.esitiDi(bf, f.test));
      const v = V.verdettoFallimento(lf);
      f.ripetizione = v === 'non_verificato' ? 'non_verificato' : v;
      f.ripetizioneEsitiFallimento = V.esitiDi(bf, f.test).map(V.lettera).join(' ');
      f.ripetizioneEsitiPrecedente = '';
    }
  }
}

// Campagne dentro una cartella dei risultati prodotte da una versione dello strumento che salva l'identificativo Git dei file di test
// (versione precedente dello strumento che li salva, oppure E2EReplay): senza, le finestre non sarebbero verificabili. Ordinate per nome (= per data).
function campagneRecenti(radice, { minimo = 8 } = {}) {
  const out = [];
  for (const d of cartelleCampagna(radice)) {
    const dir = path.join(radice, d);
    try {
      const v = JSON.parse(fs.readFileSync(path.join(dir, 'configurazione-usata.json'), 'utf8')).versioneStrumento || '';
      if (versioneRiconosciuta(v, minimo)) out.push(dir);
    } catch {
      /* campagna senza configurazione-usata.json: non si sa con quale versione e stata prodotta */
    }
  }
  return out;
}

// La campagna piu recente (replay-* o facile-*, con la sottocartella app) dentro una cartella dei risultati.
function ultimaCampagna(radice) {
  const elenco = cartelleCampagna(radice);
  return elenco.length ? path.join(radice, elenco[elenco.length - 1]) : null;
}

// Numero di worker con cui e stata eseguita una campagna (da configurazione-usata.json); null se non noto.
function workersDiCampagna(dir) {
  try {
    const w = JSON.parse(fs.readFileSync(path.join(dir, 'configurazione-usata.json'), 'utf8')).workers;
    return Number.isInteger(w) ? w : null;
  } catch {
    return null;
  }
}

// Limite di esecuzioni per applicazione con cui e stata eseguita una campagna (da configurazione-usata.json); null se non noto.
// La ripetizione rilegge la lista dei test con lo stesso limite: senza, un'applicazione ammessa con -MassimoTest 210 si fermerebbe al limite predefinito.
function massimoTestDiCampagna(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'configurazione-usata.json'), 'utf8')).massimoTest;
    return Number.isInteger(m) && m > 0 ? m : null;
  } catch {
    return null;
  }
}

// Cicli (1.1.0): un'applicazione eseguita una versione per campagna (ciclo con Docker Compose, strumenti/Ciclo-Compose.ps1) dichiara la sua storia in
// <cartella dei risultati>/cicli/<owner__repo>.json: { progetto, storia: [sha piu recente, ..., sha piu vecchio] }. Restituisce progetto (minuscolo) -> storia.
function leggiCicli(campagne) {
  const cicli = new Map();
  for (const radice of new Set(campagne.map((c) => path.dirname(c)))) {
    const dir = path.join(radice, 'cicli');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      try {
        const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')); // PowerShell 5.1 scrive il BOM
        // creatoUtc (1.1.1): quando e iniziato il ciclo. Le campagne iniziate prima appartengono a un ciclo precedente (altra storia o altra configurazione) e non si uniscono.
        if (c && typeof c.progetto === 'string' && Array.isArray(c.storia) && c.storia.length && c.storia.every((s) => typeof s === 'string')) cicli.set(c.progetto.toLowerCase(), { progetto: c.progetto, storia: c.storia.map((s) => s.toLowerCase()), creatoUtc: typeof c.creatoUtc === 'string' ? c.creatoUtc : null, file: path.join(dir, f) });
      } catch {
        /* file di ciclo illeggibile: si ignora, si usa la regola di una campagna per applicazione */
      }
    }
  }
  return cicli;
}

// Inizio di una campagna dal nome della cartella (replay-AAAAMMGG-OOMMSS, ora UTC del contenitore); null se il nome non e in questa forma.
function inizioCampagna(nome) {
  const m = /-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(String(nome));
  if (!m) return null;
  const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  return Number.isNaN(t) ? null : t;
}

// Unisce le versioni di un'applicazione eseguite in campagne diverse (una versione per campagna, baseline-only) in un'unica storia.
// "voci" = { campagna, dirCampagna, nome, app }[] in ordine di campagna; l'ordine nella storia dichiarata dal ciclo (0 = piu recente) diventa
// "ordine" di ogni versione. Le versioni della storia mai eseguite (compose non partito, applicazione ferma) restano lacune dichiarate: non si interpolano.
function unisciCiclo(voci, storia) {
  const perSha = new Map();
  for (const voce of voci) {
    for (const ver of voce.app.versioni) {
      const sha = String(ver.sha || '').toLowerCase();
      if (storia.includes(sha)) perSha.set(sha, { ver, voce }); // a parita di versione vince la campagna piu recente
    }
  }
  const versioni = [];
  storia.forEach((sha, ordine) => {
    const x = perSha.get(sha);
    if (x) versioni.push({ ...x.ver, ordine });
  });
  if (!versioni.length) return null;
  const primo = perSha.get(String(versioni[0].sha).toLowerCase());
  const base = primo.voce.app;
  const campagneUsate = [...new Set([...perSha.values()].map((x) => x.voce.campagna))].sort();
  const mancanti = storia.map((sha, ordine) => ({ sha, ordine })).filter((x) => !perSha.has(x.sha));
  const storicoComplete = versioni.filter((v) => v.ordine > 0).length;
  const esito = {
    ...base.esito,
    baseline: versioni[0].ordine === 0 ? base.esito.baseline : undefined,
    arresto: null,
    storico: {
      considerate: storia.length - 1,
      complete: storicoComplete,
      bloccate: mancanti.filter((x) => x.ordine > 0).length,
      arrestoStorico: null,
      versioni: mancanti.filter((x) => x.ordine > 0).map((x) => ({ sha: x.sha, ordine: x.ordine, esito: 'bloccata', arresto: { fase: 'ciclo', causa: 'versione_non_eseguita' } })),
    },
    transizioni: [],
    ciclo: { versioniDichiarate: storia.length, versioniEseguite: versioni.length, campagne: campagneUsate },
  };
  const commitInfo = Object.assign({}, ...voci.map((v) => v.app.commitInfo || {}));
  return { app: { esito, versioni, dirApp: base.dirApp, commitInfo }, campagne: campagneUsate, voceBase: primo.voce };
}

// Una riga per applicazione da piu campagne: se un'applicazione compare in piu campagne si prende quella con piu versioni complete
// (a parita, la piu recente). Restituisce le applicazioni da analizzare e, per ognuna, da quale campagna proviene e dove altro compare.
// Eccezione (1.1.0): le applicazioni con un ciclo dichiarato (cartella cicli/) si uniscono versione per versione tra le campagne.
function raccogliApplicazioni(campagne, { escludiCasi = false, unisciCicli = escludiCasi } = {}) {
  const scelte = new Map();
  const presenze = new Map();
  const tutte = new Map();
  const esclusi = [];
  const campagneEscluse = [];
  for (const campagna of campagne) {
    const base = path.join(campagna, 'app');
    if (!fs.existsSync(base)) continue;
    const nomeCampagna = path.basename(campagna);
    // Con piu campagne si usano solo quelle del protocollo di base (un worker): una sonda a piu worker non sostituisce i dati di base.
    const w = workersDiCampagna(campagna);
    if (escludiCasi && w !== null && w !== 1) { campagneEscluse.push({ campagna: nomeCampagna, workers: w }); continue; }
    for (const nome of fs.readdirSync(base).sort()) {
      const app = leggiApp(path.join(base, nome));
      if (!app) continue;
      // I casi noti (controllo positivo) non sono campione: con piu campagne si escludono, e si analizzano da soli (una sola campagna).
      if (escludiCasi && app.esito.caso) { esclusi.push({ progetto: app.esito.progetto, caso: app.esito.caso, campagna: nomeCampagna }); continue; }
      const k = app.esito.progetto.toLowerCase();
      const n = app.versioni.length;
      if (!presenze.has(k)) presenze.set(k, []);
      presenze.get(k).push({ campagna: nomeCampagna, versioni: n });
      if (!tutte.has(k)) tutte.set(k, []);
      tutte.get(k).push({ campagna: nomeCampagna, dirCampagna: campagna, nome, app });
      const att = scelte.get(k);
      if (!att || n > att.versioni || (n === att.versioni && nomeCampagna > att.campagna)) scelte.set(k, { campagna: nomeCampagna, dirCampagna: campagna, nome, app, versioni: n });
    }
  }
  // Applicazioni con un ciclo dichiarato: una sola applicazione con le versioni di tutte le campagne che ne hanno una nella storia
  const cicliUniti = [];
  // Per un'applicazione con un ciclo: campagne unite nel ciclo e campagne ignorate (precedenti all'inizio del ciclo). Non sono "altre campagne".
  const dentroCiclo = new Map();
  // Solo con piu campagne (--tutte): una campagna sola conterrebbe una versione sola e il resto della storia sembrerebbe bloccato.
  for (const [k, ciclo] of (unisciCicli ? leggiCicli(campagne) : new Map())) {
    const tutteVoci = tutte.get(k);
    if (!tutteVoci || !tutteVoci.length) continue;
    // Campagne precedenti all'inizio di questo ciclo: non si uniscono (la storia o la configurazione erano diverse)
    const inizio = ciclo.creatoUtc ? Date.parse(ciclo.creatoUtc) : NaN;
    const voci = Number.isNaN(inizio) ? tutteVoci : tutteVoci.filter((v) => { const t = inizioCampagna(v.campagna); return t === null || t >= inizio; });
    const ignorate = tutteVoci.length - voci.length;
    const nomiIgnorate = new Set(tutteVoci.filter((v) => !voci.includes(v)).map((v) => v.campagna));
    if (!voci.length) continue;
    const u = unisciCiclo([...voci].sort((a, b) => a.campagna.localeCompare(b.campagna)), ciclo.storia);
    if (!u) continue;
    scelte.set(k, { campagna: `ciclo (${u.campagne.length} campagne)`, dirCampagna: u.voceBase.dirCampagna, nome: u.voceBase.nome, app: u.app, versioni: u.app.versioni.length });
    cicliUniti.push({ progetto: u.app.esito.progetto, versioniDichiarate: ciclo.storia.length, versioniEseguite: u.app.versioni.length, campagne: u.campagne, campagneIgnorate: ignorate });
    dentroCiclo.set(k, { nomi: new Set([...u.campagne, ...nomiIgnorate]), ignorate });
  }
  const risultati = [...scelte.values()].sort((a, b) => a.app.esito.progetto.localeCompare(b.app.esito.progetto));
  const fonti = risultati.map((r) => ({
    progetto: r.app.esito.progetto,
    campagna: r.campagna,
    versioniComplete: r.versioni,
    altre: (presenze.get(r.app.esito.progetto.toLowerCase()) || []).filter((x) => x.campagna !== r.campagna && !(dentroCiclo.get(r.app.esito.progetto.toLowerCase())?.nomi.has(x.campagna))),
    campagneIgnorate: dentroCiclo.get(r.app.esito.progetto.toLowerCase())?.ignorate || 0,
  }));
  return { risultati, fonti, esclusi, campagneEscluse, cicliUniti };
}

function analizzaApp(app, { risolviBlob = null, ripetizioni = null, risolviCommit = null } = {}) {
  const { esito } = app;
  // Cronologico: la piu vecchia (ordine piu alto) per prima.
  const versioni = [...app.versioni].sort((a, b) => b.ordine - a.ordine);
  const ordiniCompleti = new Set(versioni.map((v) => v.ordine));
  const bloccateTra = (ordineVecchio, ordineNuovo) => {
    let n = 0;
    for (let o = ordineNuovo + 1; o < ordineVecchio; o++) if (!ordiniCompleti.has(o)) n++;
    return n;
  };

  // Data e tipo dei commit (1.0.2): dal file commit-info.json della campagna oppure, per le campagne vecchie, dal clone (risolviCommit).
  const infoNote = app.commitInfo || {};
  const infoNuove = {};
  const infoDi = (v) => {
    if (infoNote[v.sha]) return infoNote[v.sha];
    if (!Object.prototype.hasOwnProperty.call(infoNuove, v.sha)) infoNuove[v.sha] = risolviCommit ? risolviCommit(v.sha) : null;
    return infoNuove[v.sha];
  };
  const blobDi = (v, file) => {
    if (v.blobTest && Object.prototype.hasOwnProperty.call(v.blobTest, file)) return v.blobTest[file] || null;
    return risolviBlob ? risolviBlob(v.sha, file) : null;
  };
  const blobConfigDi = (v) => {
    if (v.blobConfig !== undefined) return v.blobConfig || null;
    return null;
  };

  // Osservazioni per test, in ordine cronologico.
  const perTest = new Map();
  versioni.forEach((v, pos) => {
    const inf = infoDi(v) || {};
    for (const t of v.test || []) {
      if (!perTest.has(t.id)) perTest.set(t.id, []);
      perTest.get(t.id).push({ pos, sha: v.sha, ordine: v.ordine, stato: t.stato, durataMs: t.durataMs ?? null, sintomo: sintomoAggiornato(t), messaggio: t.messaggio || '', file: t.file, titolo: t.titolo, progetto: t.progetto, blob: blobDi(v, t.file), blobConfig: blobConfigDi(v), data: inf.data || null, tipo: inf.tipo || null });
    }
  });

  // Applicazione senza alcun test passato in nessuna versione osservata: non produce finestre interpretabili (i fallimenti possono dipendere dall'ambiente,
  // non dai test) e falserebbe i conteggi; resta nei file ma si riporta a parte.
  const senzaPassati = perTest.size > 0 && ![...perTest.values()].some((obs) => obs.some((o) => o.stato === 'passato'));
  const finestre = [];
  const osservazioni = [];
  for (const [id, obs] of perTest) {
    obs.sort((a, b) => a.pos - b.pos);
    let corrente = null;
    let numero = 0;
    const chiudi = () => {
      if (!corrente) return;
      const verificato = corrente.blob !== null;
      const cl = classificaFinestra(corrente.obs, { fileVerificato: verificato });
      const configs = corrente.obs.map((o) => o.blobConfig);
      const configNota = configs.every((c) => c !== null);
      const prima = cl.transizioni[0] || null;
      const durate = corrente.obs.map((o) => o.durataMs).filter((d) => d !== null);
      finestre.push({
        progetto: esito.progetto,
        test: id,
        file: corrente.obs[0].file,
        titolo: corrente.obs[0].titolo,
        browser: corrente.obs[0].progetto,
        finestra: corrente.numero,
        daVersione: corrente.obs[0].sha,
        aVersione: corrente.obs[corrente.obs.length - 1].sha,
        osservazioni: corrente.obs.length,
        osservazioniUtili: cl.osservazioniUtili,
        // Tempo coperto dalla finestra (data del commit piu vecchio e del piu recente) e passi tra versioni consecutive dovuti solo alle dipendenze.
        daData: corrente.obs[0].data,
        aData: corrente.obs[corrente.obs.length - 1].data,
        giorni: giorniTra(corrente.obs[0].data, corrente.obs[corrente.obs.length - 1].data),
        passiSoloDipendenze: corrente.obs.slice(1).some((o) => o.tipo) ? corrente.obs.slice(1).filter((o) => o.tipo === 'solo_dipendenze').length : null,
        versioniBloccateDentro: corrente.obs.slice(1).reduce((n, o, i) => n + bloccateTra(corrente.obs[i].ordine, o.ordine), 0),
        configCambiata: configNota ? new Set(configs).size > 1 : null,
        classe: cl.classe,
        motivo: cl.motivo,
        primoEsito: cl.primoEsito,
        ultimoEsito: cl.ultimoEsito,
        andamento: cl.andamento ? cl.andamento.tipo : null,
        numeroTransizioni: cl.transizioni.length,
        primaTransizione: prima
          ? (() => {
              const lacune = bloccateTra(prima.prima.ordine, prima.dopo.ordine);
              return { daVersione: prima.prima.sha, aVersione: prima.dopo.sha, adiacente: lacune === 0 && prima.prima.ordine - prima.dopo.ordine === 1, versioniBloccateTra: lacune, sintomo: prima.dopo.sintomo };
            })()
          : null,
        durataMediaMs: durate.length ? Math.round(durate.reduce((a, b) => a + b, 0) / durate.length) : null,
        ripetizione: cl.classe === 'passa_poi_fallisce' ? 'non_verificato' : null,
        // Come fallisce il test: sintomo del primo fallimento della finestra (letto dal messaggio di errore: caratterizzazione, non causa).
        sintomo: (() => { const o = corrente.obs.find((x) => x.stato === 'fallito'); return o && o.sintomo ? o.sintomo : null; })(),
        remoto: baselineSuSitoRemoto(esito),
        assistita: appAssistita(esito),
        senzaPassati,
        // Inizio del messaggio di errore del primo fallimento, su una riga (serve a controllare i fallimenti non classificati).
        messaggio: (() => { const o = corrente.obs.find((x) => x.stato === 'fallito'); return o && o.messaggio ? String(o.messaggio).replace(/\s+/g, ' ').trim().slice(0, 200) : ''; })(),
      });
      corrente = null;
    };
    for (const o of obs) {
      const noto = o.blob !== null;
      const continua = corrente && o.pos === corrente.ultimoPos + 1 && (noto ? corrente.blob === o.blob : corrente.blob === null);
      if (!continua) {
        chiudi();
        corrente = { numero: ++numero, blob: o.blob, ultimoPos: o.pos, obs: [] };
      }
      corrente.obs.push(o);
      corrente.ultimoPos = o.pos;
      osservazioni.push({ progetto: esito.progetto, sha: o.sha, ordine: o.ordine, test: id, browser: o.progetto, stato: o.stato, durataMs: o.durataMs, sintomo: o.sintomo ? `${o.sintomo.categoria}/${o.sintomo.dettaglio}` : '', blobFile: o.blob, finestra: numero });
    }
    chiudi();
  }

  const bloccate = (esito.storico?.versioni || []).filter((v) => v.esito === 'bloccata');
  const arrestiBloccate = {};
  for (const v of bloccate) {
    const k = v.arresto ? `${v.arresto.fase}:${v.arresto.causa}` : 'sconosciuto';
    arrestiBloccate[k] = (arrestiBloccate[k] || 0) + 1;
  }
  const sintesi = {
    progetto: esito.progetto,
    classeScreening: esito.classe || null,
    baselineValida: !!esito.baseline,
    arresto: esito.arresto ? `${esito.arresto.fase}:${esito.arresto.causa}` : null,
    arrestoStorico: esito.storico?.arrestoStorico || null,
    versioniConsiderate: esito.storico?.considerate ?? 0,
    versioniComplete: versioni.length, // baseline inclusa
    versioniBloccate: bloccate.length,
    arrestiVersioniBloccate: arrestiBloccate,
    testDistinti: perTest.size,
    senzaPassati,
    ambiente: esito.ambiente || null,
  };
  const commit = versioni.map((v) => ({ progetto: esito.progetto, sha: v.sha, ordine: v.ordine, ...(infoDi(v) || {}) }));
  sintesi.storia = riassuntoStoria(commit);
  applicaRipetizioni(finestre, ripetizioni, esito.baseline && esito.baseline.sha);
  // commitInfoNuove: informazioni lette dal clone adesso, da salvare accanto ai risultati (cmd-finestre.cjs)
  return { sintesi, finestre, osservazioni, commit, commitInfoNuove: Object.fromEntries(Object.entries(infoNuove).filter(([, x]) => x)) };
}

// ---------------------------------------------------------------------------------------------
const CLASSI = ['sempre_passante', 'passa_poi_fallisce', 'fallito_dall_inizio', 'non_valutabile'];

// Conteggi delle ripetizioni eseguite, separati per transizioni e fallimenti presenti dalla prima osservazione.
function riepilogoRipetizioni(finestre) {
  const eseguita = (f) => f.ripetizione && f.ripetizione !== 'non_verificato';
  const gruppo = (classe) => {
    const tutte = finestre.filter((f) => f.classe === classe);
    const fatte = tutte.filter(eseguita);
    const perVerdetto = {};
    for (const f of fatte) perVerdetto[f.ripetizione] = (perVerdetto[f.ripetizione] || 0) + 1;
    return { finestre: tutte.length, ripetute: fatte.length, perVerdetto };
  };
  return { transizioni: gruppo('passa_poi_fallisce'), falliti_dall_inizio: gruppo('fallito_dall_inizio') };
}

// Stessa regola di riepilogo.cjs: baseline avviata e test o configurazione che puntano a siti remoti.
// Applicazione "assistita": ha richiesto qualcosa oltre l'installazione e l'esecuzione standard: una ricetta con comandi, configurazione o variabili
// (un budget piu largo non conta), l'installazione con lockfile aggiornato o senza script, oppure piu di 100 esecuzioni (limite predefinito).
// Serve alla sezione "solo applicazioni senza ricetta": il criterio era "applicazioni semplici, che partono con poche modifiche".
function appAssistita(e) {
  const r = e && e.ricetta;
  const ricettaSostanziale = Boolean(r && (r.config || (Array.isArray(r.prima) && r.prima.length) || r.installazione || (r.env && Object.keys(r.env).length)));
  const esecuzioni = e && e.dimensioneSuite ? e.dimensioneSuite.esecuzioni : null;
  return ricettaSostanziale || Boolean(e && e.installazioneLockfileAggiornato) || Boolean(e && e.installazioneSenzaScript) || (Number.isFinite(esecuzioni) && esecuzioni > 100);
}
const baselineSuSitoRemoto = (e) => Array.isArray(e.fasiRaggiunte) && e.fasiRaggiunte.includes('baseline_valida') && (e.motivi || []).some((m) => m.codice === 'url_remoto_nei_test' || m.codice === 'url_remoto_nel_config');

const GRUPPI_SINTOMO = ['stabili', 'instabili', 'senza_ripetizione', 'transizioni'];
// Distribuzione dei sintomi dei fallimenti: falliti dall'inizio riprodotti (stabili), non riprodotti (instabili), non ripetuti, e transizioni.
const gruppoSintomo = (f) => {
  if (f.classe === 'passa_poi_fallisce') return 'transizioni';
  if (f.classe !== 'fallito_dall_inizio') return null;
  if (f.ripetizione === 'fallimento_riprodotto') return 'stabili';
  if (f.ripetizione && f.ripetizione !== 'non_verificato') return 'instabili';
  return 'senza_ripetizione';
};
const NON_CLASSIFICATI = ['altro', 'sconosciuto', 'senza_messaggio'];
function caratterizza(finestre) {
  const gruppoDi = gruppoSintomo;
  const vuoto = () => Object.fromEntries(GRUPPI_SINTOMO.map((g) => [g, 0]));
  const perDettaglio = new Map();
  const perCategoria = new Map();
  const totali = vuoto();
  for (const f of finestre) {
    const g = gruppoDi(f);
    if (!g) continue;
    totali[g]++;
    const cat = f.sintomo ? f.sintomo.categoria : 'senza_messaggio';
    const det = f.sintomo ? `${f.sintomo.categoria}/${f.sintomo.dettaglio}` : 'senza_messaggio/-';
    if (!perDettaglio.has(det)) perDettaglio.set(det, vuoto());
    if (!perCategoria.has(cat)) perCategoria.set(cat, vuoto());
    perDettaglio.get(det)[g]++;
    perCategoria.get(cat)[g]++;
  }
  const somma = (o) => GRUPPI_SINTOMO.reduce((n, g) => n + o[g], 0);
  const ordina = (m) => [...m].map(([sintomo, v]) => ({ sintomo, ...v, totale: somma(v) })).sort((a, b) => b.totale - a.totale || a.sintomo.localeCompare(b.sintomo));
  return { totali, totale: somma(totali), perCategoria: ordina(perCategoria), perDettaglio: ordina(perDettaglio) };
}

// Le stesse classi su un sottoinsieme di finestre, se il sottoinsieme esclude qualcosa (altrimenti la sezione non serve).
function sottoinsieme(finestre, tieni) {
  if (finestre.every(tieni)) return null;
  const sel = finestre.filter(tieni);
  const perClasse = Object.fromEntries(CLASSI.map((c) => [c, 0]));
  const test = Object.fromEntries(CLASSI.map((c) => [c, new Set()]));
  for (const f of sel) { perClasse[f.classe]++; test[f.classe].add(`${f.progetto}|${f.test}`); }
  return { applicazioni: new Set(sel.map((f) => f.progetto)).size, finestre: sel.length, perClasse, testPerClasse: Object.fromEntries(CLASSI.map((c) => [c, test[c].size])) };
}
// Solo applicazioni su codice locale (senza test su siti remoti), se nel campione ce ne sono di remote.
function soloCodiceLocale(finestre) {
  if (!finestre.some((f) => f.remoto)) return null;
  return sottoinsieme(finestre, (f) => !f.remoto);
}
// Solo applicazioni senza ricetta ne altre deviazioni (vedi appAssistita), se nel campione ce ne sono di assistite.
function soloSenzaRicetta(finestre) {
  return sottoinsieme(finestre, (f) => !f.assistita);
}

function aggrega(finestre) {
  const perClasse = Object.fromEntries(CLASSI.map((c) => [c, 0]));
  const testPerClasse = Object.fromEntries(CLASSI.map((c) => [c, new Set()]));
  for (const f of finestre) {
    perClasse[f.classe]++;
    testPerClasse[f.classe].add(`${f.progetto}|${f.test}`);
  }
  const tt = {};
  for (const c of CLASSI) tt[c] = testPerClasse[c].size;
  const motivi = {};
  for (const f of finestre.filter((x) => x.classe === 'non_valutabile')) motivi[f.motivo] = (motivi[f.motivo] || 0) + 1;
  const trans = finestre.filter((f) => f.classe === 'passa_poi_fallisce');
  const iniziali = finestre.filter((f) => f.classe === 'fallito_dall_inizio');
  return {
    fallitoDallInizio: { restaFallito: iniziali.filter((f) => f.motivo === 'resta_fallito').length, poiCorretto: iniziali.filter((f) => f.motivo === 'poi_corretto').length },
    finestre: finestre.length,
    perClasse,
    testPerClasse: tt,
    motiviNonValutabile: motivi,
    transizioni: {
      finestre: trans.length,
      gradino: trans.filter((f) => f.andamento === 'gradino').length,
      alternante: trans.filter((f) => f.andamento === 'alternante').length,
      adiacenti: trans.filter((f) => f.primaTransizione?.adiacente).length,
      attraversoLacuna: trans.filter((f) => f.primaTransizione && !f.primaTransizione.adiacente).length,
      configCambiata: trans.filter((f) => f.configCambiata === true).length,
      ripetizioneNonVerificata: trans.filter((f) => f.ripetizione === 'non_verificato').length,
    },
    ripetizioni: riepilogoRipetizioni(finestre),
    caratterizzazione: caratterizza(finestre),
    soloLocale: soloCodiceLocale(finestre),
    soloSenzaRicetta: soloSenzaRicetta(finestre),
  };
}

const csv = (v) => {
  const t = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const riga = (...c) => c.map(csv).join(',');

function scriviRisultati(outDir, analisi, { scelta = null, fonti = null, esclusi = [], campagneEscluse = [] } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const tutte = analisi.flatMap((a) => a.finestre);
  // Le applicazioni senza alcun test passato restano nei file CSV e JSON ma non nei conteggi: si riportano a parte.
  const principali = tutte.filter((f) => !f.senzaPassati);
  const appSenza = analisi.filter((a) => a.sintesi.senzaPassati);
  const appPrincipali = analisi.filter((a) => !a.sintesi.senzaPassati);
  const agg = aggrega(principali);

  const colFin = ['progetto', 'test', 'file', 'titolo', 'browser', 'finestra', 'daVersione', 'aVersione', 'osservazioni', 'osservazioniUtili', 'versioniBloccateDentro', 'configCambiata', 'classe', 'motivo', 'primoEsito', 'ultimoEsito', 'andamento', 'numeroTransizioni', 'trDa', 'trA', 'trAdiacente', 'trBloccateTra', 'trSintomo', 'durataMediaMs', 'ripetizione', 'ripetizioneEsitiFallimento', 'ripetizioneEsitiPrecedente', 'sintomo', 'remoto', 'senzaPassati', 'daData', 'aData', 'giorni', 'passiSoloDipendenze'];
  fs.writeFileSync(
    path.join(outDir, 'finestre.csv'),
    [riga(...colFin), ...tutte.map((f) => riga(f.progetto, f.test, f.file, f.titolo, f.browser, f.finestra, sha8(f.daVersione), sha8(f.aVersione), f.osservazioni, f.osservazioniUtili, f.versioniBloccateDentro, f.configCambiata, f.classe, f.motivo, f.primoEsito, f.ultimoEsito, f.andamento, f.numeroTransizioni, sha8(f.primaTransizione?.daVersione), sha8(f.primaTransizione?.aVersione), f.primaTransizione?.adiacente, f.primaTransizione?.versioniBloccateTra, f.primaTransizione?.sintomo ? `${f.primaTransizione.sintomo.categoria}/${f.primaTransizione.sintomo.dettaglio}` : '', f.durataMediaMs, f.ripetizione, f.ripetizioneEsitiFallimento, f.ripetizioneEsitiPrecedente, f.sintomo ? `${f.sintomo.categoria}/${f.sintomo.dettaglio}` : '', f.remoto ? 'si' : 'no', f.senzaPassati ? 'si' : 'no', f.daData, f.aData, f.giorni, f.passiSoloDipendenze))].join('\n') + '\n',
  );
  fs.writeFileSync(
    path.join(outDir, 'osservazioni.csv'),
    [riga('progetto', 'commit', 'ordine', 'test', 'browser', 'esito', 'durataMs', 'sintomo', 'blobFile', 'finestra'), ...analisi.flatMap((a) => a.osservazioni).map((o) => riga(o.progetto, o.sha, o.ordine, o.test, o.browser, o.stato, o.durataMs, o.sintomo, o.blobFile, o.finestra))].join('\n') + '\n',
  );
  fs.writeFileSync(
    path.join(outDir, 'commit.csv'),
    [riga('progetto', 'commit', 'ordine', 'data', 'tipo', 'file'), ...analisi.flatMap((a) => a.commit || []).sort((x, y) => (x.progetto === y.progetto ? y.ordine - x.ordine : x.progetto.localeCompare(y.progetto))).map((c) => riga(c.progetto, sha8(c.sha), c.ordine, c.data, c.tipo, c.file))].join('\n') + '\n',
  );
  // Un fallimento per riga con il messaggio (primi 200 caratteri) e due colonne vuote da compilare a mano: serve a controllare la classificazione dei sintomi,
  // che e per espressioni regolari e non e validata. Solo falliti dall'inizio e transizioni, delle applicazioni nei conteggi.
  const fallimenti = principali.filter((f) => f.classe === 'fallito_dall_inizio' || f.classe === 'passa_poi_fallisce')
    .sort((x, y) => x.progetto.localeCompare(y.progetto) || String(x.file).localeCompare(String(y.file)) || String(x.titolo).localeCompare(String(y.titolo)) || x.finestra - y.finestra);
  fs.writeFileSync(
    path.join(outDir, 'fallimenti.csv'),
    [riga('progetto', 'test', 'file', 'titolo', 'finestra', 'classe', 'gruppo', 'sintomoAutomatico', 'ripetizione', 'messaggio', 'giudizioManuale', 'nota'),
      ...fallimenti.map((f) => riga(f.progetto, f.test, f.file, f.titolo, f.finestra, f.classe, gruppoSintomo(f), f.sintomo ? `${f.sintomo.categoria}/${f.sintomo.dettaglio}` : '', f.ripetizione, f.messaggio, '', ''))].join('\n') + '\n',
  );
  fs.writeFileSync(path.join(outDir, 'finestre.json'), JSON.stringify({ aggregato: agg, applicazioni: analisi.map((a) => ({ ...a.sintesi, ...aggrega(a.finestre) })), senzaPassati: appSenza.map((a) => a.sintesi.progetto), finestre: tutte }, null, 2));

  const md = [];
  md.push('# Finestre di test invariati', '');
  md.push('Una **finestra** e una serie di versioni consecutive in cui il file di un test e identico. Qui contano solo i test osservati in almeno una versione completa.', '');
  md.push('## Imbuto: cosa e stato fatto e cosa no', '');
  const conBaseline = analisi.filter((a) => a.sintesi.baselineValida);
  const conStorico = appPrincipali.filter((a) => a.sintesi.versioniComplete >= 2);
  const nota = appSenza.length ? ' (escluse quelle riportate a parte)' : '';
  md.push('| Passo | Numero |', '| --- | ---: |');
  md.push(`| Candidati ispezionati (screening) | ${scelta ? scelta.length : 'n.d. (passare --scelta)'} |`);
  md.push(`| Applicazioni tentate (c'e un esito) | ${analisi.length} |`);
  md.push(`| Con baseline avviata (la suite e partita e ha prodotto risultati, anche tutti falliti) | ${conBaseline.length} |`);
  if (appSenza.length) md.push(`| di cui senza alcun test passato in nessuna versione (riportate a parte, fuori dai conteggi) | ${appSenza.length} |`);
  md.push(`| Utilizzabili: almeno un test passato e una versione storica completa${nota} | ${conStorico.length} |`);
  md.push(`| Versioni complete analizzate (baseline inclusa)${nota} | ${appPrincipali.reduce((n, a) => n + a.sintesi.versioniComplete, 0)} |`);
  md.push(`| Test distinti osservati${nota} | ${appPrincipali.reduce((n, a) => n + a.sintesi.testDistinti, 0)} |`);
  const rp = agg.ripetizioni;
  const elencoV = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ') : '-');
  md.push(`| Finestre con almeno un passaggio passa→fallisce (fallimenti osservati) | ${agg.perClasse.passa_poi_fallisce} |`);
  md.push(`| Finestre gia fallite alla prima osservazione | ${agg.perClasse.fallito_dall_inizio} |`);
  if (rp.transizioni.ripetute + rp.falliti_dall_inizio.ripetute === 0) {
    md.push('| Ripetizione eseguita | nessuna: lanciare `ripeti` sulla campagna |');
    md.push('| Fallimenti riprodotti | non verificato |', '');
  } else {
    md.push(`| Transizioni con ripetizione eseguita | ${rp.transizioni.ripetute} su ${rp.transizioni.finestre} (${elencoV(rp.transizioni.perVerdetto)}) |`);
    md.push(`| Falliti dall'inizio con ripetizione eseguita | ${rp.falliti_dall_inizio.ripetute} su ${rp.falliti_dall_inizio.finestre} (${elencoV(rp.falliti_dall_inizio.perVerdetto)}) |`);
    md.push(`| Fallimenti riprodotti nei tentativi fatti | transizioni riprodotte ${rp.transizioni.perVerdetto.transizione_riprodotta || 0}; falliti dall'inizio riprodotti ${rp.falliti_dall_inizio.perVerdetto.fallimento_riprodotto || 0} |`);
    md.push(`| Instabili (passano e falliscono a parita di versione) | ${(rp.transizioni.perVerdetto.instabile || 0) + (rp.falliti_dall_inizio.perVerdetto.instabile || 0)} |`, '');
  }
  md.push('## Esito delle finestre', '');
  md.push('| Classe | Finestre | Test distinti |', '| --- | ---: | ---: |');
  for (const c of CLASSI) md.push(`| ${c} | ${agg.perClasse[c]} | ${agg.testPerClasse[c]} |`);
  md.push('', `Dei ${agg.perClasse.fallito_dall_inizio} falliti dall'inizio: ${agg.fallitoDallInizio.restaFallito} restano falliti fino all'ultima osservazione, ${agg.fallitoDallInizio.poiCorretto} passano nelle versioni piu recenti (corretti: la finestra e quella del file di test invariato).`);
  md.push('', `Un test con file modificato nel tempo ha piu finestre: "Test distinti" conta i test con almeno una finestra in quella classe, quindi le colonne non si sommano.`, '');
  if (Object.keys(agg.motiviNonValutabile).length) {
    md.push('Finestre non valutabili per motivo: ' + Object.entries(agg.motiviNonValutabile).map(([k, v]) => `${k} ${v}`).join(', ') + '.', '');
  }
  if (agg.soloLocale) {
    const sl = agg.soloLocale;
    md.push(`### Solo applicazioni su codice locale (${sl.applicazioni} applicazioni, ${sl.finestre} finestre)`, '', 'Senza le applicazioni i cui test girano su pagine o siti remoti (esito dipendente dalla rete).', '', '| Classe | Finestre | Test distinti |', '| --- | ---: | ---: |');
    for (const c of CLASSI) md.push(`| ${c} | ${sl.perClasse[c]} | ${sl.testPerClasse[c]} |`);
    md.push('');
  }
  if (agg.soloSenzaRicetta && agg.soloSenzaRicetta.applicazioni === 0) {
    md.push('### Solo applicazioni senza ricetta', '', 'Nessuna: in questo campione ogni applicazione ha richiesto una ricetta, il lockfile aggiornato, l\'installazione senza script o piu di 100 esecuzioni.', '');
  } else if (agg.soloSenzaRicetta) {
    const sr = agg.soloSenzaRicetta;
    md.push(`### Solo applicazioni senza ricetta (${sr.applicazioni} applicazioni, ${sr.finestre} finestre)`, '', 'Senza le applicazioni che hanno richiesto una ricetta (comandi, configurazione o variabili), il lockfile aggiornato, l\'installazione senza script o piu di 100 esecuzioni: le applicazioni "semplici" (partono con poche modifiche).', '', '| Classe | Finestre | Test distinti |', '| --- | ---: | ---: |');
    for (const c of CLASSI) md.push(`| ${c} | ${sr.perClasse[c]} | ${sr.testPerClasse[c]} |`);
    md.push('');
  }
  if (appSenza.length) {
    md.push(`### Applicazioni senza alcun test passato (${appSenza.length}): fuori dai conteggi`, '',
      'In nessuna versione osservata di queste applicazioni passa un test: non producono finestre "sempre passante" ne transizioni, e i loro fallimenti non si possono attribuire ai test (possono dipendere dall\'ambiente di esecuzione, per esempio WebGL, audio o dati mancanti). Restano in finestre.csv e finestre.json (colonna senzaPassati) e in questa tabella; non entrano nei conteggi, nei sintomi e nelle transizioni.', '',
      '| Applicazione | Versioni complete | Test distinti | Finestre fallito dall\'inizio | Finestre non valutabili | Sintomi (finestre) |', '| --- | ---: | ---: | ---: | ---: | --- |');
    for (const a of appSenza) {
      const g = aggrega(a.finestre);
      const sint = g.caratterizzazione.perCategoria.map((r) => `${r.sintomo} ${r.totale}`).join(', ') || '-';
      md.push(`| ${a.sintesi.progetto} | ${a.sintesi.versioniComplete} | ${a.sintesi.testDistinti} | ${g.perClasse.fallito_dall_inizio} | ${g.perClasse.non_valutabile} | ${sint} |`);
    }
    md.push('');
  }
  const car = agg.caratterizzazione;
  if (car.totale > 0) {
    const pc = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-');
    md.push('## Caratterizzazione dei fallimenti', '',
      'Come fallisce il test, letto dal messaggio di errore del primo fallimento della finestra: **non e la causa**. Un fallimento "locatore" puo indicare fragilita del test o un cambiamento reale dell\'interfaccia; un\'asserzione puo essere un difetto o un test che non verifica piu quello che serve. La classificazione e per espressioni regolari sul messaggio e non e stata validata a mano.', '',
      'Gruppi: **stabili** = falliti dall\'inizio e riprodotti alla ripetizione; **instabili** = falliti dall\'inizio ma non riprodotti; **senza ripetizione** = non ripetuti; **transizioni** = finestre passa→fallisce.', '',
      '| Categoria | Stabili | Instabili | Senza ripetizione | Transizioni | Totale |', '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...car.perCategoria.map((r) => `| ${r.sintomo} | ${r.stabili} | ${r.instabili} | ${r.senza_ripetizione} | ${r.transizioni} | ${r.totale} |`),
      `| **Totale** | ${car.totali.stabili} | ${car.totali.instabili} | ${car.totali.senza_ripetizione} | ${car.totali.transizioni} | ${car.totale} |`, '');
    if (car.totali.stabili) md.push(`Sui ${car.totali.stabili} falliti stabili: ${car.perCategoria.filter((r) => r.stabili).sort((a, b) => b.stabili - a.stabili || a.sintomo.localeCompare(b.sintomo)).map((r) => `${r.sintomo} ${pc(r.stabili, car.totali.stabili)}`).join(', ')}.`, '');
    const nonClass = car.perCategoria.filter((r) => ['altro', 'sconosciuto', 'senza_messaggio'].includes(r.sintomo)).reduce((n, r) => n + r.totale, 0);
    md.push(`Non classificati (altro, sconosciuto, senza messaggio): ${nonClass} su ${car.totale} (${pc(nonClass, car.totale)}).`, '',
      '| Sintomo (dettaglio) | Stabili | Instabili | Senza ripetizione | Transizioni | Totale |', '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...car.perDettaglio.map((r) => `| ${r.sintomo} | ${r.stabili} | ${r.instabili} | ${r.senza_ripetizione} | ${r.transizioni} | ${r.totale} |`), '');
    md.push(`Per controllare a mano la classificazione: \`fallimenti.csv\` elenca i ${fallimenti.length} fallimenti (falliti dall'inizio e transizioni) con il sintomo automatico, il gruppo e l'inizio del messaggio, e due colonne vuote (\`giudizioManuale\`, \`nota\`) da compilare.`, '');
    // Elenco dei non classificati: serve a controllare la classificazione (e a migliorarla) leggendo l'inizio del messaggio.
    const nc = principali.filter((f) => gruppoSintomo(f) && (!f.sintomo || NON_CLASSIFICATI.includes(f.sintomo.categoria)));
    if (nc.length) {
      md.push('### Fallimenti non classificati', '', 'Inizio del messaggio di errore (200 caratteri) dei fallimenti che la classificazione non riconosce.', '', '| Applicazione | Test | Gruppo | Inizio del messaggio |', '| --- | --- | --- | --- |',
        ...nc.slice(0, 40).map((f) => `| ${f.progetto} | ${String(f.titolo).replace(/\|/g, '/').slice(0, 70)} | ${gruppoSintomo(f)} | ${(f.messaggio || '(nessun messaggio)').replace(/\|/g, '/')} |`));
      if (nc.length > 40) md.push('', `(altri ${nc.length - 40} nel file finestre.json)`);
      md.push('');
    }
  }
  const t = agg.transizioni;
  md.push('## Transizioni passa→fallisce osservate', '');
  md.push(`Finestre: ${t.finestre}. Andamento a gradino: ${t.gradino}; alternante: ${t.alternante}. Tra versioni adiacenti nel percorso: ${t.adiacenti}; attraverso versioni bloccate (il punto di rottura non e localizzato): ${t.attraversoLacuna}. Con configurazione cambiata nella finestra: ${t.configCambiata}. Ripetizione non verificata: ${t.ripetizioneNonVerificata}.`, '');
  const elenco = principali.filter((f) => f.classe === 'passa_poi_fallisce');
  if (elenco.length) {
    md.push('| Applicazione | Test | Sintomo | Andamento | Adiacenti | Config cambiata | Ripetizione |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const f of elenco) md.push(`| ${f.progetto} | ${f.file} › ${f.titolo} | ${f.primaTransizione?.sintomo ? `${f.primaTransizione.sintomo.categoria}/${f.primaTransizione.sintomo.dettaglio}` : '-'} | ${f.andamento} | ${f.primaTransizione?.adiacente ? 'si' : 'no'} | ${f.configCambiata === null ? 'n.d.' : f.configCambiata ? 'si' : 'no'} | ${f.ripetizione === 'non_verificato' ? 'non verificata' : `${f.ripetizione} (fallisce: ${f.ripetizioneEsitiFallimento || '-'}; passava: ${f.ripetizioneEsitiPrecedente || '-'})`} |`);
    md.push('');
  }
  md.push('## Per applicazione', '');
  md.push('| Applicazione | Baseline | Versioni complete/considerate | Arresto | Test distinti | Finestre sempre passanti | Finestre passa→fallisce | Finestre fallito dall\'inizio | Finestre non valutabili |', '| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const a of analisi) {
    const g = aggrega(a.finestre);
    const s = a.sintesi;
    md.push(`| ${s.progetto} | ${s.baselineValida ? (s.senzaPassati ? 'avviata, nessun test passato' : 'avviata') : 'no'} | ${s.versioniComplete}/${s.versioniConsiderate + 1} | ${s.arresto || s.arrestoStorico || '-'} | ${s.testDistinti} | ${g.perClasse.sempre_passante} | ${g.perClasse.passa_poi_fallisce} | ${g.perClasse.fallito_dall_inizio} | ${g.perClasse.non_valutabile} |`);
  }
  md.push('', 'Nella tabella per applicazione "Test distinti" conta i test; le altre colonne contano finestre: un test il cui file cambia nella storia ha piu finestre, quindi la somma delle finestre puo superare il numero di test.');
  {
    // Peso di ogni applicazione: le quote sul totale dipendono molto dalle poche applicazioni con piu finestre.
    const pcent = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-');
    const pesi = appPrincipali.map((a) => ({ progetto: a.sintesi.progetto, n: a.finestre.length, finestre: a.finestre, ...aggrega(a.finestre).perClasse }))
      .filter((x) => x.n > 0).sort((p, q) => q.n - p.n || p.progetto.localeCompare(q.progetto));
    if (pesi.length) {
      const tot = principali.length;
      md.push('', '## Peso di ogni applicazione', '', 'Le quote sul totale dipendono dalle applicazioni con piu finestre: qui il peso di ciascuna e le sue quote di finestre sempre passanti e non valutabili.', '',
        '| Applicazione | Finestre | Quota delle finestre | Sempre passanti | Non valutabili |', '| --- | ---: | ---: | ---: | ---: |');
      for (const x of pesi) md.push(`| ${x.progetto} | ${x.n} | ${pcent(x.n, tot)} | ${x.sempre_passante} (${pcent(x.sempre_passante, x.n)}) | ${x.non_valutabile} (${pcent(x.non_valutabile, x.n)}) |`);
      md.push('', `Con tutte le ${pesi.length} applicazioni: ${tot} finestre, sempre passanti ${agg.perClasse.sempre_passante} (${pcent(agg.perClasse.sempre_passante, tot)}), non valutabili ${agg.perClasse.non_valutabile} (${pcent(agg.perClasse.non_valutabile, tot)}).`);
      if (pesi.length >= 4) {
        const resto = pesi.slice(2).flatMap((x) => x.finestre);
        const g2 = aggrega(resto);
        md.push('', `Le due applicazioni con piu finestre (${pesi[0].progetto}, ${pesi[1].progetto}) pesano ${pcent(pesi[0].n + pesi[1].n, tot)} delle finestre. **Senza di esse**: ${resto.length} finestre, sempre passanti ${g2.perClasse.sempre_passante} (${pcent(g2.perClasse.sempre_passante, resto.length)}), passa→fallisce ${g2.perClasse.passa_poi_fallisce}, gia falliti ${g2.perClasse.fallito_dall_inizio}, non valutabili ${g2.perClasse.non_valutabile} (${pcent(g2.perClasse.non_valutabile, resto.length)}).`);
      }
      const quote = pesi.map((x) => ({ progetto: x.progetto, q: x.sempre_passante / x.n })).sort((p, q) => p.q - q.q);
      const med = quote.length % 2 ? quote[quote.length >> 1].q : (quote[(quote.length >> 1) - 1].q + quote[quote.length >> 1].q) / 2;
      const media = quote.reduce((s, x) => s + x.q, 0) / quote.length;
      md.push('', `Se ogni applicazione conta una volta: ${quote.filter((x) => x.q === 1).length} su ${quote.length} hanno tutte le finestre sempre passanti; quota mediana ${Math.round(100 * med)}%, media ${Math.round(100 * media)}%, minima ${Math.round(100 * quote[0].q)}% (${quote[0].progetto}). Con pochi test la quota per applicazione dice poco: serve a vedere dove sono i casi diversi.`);
    }
  }
  {
    // Tempo coperto e tipo dei commit (1.0.2): "N versioni" non dice quanto tempo coprono, e un commit che tocca la cartella puo essere solo un aggiornamento delle dipendenze.
    const conDate = analisi.filter((x) => x.sintesi.storia && x.sintesi.storia.conData > 0);
    md.push('', '## Tempo coperto e tipo dei commit', '');
    if (!conDate.length) {
      md.push('Date dei commit non disponibili: la campagna e stata eseguita con una versione che non le salvava (fino alla 1.0.1) e i cloni di lavoro non sono stati trovati. Rieseguendo `finestre` con i cloni disponibili (`--lavoro`; da PowerShell lo fa gia lo script) si calcolano e si salvano in `commit-info.json` accanto ai risultati.');
    } else {
      const g10 = (d) => (d ? String(d).slice(0, 10) : '-');
      const nn = (x) => (x === null || x === undefined ? '-' : x);
      md.push('"20 versioni" non dice quanto tempo coprono: qui il tempo di calendario tra la versione piu vecchia e la piu recente di ogni applicazione, e quante versioni sono commit che modificano solo manifest o lockfile.', '',
        '| Applicazione | Versioni con data/totali | Dal | Al | Giorni coperti | Mediana giorni tra versioni | Massimo | Solo dipendenze | Solo manifest | Codice e dipendenze | Tipo non determinabile |', '| --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
      for (const x of conDate) {
        const st = x.sintesi.storia;
        md.push(`| ${x.sintesi.progetto} | ${st.conData}/${st.versioni} | ${g10(st.primaData)} | ${g10(st.ultimaData)} | ${nn(st.giorniCoperti)} | ${nn(st.medianaGiorniTraVersioni)} | ${nn(st.massimoGiorniTraVersioni)} | ${st.tipi.solo_dipendenze || 0} | ${st.tipi.solo_manifest || 0} | ${st.tipi.codice_e_dipendenze || 0} | ${st.tipi.sconosciuto || 0} |`);
      }
      const durate = principali.filter((f) => f.classe === 'sempre_passante' && f.giorni !== null).map((f) => f.giorni).sort((p, q) => p - q);
      if (durate.length) {
        const m = durate.length >> 1;
        const med = durate.length % 2 ? durate[m] : Math.round(((durate[m - 1] + durate[m]) / 2) * 10) / 10;
        const conSoloDip = principali.filter((f) => f.classe === 'sempre_passante' && f.passiSoloDipendenze > 0).length;
        md.push('', `Finestre sempre passanti con data: ${durate.length}; durata mediana ${med} giorni, massima ${durate[durate.length - 1]}; ${conSoloDip} contengono almeno un passo tra versioni consecutive che modifica solo dipendenze.`);
      }
      md.push('', 'Data = data del commit (committer date di Git): per un commit portato da un altro ramo o riscritto non e la data in cui e stato scritto. Tipo = file modificati nella cartella dell\'applicazione rispetto al primo genitore (esclusi i .md). "Solo dipendenze": solo package.json e lockfile (package-lock.json, yarn.lock, pnpm-lock.yaml, ...) e le dipendenze sono cambiate davvero (un lockfile modificato, oppure un campo di dipendenze di package.json diverso). "Solo manifest": solo package.json, senza cambi nei campi delle dipendenze (tipico di un commit di rilascio che cambia il numero di versione). "Codice e dipendenze": dipendenze cambiate insieme ad altri file. Se il lockfile sta in una cartella superiore, un aggiornamento di dipendenze non si vede e il commit risulta "codice". "Tipo non determinabile" = commit senza genitore nel clone (il piu vecchio di un clone superficiale). Dettaglio per commit in `commit.csv`.');
    }
  }
  if (fonti && fonti.length) {
    md.push('', '## Da quale campagna proviene ogni applicazione', '');
    md.push('Se un\'applicazione compare in piu campagne si usa quella con piu versioni complete (a parita, la piu recente): le altre non entrano nei conteggi. Un\'applicazione con un ciclo (una campagna per versione) usa tutte le campagne del ciclo; le campagne iniziate prima del ciclo sono ignorate (se ne riporta il numero).', '');
    if (campagneEscluse.length) md.push(`Campagne escluse dal campione (protocollo diverso da un worker): ${campagneEscluse.map((x) => `${x.campagna} (${x.workers} worker)`).join(', ')}.`, '');
    if (esclusi.length) md.push(`Casi noti esclusi dal campione (controllo positivo, da analizzare a parte): ${esclusi.map((x) => `${x.caso} (${x.campagna})`).join(', ')}.`, '');
    md.push('| Applicazione | Campagna usata | Versioni complete | Altre campagne (versioni complete) |', '| --- | --- | ---: | --- |');
    for (const f of fonti) {
      const altre = f.altre.length ? f.altre.map((x) => `${x.campagna} (${x.versioni})`).join(', ') : '-';
      const ign = f.campagneIgnorate ? `${f.altre.length ? '; ' : ''}${f.campagneIgnorate} campagne precedenti al ciclo ignorate` : '';
      md.push(`| ${f.progetto} | ${f.campagna} | ${f.versioniComplete} | ${f.altre.length || !ign ? altre : ''}${ign} |`);
    }
  }
  md.push('', '## Come leggere e limiti', '');
  md.push('- Una finestra e valutabile solo con almeno due osservazioni utili (passato o fallito) e con il file verificato (identificativo Git noto). Le versioni bloccate non vengono interpolate: restano lacune dichiarate (`versioniBloccateDentro`).');
  md.push('- "Prima osservazione" significa la versione **piu vecchia** della finestra. Lo strumento esegue invece per prima la baseline, che e la versione piu recente.');
  md.push('- Il file del test invariato e il criterio osservabile. Configurazione Playwright, fixture, helper e dipendenze possono cambiare lo stesso: della sola configurazione si controlla il cambio (`configCambiata`).');
  md.push('- Un passaggio passa→fallisce e una transizione osservata, non una regressione: serve la ripetizione (fino a 5 esecuzioni, stessa versione, stesso assetto) e comunque non dimostra un difetto dell\'applicazione.');
  md.push('- Un solo worker, zero retry, Chromium: e il protocollo uniforme; la durata per test e quella di quell\'esecuzione.');
  fs.writeFileSync(path.join(outDir, 'riepilogo-finestre.md'), md.join('\n') + '\n');
  scriviHtml(path.join(outDir, 'riepilogo-finestre.md'));
  return agg;
}

module.exports = { workersDiCampagna, massimoTestDiCampagna, baselineSuSitoRemoto, caratterizza, soloCodiceLocale, soloSenzaRicetta, appAssistita, ultimaCampagna, campagneRecenti, raccogliApplicazioni, leggiCicli, unisciCiclo, inizioCampagna, leggiRipetizioni, applicaRipetizioni, leggiApp, blobDaClone, classificaFinestra, classificaRipetizioni, analizzaApp, aggrega, scriviRisultati, CLASSI };
