'use strict';
// Server di posta finto, per le applicazioni i cui test inviano email ma non le leggono (Documenso: inviti, conferme, promemoria).
// Ascolta su una porta (predefinita 2500, come inbucket nel docker compose di Documenso), accetta qualunque messaggio e lo scarta,
// scrivendo su standard output una riga per messaggio. Non usa pacchetti esterni. Uso: node smtp-sink.cjs [porta]
// E una forzatura da dichiarare: le email non arrivano a nessuno, quindi un test che le leggesse non potrebbe passare.
const net = require('node:net');

const porta = Number(process.argv[2]) || 2500;
let messaggi = 0;

const server = net.createServer((s) => {
  let resto = '';
  let inDati = false;
  let auth = 0; // 0 nessuna, 1 attesa utente (AUTH LOGIN), 2 attesa password
  let mittente = '';
  const dest = [];
  const r = (t) => { if (!s.destroyed) s.write(`${t}\r\n`); };
  r('220 smtp-sink ESMTP');
  s.on('error', () => {});
  s.on('data', (b) => {
    resto += b.toString('latin1');
    const righe = resto.split('\n');
    resto = righe.pop();
    for (const grezza of righe) {
      const riga = grezza.replace(/\r$/, '');
      if (inDati) {
        if (riga === '.') {
          inDati = false;
          messaggi += 1;
          console.log(`messaggio ${messaggi}: da ${mittente} a ${dest.join(',')}`);
          dest.length = 0;
          r('250 2.0.0 ok');
        }
        continue;
      }
      if (auth === 1) { auth = 2; r('334 UGFzc3dvcmQ6'); continue; }
      if (auth === 2) { auth = 0; r('235 2.7.0 ok'); continue; }
      const cmd = riga.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO') { r('250-smtp-sink'); r('250-8BITMIME'); r('250 AUTH PLAIN LOGIN'); }
      else if (cmd === 'AUTH') {
        if (/^AUTH\s+LOGIN\s*$/i.test(riga)) { auth = 1; r('334 VXNlcm5hbWU6'); }
        else r('235 2.7.0 ok');
      } else if (cmd === 'MAIL') { mittente = riga.slice(10).trim(); r('250 2.1.0 ok'); }
      else if (cmd === 'RCPT') { dest.push(riga.slice(8).trim()); r('250 2.1.5 ok'); }
      else if (cmd === 'DATA') { inDati = true; r('354 fine con <CRLF>.<CRLF>'); }
      else if (cmd === 'QUIT') { r('221 2.0.0 ciao'); s.end(); }
      else if (riga) r('250 2.0.0 ok');
    }
  });
});
server.on('error', (e) => { console.error(`smtp-sink: ${e.code || e.message}`); process.exit(1); });
server.listen(porta, '127.0.0.1', () => console.log(`smtp-sink in ascolto su 127.0.0.1:${porta}`));
