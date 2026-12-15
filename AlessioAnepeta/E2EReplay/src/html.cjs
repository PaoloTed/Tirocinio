'use strict';
// Versione HTML dei riepiloghi in Markdown (si apre con un doppio clic, senza programmi aggiuntivi).
// Il Markdown dei riepiloghi usa pochi elementi: titoli, paragrafi, elenchi, tabelle, grassetto e codice in linea. Niente dipendenze.
const fs = require('node:fs');
const path = require('node:path');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Classi delle finestre: etichette colorate nelle tabelle (solo il nome esatto in una cella).
const ETICHETTE = {
  sempre_passante: 'ok',
  passa_poi_fallisce: 'ko',
  fallito_dall_inizio: 'ko2',
  non_valutabile: 'nd',
  fallimento_riprodotto: 'ko2',
  non_riprodotta: 'nd',
  instabile: 'nd',
  precedente_gia_fallisce: 'nd',
};

function inLinea(testo) {
  let s = esc(testo);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return s;
}

function cella(testo) {
  const t = testo.trim();
  return ETICHETTE[t] ? `<span class="e e-${ETICHETTE[t]}">${esc(t)}</span>` : inLinea(t);
}

const dividiRiga = (riga) => riga.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|'));
const eRigaTabella = (r) => /^\s*\|.*\|\s*$/.test(r);
const eSeparatore = (r) => /^\s*\|[\s:|-]+\|\s*$/.test(r) && r.includes('-');

function mdToHtml(md) {
  const righe = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < righe.length) {
    const r = righe[i];
    if (!r.trim()) { i++; continue; }
    if (r.startsWith('```')) {
      const blocco = [];
      i++;
      while (i < righe.length && !righe[i].startsWith('```')) blocco.push(righe[i++]);
      i++;
      out.push(`<pre>${esc(blocco.join('\n'))}</pre>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(r);
    if (h) { out.push(`<h${h[1].length}>${inLinea(h[2])}</h${h[1].length}>`); i++; continue; }
    if (eRigaTabella(r) && i + 1 < righe.length && eSeparatore(righe[i + 1])) {
      const intestazione = dividiRiga(r);
      const allineamenti = dividiRiga(righe[i + 1]).map((c) => (/^\s*:-+:\s*$/.test(c) ? 'center' : /-:\s*$/.test(c) ? 'right' : 'left'));
      i += 2;
      const corpo = [];
      while (i < righe.length && eRigaTabella(righe[i])) corpo.push(dividiRiga(righe[i++]));
      const th = intestazione.map((c, k) => `<th class="${allineamenti[k] || 'left'}">${inLinea(c.trim())}</th>`).join('');
      const tr = corpo.map((rr) => `<tr>${rr.map((c, k) => `<td class="${allineamenti[k] || 'left'}">${cella(c)}</td>`).join('')}</tr>`).join('\n');
      out.push(`<div class="tab"><table><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table></div>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(r) || /^\s*\d+\.\s+/.test(r)) {
      const ordinato = /^\s*\d+\.\s+/.test(r);
      const voci = [];
      while (i < righe.length && (ordinato ? /^\s*\d+\.\s+/.test(righe[i]) : /^\s*[-*]\s+/.test(righe[i]))) voci.push(righe[i++].replace(ordinato ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, ''));
      const tag = ordinato ? 'ol' : 'ul';
      out.push(`<${tag}>${voci.map((v) => `<li>${inLinea(v)}</li>`).join('')}</${tag}>`);
      continue;
    }
    const par = [];
    while (i < righe.length && righe[i].trim() && !/^(#{1,4}\s|```)/.test(righe[i]) && !eRigaTabella(righe[i]) && !/^\s*([-*]|\d+\.)\s+/.test(righe[i])) par.push(righe[i++]);
    out.push(`<p>${inLinea(par.join(' '))}</p>`);
  }
  return out.join('\n');
}

const CSS = `
:root{--bg:#fff;--fg:#1f2430;--mu:#5d6675;--li:#e3e7ee;--ac:#2563eb;--z:#f6f8fb;--ok:#0f7b45;--okb:#dcf5e8;--ko:#b3261e;--kob:#fde4e1;--ko2:#9a5b00;--ko2b:#fdeccb;--nd:#4b5563;--ndb:#e9ecf1;}
@media (prefers-color-scheme:dark){:root{--bg:#14171d;--fg:#e6e9ef;--mu:#9aa3b2;--li:#2a303b;--ac:#7aa2ff;--z:#1b1f27;--ok:#6fdc9f;--okb:#17372a;--ko:#ff9d94;--kob:#41201d;--ko2:#f3c070;--ko2b:#3d2e12;--nd:#c1c8d4;--ndb:#262c36;}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:1.7rem;margin:.2em 0 .6em}h2{font-size:1.25rem;margin:1.8em 0 .5em;padding-bottom:.25em;border-bottom:1px solid var(--li)}h3{font-size:1.05rem;margin:1.4em 0 .4em}h4{margin:1.2em 0 .3em}
p{margin:.6em 0}code{background:var(--z);border:1px solid var(--li);border-radius:4px;padding:0 .3em;font:.9em ui-monospace,Consolas,monospace}
pre{background:var(--z);border:1px solid var(--li);border-radius:6px;padding:10px;overflow:auto}
.tab{overflow-x:auto;margin:.8em 0;border:1px solid var(--li);border-radius:8px}table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{padding:6px 10px;border-bottom:1px solid var(--li);vertical-align:top}th{position:sticky;top:0;background:var(--z);text-align:left;font-weight:600;white-space:nowrap}
tbody tr:nth-child(even){background:var(--z)}tbody tr:last-child td{border-bottom:0}.right{text-align:right;font-variant-numeric:tabular-nums}.center{text-align:center}
.e{display:inline-block;padding:0 .55em;border-radius:99px;font-size:.85em;white-space:nowrap}.e-ok{color:var(--ok);background:var(--okb)}.e-ko{color:var(--ko);background:var(--kob)}.e-ko2{color:var(--ko2);background:var(--ko2b)}.e-nd{color:var(--nd);background:var(--ndb)}
ul,ol{padding-left:1.4em}li{margin:.25em 0}footer{margin-top:3em;color:var(--mu);font-size:.85rem}
`;

function paginaHtml(md, titolo) {
  const primo = /^#\s+(.*)$/m.exec(md);
  const t = titolo || (primo ? primo[1] : 'E2EReplay');
  return `<!doctype html>\n<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t)}</title><style>${CSS}</style></head><body><main>\n${mdToHtml(md)}\n<footer>Generato da E2EReplay a partire dal file Markdown con lo stesso nome.</footer></main></body></html>\n`;
}

// Scrive accanto a un file .md il corrispondente .html. Non deve mai interrompere un'analisi: un errore si ignora.
function scriviHtml(fileMd) {
  try {
    const md = fs.readFileSync(fileMd, 'utf8');
    const out = fileMd.replace(/\.md$/, '.html');
    fs.writeFileSync(out, paginaHtml(md));
    return out;
  } catch {
    return null;
  }
}

module.exports = { mdToHtml, paginaHtml, scriviHtml, esc };
