'use strict';
// Raccolta dei risultati dello screening. Un candidato senza risultato valido NON e un candidato escluso:
// va ispezionato di nuovo (qui, uno alla volta, nel processo principale) e, se fallisce ancora, e "non_valutato".
const fs = require('node:fs');
const path = require('node:path');
const { slug } = require('./ispezione.cjs');

function leggiIspezione(dirLavoro, cand) {
  const f = path.join(dirLavoro, slug(cand.progetto), 'ispezione.json');
  try {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    return d && d.classe && d.commit === cand.commit ? d : null;
  } catch {
    return null;
  }
}

function nonValutato(cand, errore) {
  return { progetto: cand.progetto, commit: cand.commit, classe: 'non_valutato', punteggio: 0, motivi: [{ tipo: 'blocco', codice: 'ispezione_non_riuscita', dettaglio: String((errore && errore.message) || errore || '').slice(0, 300) }] };
}

// ispeziona(cand) deve rifare l'ispezione senza usare la cache.
function completaIspezioni(candidati, dirLavoro, ispeziona) {
  return candidati.map((c) => {
    const letto = leggiIspezione(dirLavoro, c);
    if (letto) return letto;
    try {
      return ispeziona(c);
    } catch (e) {
      return nonValutato(c, e);
    }
  });
}

module.exports = { leggiIspezione, completaIspezioni, nonValutato };
