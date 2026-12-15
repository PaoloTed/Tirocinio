'use strict';
// Nomi e percorsi condivisi tra i comandi: prefisso delle campagne, cartella dei cloni, versioni dello strumento riconosciute.
// Fino alla 1.0.0 lo strumento si chiamava "Facile E2EGit": le sue campagne (cartelle facile-*) si leggono ancora.
const fs = require('node:fs');
const path = require('node:path');

const PREFISSO_CAMPAGNA = 'replay-';
const PREFISSI_CAMPAGNA = ['replay-', 'facile-'];

const eNomeCampagna = (nome) => PREFISSI_CAMPAGNA.some((p) => String(nome).startsWith(p));

// Cartella dei cloni di lavoro: "lavoro". Se esiste soltanto la vecchia "lavoro-facile" (volume Docker della versione precedente) si usa quella.
function cartellaLavoro(base) {
  const nuova = path.join(base, 'lavoro');
  const vecchia = path.join(base, 'lavoro-facile');
  return !fs.existsSync(nuova) && fs.existsSync(vecchia) ? vecchia : nuova;
}

// "versioneStrumento" di una campagna: numerazione della versione precedente ("NN.M (data)") oppure di E2EReplay ("1.0.0 (data)").
// I risultati delle prime versioni non salvavano l'identificativo Git dei file di test: quelle campagne non si usano per le finestre (minimo = prima versione che lo salva).
function versioneRiconosciuta(v, minimo = 8) {
  const s = String(v || '');
  const vecchia = /^56\.(\d+)/.exec(s);
  if (vecchia) return Number(vecchia[1]) >= minimo;
  const nuova = /^(\d+)\.\d+/.exec(s);
  return Boolean(nuova) && Number(nuova[1]) < 56;
}

// Cartelle di campagna (con la sottocartella "app") dentro una cartella dei risultati, in ordine di nome (= di data).
function cartelleCampagna(radice) {
  if (!fs.existsSync(radice)) return [];
  return fs.readdirSync(radice).filter((d) => eNomeCampagna(d) && fs.existsSync(path.join(radice, d, 'app'))).sort();
}

module.exports = { PREFISSO_CAMPAGNA, PREFISSI_CAMPAGNA, eNomeCampagna, cartellaLavoro, versioneRiconosciuta, cartelleCampagna };
