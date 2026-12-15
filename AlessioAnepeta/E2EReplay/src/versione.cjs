'use strict';
// Versione dello strumento: compare nella prima riga di ogni comando, in configurazione-usata.json e nel riepilogo,
// cosi si puo sempre sapere quale pacchetto ha prodotto un risultato. Deve coincidere con "version" in package.json
// (da cui E2EReplay.ps1 ricava anche il nome dell'immagine Docker).
module.exports = {
  VERSIONE: '1.2.14',
  DATA: '2026-11-17',
  NOVITA: '1.2.14: solo dati (bundle-stats e modernweb-dev/web nel catalogo: 22 voci, lotto da 18). 1.2.13: Prova-Gruppo.ps1 cerca la causa anche in build.log e per docker run riporta il messaggio vero. 1.2.12: docker run fallito distinto dalla build fallita. 1.2.11: remark42 tolto dai candidati Docker. Storico: docs/CHANGELOG.md.',
};
