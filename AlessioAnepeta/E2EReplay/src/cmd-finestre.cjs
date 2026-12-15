'use strict';
// Analisi delle finestre di test invariati su una campagna gia eseguita (nessuna esecuzione di test, nessuna rete).
//
//   node e2ereplay.cjs finestre <cartella-campagna> [<altra-campagna> ...] [--lavoro <cartella lavoro>] [--scelta <scelta.json>] [--out <cartella>]
//   node e2ereplay.cjs finestre --tutte <cartella-risultati> [<altra-campagna> ...]   unisce le campagne replay-* (e facile-*, quelle della versione precedente dello strumento), piu quelle indicate (una riga per applicazione)
//
// <cartella-campagna> e quella che contiene la sottocartella "app" (scritta da "esegui").
// --lavoro serve per i risultati vecchi, che non salvano l'identificativo Git dei file di test (e per data e tipo dei commit):
//          se i cloni di lavoro (lavoro/<owner__repo>/repo) esistono ancora, l'identificativo si legge da li.
// --scelta e il file scelta.json di "scegli": serve solo a scrivere il numero di candidati ispezionati nell'imbuto.
const fs = require('node:fs');
const path = require('node:path');
const { blobDaClone, analizzaApp, scriviRisultati, leggiRipetizioni, campagneRecenti, raccogliApplicazioni, ultimaCampagna } = require('./finestre.cjs');
const { slug } = require('./ispezione.cjs');
const { cartellaLavoro } = require('./percorsi.cjs');
const { infoCommit, scriviCommitInfo } = require('./storia.cjs');

function argomenti(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    else a._.push(argv[i]);
  }
  return a;
}

