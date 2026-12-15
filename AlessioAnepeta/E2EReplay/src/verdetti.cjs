'use strict';
// Verdetti delle ripetizioni: funzioni pure, usate da ripetizioni.cjs (esecuzione) e da finestre.cjs (unione nel riepilogo delle finestre).
const utile = (s) => s === 'passato' || s === 'fallito';

// Esiti di un lato (versione) dopo le ripetizioni.
function riassumiLato(esiti) {
  const u = (esiti || []).filter(utile);
  const passati = u.filter((s) => s === 'passato').length;
  const falliti = u.length - passati;
  let stato;
  if (!u.length) stato = 'nessuno';
  else if (passati && falliti) stato = 'misto';
  else if (falliti) stato = 'tutti_falliti';
  else stato = 'tutti_passati';
  return { stato, tentativi: u.length, passati, falliti };
}

// Verdetto di una transizione passa->fallisce (lato = riassumiLato oppure null).
function verdettoTransizione(fallimento, precedente) {
  const f = fallimento ? fallimento.stato : 'nessuno';
  const p = precedente ? precedente.stato : 'nessuno';
  if (f === 'nessuno') return 'non_verificata';
  if (f === 'tutti_passati') return 'non_riprodotta'; // il rosso originale non si e ripetuto
  if (f === 'misto') return 'instabile';
  if (p === 'tutti_passati') return 'transizione_riprodotta';
  if (p === 'nessuno') return 'fallimento_riprodotto_precedente_non_verificato';
  if (p === 'misto') return 'precedente_instabile';
  return 'precedente_gia_fallisce'; // la versione "buona" fallisce nelle ripetizioni: il passaggio originale non era stabile
}

// Verdetto di un fallimento presente gia alla baseline.
function verdettoFallimento(lato) {
  const s = lato ? lato.stato : 'nessuno';
  return { nessuno: 'non_verificato', tutti_passati: 'non_riprodotto', misto: 'instabile', tutti_falliti: 'fallimento_riprodotto' }[s];
}


// Esiti (passato/fallito) dei tentativi completati per un test di una versione ripetuta.
const esitiDi = (bers, id) => (bers ? bers.tentativi.filter((t) => t.esito === 'completa').map((t) => t.risultati[id]?.stato).filter(Boolean) : []);
const lettera = (s) => (s === 'passato' ? 'P' : s === 'fallito' ? 'F' : '?');

module.exports = { utile, riassumiLato, verdettoTransizione, verdettoFallimento, esitiDi, lettera };
