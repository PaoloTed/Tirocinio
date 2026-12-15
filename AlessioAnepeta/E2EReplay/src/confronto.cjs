'use strict';
// Confronto tra due campagne sulle stesse applicazioni: per ogni versione eseguita da entrambe e per ogni test presente in entrambe,
// l'esito e lo stesso? Serve a rispondere a una domanda concreta: rieseguendo con un protocollo diverso (per esempio con --pulisci-versione,
// albero pulito e installazione da zero) i risultati cambiano? Se non cambiano, il protocollo senza pulizia non dipendeva dallo stato residuo.
const fs = require('node:fs');
const path = require('node:path');
const { leggiApp, campagneRecenti, workersDiCampagna } = require('./finestre.cjs');
const { sintomoAggiornato } = require('./playwright.cjs');

function caricaCampagna(dir) {
  const apps = new Map();
  const base = path.join(dir, 'app');
  for (const nome of fs.readdirSync(base).sort()) {
    const app = leggiApp(path.join(base, nome));
    if (app) apps.set(app.esito.progetto.toLowerCase(), app);
  }
  return apps;
}

// Direzione delle differenze e sintomo del lato che fallisce (A passa e B fallisce: il sintomo e quello di B; viceversa quello di A).
function riepilogoDifferenze(diverse) {
  const r = { A_passa_B_fallisce: 0, A_fallisce_B_passa: 0, altro: 0, sintomiLatoFallito: {} };
  for (const d of diverse) {
    r[d.direzione]++;
    const sint = d.sintomoLato;
    if (sint) { const cat = sint.split('/')[0]; r.sintomiLatoFallito[cat] = (r.sintomiLatoFallito[cat] || 0) + 1; }
  }
  return r;
}

const workersDi = (dir) => {
  try {
    const w = JSON.parse(fs.readFileSync(path.join(dir, 'configurazione-usata.json'), 'utf8')).workers;
    return Number.isInteger(w) ? w : null;
  } catch {
    return null;
  }
};

function confrontaApp(a, b) {
  const perSha = (app) => new Map(app.versioni.map((v) => [v.sha, v]));
  const A = perSha(a);
  const B = perSha(b);
  const comuni = [...A.keys()].filter((s) => B.has(s));
  let celle = 0;
  let uguali = 0;
  const diverse = [];
  for (const sha of comuni) {
    const ta = new Map((A.get(sha).test || []).map((t) => [t.id, t]));
    const tb = new Map((B.get(sha).test || []).map((t) => [t.id, t]));
    for (const [id, x] of ta) {
      const y = tb.get(id);
      if (!y) continue;
      celle++;
      if (x.stato === y.stato) uguali++;
      else {
        const sa = sintomoAggiornato(x);
        const sb = sintomoAggiornato(y);
        const sA = sa ? `${sa.categoria}/${sa.dettaglio}` : '';
        const sB = sb ? `${sb.categoria}/${sb.dettaglio}` : '';
        diverse.push({ test: id, sha, a: x.stato, b: y.stato, sintomoA: sA, sintomoB: sB, sintomoLato: x.stato === 'fallito' ? sA : y.stato === 'fallito' ? sB : '',
        direzione: x.stato === 'passato' && y.stato === 'fallito' ? 'A_passa_B_fallisce' : x.stato === 'fallito' && y.stato === 'passato' ? 'A_fallisce_B_passa' : 'altro' });
      }
    }
  }
  return {
    progetto: a.esito.progetto, versioniA: A.size, versioniB: B.size, versioniComuni: comuni.length,
    soloA: [...A.keys()].filter((s) => !B.has(s)).map((s) => s.slice(0, 8)), soloB: [...B.keys()].filter((s) => !A.has(s)).map((s) => s.slice(0, 8)),
    celle, uguali, diverse,
    esito: !comuni.length ? 'nessuna_versione_in_comune' : diverse.length ? 'risultati_diversi' : 'stessi_risultati',
    differenze: riepilogoDifferenze(diverse),
  };
}