function eseguiFinestre(argv) {
  const args = argomenti(argv);
  // Una o piu campagne (applicazioni unite, una riga per applicazione) oppure --tutte <cartella dei risultati>
  //   node e2ereplay.cjs finestre <campagna> [<campagna2> ...]
  //   node e2ereplay.cjs finestre --tutte <cartella-risultati>      tutte le campagne replay-* e facile-*
  const radice = args.radice ? path.resolve(args.radice) : typeof args.tutte === 'string' ? path.resolve(args.tutte) : null;
  // "ultima" (anche come percorso inesistente, /risultati/ultima) = la campagna piu recente nella cartella dei risultati (--radice o --tutte)
  let campagne = args._.map((c) => (c === 'ultima' || (path.basename(c) === 'ultima' && !fs.existsSync(c)) ? (radice ? ultimaCampagna(radice) : null) : path.resolve(c))).filter(Boolean);
  if (typeof args.tutte === 'string') campagne = [...new Set([...campagneRecenti(path.resolve(args.tutte)), ...campagne])].sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  campagne = campagne.filter((c) => fs.existsSync(path.join(c, 'app')));
  if (!campagne.length) {
    // Nessuna campagna nella cartella dei risultati (per esempio le campagne della versione precedente stanno in un'altra cartella): lo si dice prima dell'uso.
    if (radice) console.error(`Nessuna campagna (cartelle replay-* o facile-* con la sottocartella "app") in ${radice}. Le campagne di un'altra installazione vanno copiate in questa cartella, oppure si indica la loro cartella dei risultati (-Risultati da PowerShell, --radice o --tutte da Node).`);
    console.error('Uso: node e2ereplay.cjs finestre <cartella-campagna> [<altra-campagna> ...] [--tutte <cartella-risultati>] [--radice <cartella-risultati>] [--lavoro <cartella>] [--scelta <scelta.json>] [--out <cartella>]\n"ultima" indica la campagna piu recente nella cartella dei risultati (richiede --radice).\nOgni cartella deve contenere la sottocartella "app".');
    return 2;
  }
  // --lavoro <.../lavoro>: se esiste solo la vecchia cartella lavoro-facile (volume della versione precedente) si usa quella
  const lavoro = args.lavoro ? (path.basename(args.lavoro) === 'lavoro' ? cartellaLavoro(path.dirname(args.lavoro)) : args.lavoro) : null;
  const piu = campagne.length > 1;
  const stamp = (() => { const t = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`; })();
  const out = args.out || (piu ? path.join(path.dirname(campagne[0]), `finestre-aggregate-${stamp}`) : path.join(campagne[0], 'finestre'));
  const scelta = args.scelta ? JSON.parse(fs.readFileSync(args.scelta, 'utf8')) : null;

  const { risultati, fonti, esclusi, campagneEscluse, cicliUniti } = raccogliApplicazioni(campagne, { escludiCasi: piu });
  const analisi = [];
  let senzaImpronte = 0;
  let dateSalvate = 0;
  for (const r of risultati) {
    const repo = lavoro ? path.join(lavoro, slug(r.app.esito.progetto), 'repo') : null;
    if (r.app.versioni.some((v) => !v.blobTest)) senzaImpronte++;
    // Data e tipo dei commit: dal file commit-info.json della campagna; se manca (campagna fino alla 1.0.1) si leggono dal clone e si salvano per la volta dopo.
    const rel = (r.app.esito.piano && r.app.esito.piano.dirInstallazione) || '.';
    const a = analizzaApp(r.app, { risolviBlob: repo ? (sha, file) => blobDaClone(repo, sha, file) : null, risolviCommit: repo ? (sha) => infoCommit(repo, sha, rel) : null, ripetizioni: leggiRipetizioni(path.join(r.dirCampagna, 'ripetizioni', r.nome)) });
    const nuove = a.commitInfoNuove || {};
    if (Object.keys(nuove).length) {
      if (scriviCommitInfo(r.app.dirApp, { ...(r.app.commitInfo || {}), ...nuove })) dateSalvate += Object.keys(nuove).length;
    }
    analisi.push(a);
  }
  if (!analisi.length) {
    console.error('Nessun esito.json trovato nelle campagne indicate.');
    return 2;
  }
  const agg = scriviRisultati(out, analisi, { scelta, fonti: piu ? fonti : null, esclusi, campagneEscluse });
  if (campagneEscluse.length) console.log(`Campagne escluse (protocollo diverso da un worker): ${campagneEscluse.map((x) => `${x.campagna} (${x.workers} worker)`).join(', ')}.`);
  if (esclusi.length) console.log(`Casi noti esclusi dal campione: ${esclusi.map((x) => `${x.caso} (${x.campagna})`).join(', ')}.`);
  if (piu) console.log(`Campagne unite: ${campagne.length} (${campagne.map((c) => path.basename(c)).join(', ')}).`);
  for (const c of cicliUniti || []) console.log(`Ciclo unito: ${c.progetto}, ${c.versioniEseguite} versioni eseguite su ${c.versioniDichiarate} dichiarate, da ${c.campagne.length} campagne.${c.campagneIgnorate ? ` Ignorate ${c.campagneIgnorate} campagne precedenti all'inizio del ciclo.` : ''}`);
  console.log(`Applicazioni lette: ${analisi.length}. Finestre: ${agg.finestre}. ${Object.entries(agg.perClasse).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
  if (senzaImpronte) console.log(`Attenzione: ${senzaImpronte} applicazioni hanno versioni senza identificativo Git dei file di test (risultati prodotti da una versione precedente dello strumento). Senza --lavoro le loro finestre non sono verificate.`);
  if (dateSalvate) console.log(`Date e tipo dei commit letti dai cloni e salvati accanto ai risultati (commit-info.json): ${dateSalvate} commit.`);
  const senzaData = analisi.filter((x) => !(x.sintesi.storia && x.sintesi.storia.conData)).length;
  if (senzaData) console.log(`Date dei commit non disponibili per ${senzaData} applicazioni (campagna fino alla 1.0.1 e clone non trovato: serve --lavoro).`);
  console.log('Scritti in', out, ': riepilogo-finestre.html, riepilogo-finestre.md, finestre.csv, osservazioni.csv, commit.csv, fallimenti.csv, finestre.json');
  // Puntatore alla pagina HTML piu recente, relativo alla cartella dei risultati: E2EReplay.ps1 la apre alla fine (nessuna ricerca nell'intera cartella).
  try {
    const radiceRisultati = path.dirname(campagne[0]);
    const rel = path.relative(radiceRisultati, path.join(out, 'riepilogo-finestre.html')).split(path.sep).join('/');
    if (!rel.startsWith('..')) fs.writeFileSync(path.join(radiceRisultati, 'ultimo-riepilogo.txt'), `${rel}\n`);
  } catch {
    /* facoltativo */
  }
  return 0;
}

module.exports = { eseguiFinestre };
