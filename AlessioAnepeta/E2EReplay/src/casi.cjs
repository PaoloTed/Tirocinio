'use strict';
// Casi noti: regressioni gia verificate a mano (introduzione e correzione) che servono da CONTROLLO POSITIVO del flusso automatico:
// se il flusso funziona, rieseguendo esattamente quelle versioni deve vedere i test passare, fallire e tornare a passare come atteso.
// Non entrano nei conteggi delle applicazioni della campagna: sono una verifica dello strumento, non un risultato sul campione.
// File: dati/casi_noti.json (oppure E2EREPLAY_CASI=<file>).
//   id, progetto, fonte, note
//   versioni  dalla piu recente alla piu vecchia: { ruolo, sha }  (la prima e la baseline; le altre il percorso fisso)
//   attesi    { test (parte del titolo, senza distinguere maiuscole), esiti: { <ruolo>: "passato"|"fallito" }, note }
const fs = require('node:fs');
const path = require('node:path');

const fileCasi = () => process.env.E2EREPLAY_CASI || path.join(__dirname, '..', 'dati', 'casi_noti.json');

function validaCaso(c) {
  const err = (m) => { throw new Error(`Caso noto ${c && c.id}: ${m}`); };
  if (!c || typeof c !== 'object') err('deve essere un oggetto');
  if (!c.id || !/^[\w.-]+$/.test(c.id)) err('id mancante o con caratteri non ammessi');
  if (!/^[^/\s]+\/[^/\s]+$/.test(c.progetto || '')) err('progetto deve essere owner/repo');
  if (!Array.isArray(c.versioni) || c.versioni.length < 2) err('servono almeno due versioni');
  const ruoli = new Set();
  for (const v of c.versioni) {
    if (!v.ruolo || ruoli.has(v.ruolo)) err(`ruolo mancante o ripetuto: ${v.ruolo}`);
    ruoli.add(v.ruolo);
    if (!/^[0-9a-f]{40}$/.test(v.sha || '')) err(`sha completo (40 caratteri esadecimali) mancante per ${v.ruolo}`);
  }
  if (!Array.isArray(c.attesi) || !c.attesi.length) err('servono i test attesi');
  for (const a of c.attesi) {
    if (!a.test || typeof a.test !== 'string') err('ogni atteso ha il campo test');
    for (const [r, e] of Object.entries(a.esiti || {})) {
      if (!ruoli.has(r)) err(`esito atteso per un ruolo sconosciuto: ${r}`);
      if (e !== 'passato' && e !== 'fallito') err(`esito atteso non valido (${e}) per ${a.test}`);
    }
    if (!Object.keys(a.esiti || {}).length) err(`nessun esito atteso per ${a.test}`);
  }
  return c;
}

function caricaCasi(file = fileCasi()) {
  if (!fs.existsSync(file)) return [];
  const dati = JSON.parse(fs.readFileSync(file, 'utf8'));
  return (dati.casi || []).map(validaCaso);
}

function casoPerId(id, file = fileCasi()) {
  const c = caricaCasi(file).find((x) => x.id === id);
  if (!c) throw new Error(`Caso noto sconosciuto: ${id}. Disponibili: ${caricaCasi(file).map((x) => x.id).join(', ') || 'nessuno'}`);
  return c;
}

// Il caso come candidato da eseguire: baseline = prima versione, percorso fisso = le altre (dalla piu recente alla piu vecchia).
function candidatoDaCaso(caso, lista = []) {
  const t = lista.find((c) => c.progetto.toLowerCase() === caso.progetto.toLowerCase());
  return { ...(t || {}), progetto: caso.progetto, commit_dataset: caso.versioni[0].sha, percorso: caso.versioni.slice(1).map((v) => v.sha), caso: caso.id };
}

const statoPer = (test, parte) => {
  const trovati = test.filter((t) => String(t.titolo || '').toLowerCase().includes(parte.toLowerCase()));
  if (!trovati.length) return { stato: 'assente', n: 0 };
  return { stato: trovati.some((t) => t.stato === 'fallito') ? 'fallito' : trovati.every((t) => t.stato === 'passato') ? 'passato' : 'altro', n: trovati.length };
};

// versioni: elenco dei file versioni/*.json di una campagna (con { sha, test:[{titolo, stato}] }).
function confrontaCaso(caso, versioni) {
  const righe = caso.attesi.map((a) => {
    const ruoli = Object.entries(a.esiti).map(([ruolo, atteso]) => {
      const v = caso.versioni.find((x) => x.ruolo === ruolo);
      const eseguita = versioni.find((x) => x.sha === v.sha);
      const o = eseguita ? statoPer(eseguita.test || [], a.test) : { stato: 'versione_non_eseguita', n: 0 };
      return { ruolo, sha: v.sha, atteso, osservato: o.stato, testTrovati: o.n, ok: o.stato === atteso };
    });
    return { test: a.test, note: a.note || '', ruoli, riprodotto: ruoli.every((r) => r.ok) };
  });
  return { caso: caso.id, progetto: caso.progetto, righe, riprodotto: righe.every((r) => r.riprodotto), versioniEseguite: caso.versioni.filter((v) => versioni.some((x) => x.sha === v.sha)).length, versioniPreviste: caso.versioni.length };
}

function scriviControllo(dir, caso, risultato) {
  const md = [`# Controllo positivo: ${caso.id}`, '',
    `${caso.progetto}. Fonte: ${caso.fonte || '-'}. ${caso.note || ''}`.trim(), '',
    `Versioni eseguite: ${risultato.versioniEseguite} su ${risultato.versioniPreviste}.`,
    `**Esito del controllo: ${risultato.riprodotto ? 'il flusso automatico riproduce il caso noto' : 'il caso noto NON e riprodotto del tutto (vedere le righe diverse)'}.**`, '',
    '| Test | ' + caso.versioni.map((v) => v.ruolo).join(' | ') + ' | Esito |', '| --- | ' + caso.versioni.map(() => '---').join(' | ') + ' | --- |'];
  for (const r of risultato.righe) {
    const cella = (ruolo) => { const x = r.ruoli.find((y) => y.ruolo === ruolo); return x ? `${x.osservato}${x.ok ? '' : ` (atteso ${x.atteso})`}` : '-'; };
    md.push(`| ${r.test}${r.note ? ` (${r.note})` : ''} | ${caso.versioni.map((v) => cella(v.ruolo)).join(' | ')} | ${r.riprodotto ? 'riprodotto' : 'diverso'} |`);
  }
  md.push('', 'Versioni: ' + caso.versioni.map((v) => `${v.ruolo} ${v.sha.slice(0, 8)}`).join('; ') + '.',
    '', 'Un controllo positivo riuscito dice che lo strumento sa vedere una regressione vera; non aggiunge applicazioni al campione.');
  fs.writeFileSync(path.join(dir, `controllo-${caso.id}.md`), `${md.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, `controllo-${caso.id}.json`), JSON.stringify(risultato, null, 2));
}

module.exports = { fileCasi, validaCaso, caricaCasi, casoPerId, candidatoDaCaso, confrontaCaso, scriviControllo };