function confrontaCampagne(dirA, dirB) {
  const A = caricaCampagna(dirA);
  const B = caricaCampagna(dirB);
  const apps = [];
  for (const [k, a] of A) if (B.has(k)) apps.push(confrontaApp(a, B.get(k)));
  return { campagnaA: path.basename(dirA), campagnaB: path.basename(dirB), workersA: workersDi(dirA), workersB: workersDi(dirB), apps, soloA: [...A.keys()].filter((k) => !B.has(k)), soloB: [...B.keys()].filter((k) => !A.has(k)) };
}

function scriviConfronto(dir, r) {
  fs.mkdirSync(dir, { recursive: true });
  const nome = `confronto-${r.campagnaA}-${r.campagnaB}`;
  const lw = (w) => (w === null || w === undefined ? '' : ` - ${w} worker`);
  const md = [`# Confronto tra campagne: ${r.campagnaA} (A${lw(r.workersA)}) e ${r.campagnaB} (B${lw(r.workersB)})`, '',
    'Per ogni applicazione presente in entrambe: le versioni eseguite da tutte e due, e per ogni test presente in entrambe l\'esito (passato, fallito...) a parita di versione.', '',
    '| Applicazione | Versioni A / B / comuni | Test x versione confrontati | Uguali | Diversi | Esito |', '| --- | --- | ---: | ---: | ---: | --- |',
    ...r.apps.map((x) => `| ${x.progetto} | ${x.versioniA} / ${x.versioniB} / ${x.versioniComuni} | ${x.celle} | ${x.uguali} | ${x.diverse.length} | ${x.esito} |`), ''];
  const conDiff = r.apps.filter((y) => y.diverse.length);
  if (conDiff.length) {
    md.push('## Direzione delle differenze', '', 'A passa e B fallisce: il fallimento e del lato B (e viceversa); "Altre" sono coppie come saltato/fallito. Il sintomo e quello del lato che fallisce (descrive come fallisce, non perche).', '',
      '| Applicazione | A passa, B fallisce | A fallisce, B passa | Altre | Sintomi del lato che fallisce |', '| --- | ---: | ---: | ---: | --- |',
      ...conDiff.map((x) => `| ${x.progetto} | ${x.differenze.A_passa_B_fallisce} | ${x.differenze.A_fallisce_B_passa} | ${x.differenze.altro} | ${Object.entries(x.differenze.sintomiLatoFallito).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '-'} |`), '');
  }
  for (const x of r.apps.filter((y) => y.diverse.length)) {
    md.push(`## Differenze: ${x.progetto}`, '', '| Test | Versione | A | B | Sintomo del lato che fallisce |', '| --- | --- | --- | --- | --- |', ...x.diverse.slice(0, 40).map((d) => `| ${d.test} | ${d.sha.slice(0, 8)} | ${d.a} | ${d.b} | ${d.sintomoLato || '-'} |`));
    if (x.diverse.length > 40) md.push('', `(altre ${x.diverse.length - 40} differenze nel file .json)`);
    md.push('');
  }
  const nonComuni = r.apps.filter((x) => x.soloA.length || x.soloB.length);
  if (nonComuni.length) md.push('## Versioni eseguite da una sola campagna', '', ...nonComuni.map((x) => `- ${x.progetto}: solo A ${x.soloA.join(', ') || '-'}; solo B ${x.soloB.join(', ') || '-'}`), '');
  if (r.soloA.length || r.soloB.length) md.push('## Applicazioni presenti in una sola campagna', '', `- solo in A: ${r.soloA.join(', ') || '-'}`, `- solo in B: ${r.soloB.join(', ') || '-'}`, '');
  md.push('Un confronto senza differenze dice che, per quelle applicazioni e quelle versioni, i due protocolli danno gli stessi esiti; non prova che nessun\'altra differenza esista su versioni o test non comuni.');
  fs.writeFileSync(path.join(dir, `${nome}.md`), `${md.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, `${nome}.json`), JSON.stringify(r, null, 2));
  return nome;
}

const versioneDi = (dir) => {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(dir, 'configurazione-usata.json'), 'utf8')).versioneStrumento || '').split(' ')[0] || 'n.d.';
  } catch {
    return 'n.d.';
  }
};

// Una campagna contro tutte le altre: per ogni applicazione e ogni campagna precedente con almeno due versioni in comune,
// quanti test x versione hanno lo stesso esito. Misura la ripetibilita dell'intera procedura (stessa applicazione, stesse versioni, esecuzioni diverse).
// I casi noti e le campagne senza versioni in comune non entrano.
function confrontaConTutte(dirA, radice) {
  const A = caricaCampagna(dirA);
  // Ripetibilita della procedura: solo campagne con lo stesso numero di worker (un confronto 1 contro 4 e un'altra misura: `confronta A B`).
  const wA = workersDiCampagna(dirA);
  const altre = campagneRecenti(radice).filter((d) => path.resolve(d) !== path.resolve(dirA) && (wA === null || workersDiCampagna(d) === null || workersDiCampagna(d) === wA));
  const righe = [];
  for (const dir of altre) {
    const B = caricaCampagna(dir);
    for (const [k, a] of A) {
      const b = B.get(k);
      if (!b || a.esito.caso || b.esito.caso) continue;
      const c = confrontaApp(a, b);
      if (c.versioniComuni >= 2) righe.push({ ...c, campagnaB: path.basename(dir), versioneB: versioneDi(dir) });
    }
  }
  righe.sort((x, y) => x.progetto.localeCompare(y.progetto) || x.campagnaB.localeCompare(y.campagnaB));
  const celle = righe.reduce((n, r) => n + r.celle, 0);
  const uguali = righe.reduce((n, r) => n + r.uguali, 0);
  return { campagnaA: path.basename(dirA), versioneA: versioneDi(dirA), righe, totali: { confronti: righe.length, celle, uguali, diversi: celle - uguali } };
}

function scriviConfrontoTutte(dir, r) {
  fs.mkdirSync(dir, { recursive: true });
  const nome = `confronto-${r.campagnaA}-tutte`;
  const pc = (u, c) => (c ? `${((100 * u) / c).toFixed(1)}%` : '-');
  const md = [`# Una campagna contro tutte le altre: ${r.campagnaA} (strumento ${r.versioneA})`, '',
    'Per ogni applicazione e ogni campagna precedente con almeno due versioni in comune: i test x versione presenti in entrambe e quanti hanno lo stesso esito. Le campagne precedenti sono state prodotte da versioni diverse dello strumento (colonna "Strumento B"): ',
    'una differenza puo dipendere da un difetto poi corretto o da una variazione tra esecuzioni.', '',
    `**Totale: ${r.totali.confronti} confronti, ${r.totali.celle} test x versione, ${r.totali.uguali} uguali (${pc(r.totali.uguali, r.totali.celle)}), ${r.totali.diversi} diversi.**`, '',
    '| Applicazione | Campagna B | Strumento B | Versioni comuni | Test x versione | Uguali | Diversi | Concordanza |', '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |',
    ...r.righe.map((x) => `| ${x.progetto} | ${x.campagnaB} | ${x.versioneB} | ${x.versioniComuni} | ${x.celle} | ${x.uguali} | ${x.diverse.length} | ${pc(x.uguali, x.celle)} |`), ''];
  for (const x of r.righe.filter((y) => y.diverse.length)) {
    md.push(`## Differenze: ${x.progetto} contro ${x.campagnaB}`, '', '| Test | Versione | A | B |', '| --- | --- | --- | --- |', ...x.diverse.slice(0, 25).map((d) => `| ${d.test} | ${d.sha.slice(0, 8)} | ${d.a} | ${d.b} |`));
    if (x.diverse.length > 25) md.push('', `(altre ${x.diverse.length - 25} nel file .json)`);
    md.push('');
  }
  md.push('Una concordanza del 100% dice che, su quelle versioni e quei test, la procedura ha dato gli stessi esiti in due esecuzioni; non copre test o versioni presenti in una sola.');
  fs.writeFileSync(path.join(dir, `${nome}.md`), `${md.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, `${nome}.json`), JSON.stringify(r, null, 2));
  return nome;
}

module.exports = { riepilogoDifferenze, workersDi, confrontaConTutte, scriviConfrontoTutte, caricaCampagna, confrontaApp, confrontaCampagne, scriviConfronto };
