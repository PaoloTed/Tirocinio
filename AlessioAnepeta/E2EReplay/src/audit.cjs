'use strict';
// Controllo delle applicazioni che dipendono da file costruiti (dist, build, ...) senza una costruzione per ogni versione.
// Motivo: si e visto che Fabric.js (i cui test importano dist/) girava, sulle versioni storiche, con la dist rimasta nel clone:
// una transizione candidata era un artefatto. Qui si cerca lo stesso rischio nelle altre applicazioni, dai dati gia raccolti:
//   - script del progetto che generano file (build, prepare, postinstall);
//   - cartelle di file generati ignorate da Git presenti nel clone (segno che l'applicazione ne produce);
//   - quante costruzioni sono state eseguite nelle versioni (log build-*.txt) e se c'e una ricetta con "prima".
// E un'euristica: indica dove guardare, non dimostra che un risultato sia sbagliato.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { raccogliApplicazioni, campagneRecenti } = require('./finestre.cjs');
const { slug } = require('./ispezione.cjs');

const NOMI_ARTEFATTI = new Set(['dist', 'build', 'lib', 'out', '.next', '.nuxt', '.svelte-kit', '.output', 'storybook-static', 'generated', 'www']);

function artefattiIgnorati(repo) {
  try {
    const out = execFileSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'], { cwd: repo, encoding: 'utf8', timeout: 60000, maxBuffer: 20 * 1024 * 1024 });
    const nomi = new Set();
    for (const riga of out.split('\n')) {
      const p = riga.trim().replace(/\/$/, '');
      if (!p || p.split('/').includes('node_modules')) continue;
      const base = path.posix.basename(p);
      if (NOMI_ARTEFATTI.has(base)) nomi.add(p.length > 40 ? `${base} (${p.split('/').length - 1} livelli)` : p);
    }
    return [...nomi].sort();
  } catch {
    return null; // clone assente o non leggibile
  }
}

function scriptsDi(repo, dir) {
  try {
    const pk = JSON.parse(fs.readFileSync(path.join(repo, dir || '', 'package.json'), 'utf8'));
    const s = pk.scripts || {};
    return { build: Boolean(s.build), prepare: s.prepare || null, postinstall: s.postinstall || null };
  } catch {
    return null;
  }
}

const logCostruzione = (dirApp) => {
  try {
    return fs.readdirSync(path.join(dirApp, 'log')).filter((f) => /^build-[0-9a-f]+\.txt$/.test(f)).length;
  } catch {
    return 0;
  }
};

function valuta({ versioniComplete, logBuild, ricettaPrima, scripts, artefatti }) {
  if (versioniComplete < 2) return { esito: 'senza_storico', nota: 'una sola versione: il rischio non si pone' };
  const costruzione = ricettaPrima || logBuild >= versioniComplete - 1;
  if (costruzione) return { esito: 'costruzione_per_versione', nota: ricettaPrima ? 'ricetta con "prima"' : `${logBuild} costruzioni per ${versioniComplete} versioni` };
  if (artefatti === null || scripts === null) return { esito: 'non_verificabile', nota: 'clone o package.json non leggibili' };
  if (artefatti.length > 0) return { esito: 'rischio_artefatti_non_ricostruiti', nota: `file generati ignorati da Git presenti (${artefatti.join(', ')}) e nessuna costruzione per versione` };
  if (scripts.prepare || scripts.postinstall) return { esito: 'da_verificare', nota: `script di installazione (${[scripts.prepare && 'prepare', scripts.postinstall && 'postinstall'].filter(Boolean).join(', ')}) senza file generati visibili` };
  return { esito: 'nessun_artefatto_rilevato', nota: scripts.build ? 'ha uno script build ma nessun file generato visibile nel clone' : 'nessuno script che generi file' };
}

// campagne: cartelle da esaminare; lavoroDir: cartella dei cloni (lavoro). Una riga per applicazione (campagna con piu versioni).
function auditCostruzione(campagne, lavoroDir) {
  const { risultati } = raccogliApplicazioni(campagne, { escludiCasi: true });
  return risultati.filter((r) => r.versioni > 1 || r.app.esito.baseline).map((r) => {
    const esito = r.app.esito;
    const piano = esito.piano || {};
    const repo = path.join(lavoroDir, slug(esito.progetto), 'repo');
    const dirPkg = piano.dirPackage ?? piano.dirInstallazione ?? '';
    const scripts = scriptsDi(repo, dirPkg);
    const artefatti = fs.existsSync(path.join(repo, '.git')) ? artefattiIgnorati(repo) : null;
    const ricettaPrima = Boolean(esito.ricetta && Array.isArray(esito.ricetta.prima) && esito.ricetta.prima.length);
    const logBuild = logCostruzione(path.join(r.dirCampagna, 'app', r.nome));
    const v = valuta({ versioniComplete: r.versioni, logBuild, ricettaPrima, scripts, artefatti });
    return { progetto: esito.progetto, campagna: r.campagna, versioniComplete: r.versioni, logBuild, ricettaPrima, scriptBuild: scripts ? scripts.build : null,
      prepare: scripts ? scripts.prepare : null, postinstall: scripts ? scripts.postinstall : null, artefatti: artefatti === null ? null : artefatti, ...v };
  });
}

function scriviAudit(dir, righe) {
  fs.mkdirSync(dir, { recursive: true });
  const conta = {};
  for (const r of righe) conta[r.esito] = (conta[r.esito] || 0) + 1;
  const md = ['# Controllo dei file costruiti per versione', '',
    'Per ogni applicazione: le versioni storiche girano con file generati (dist, build...) della propria versione o con quelli rimasti nel clone? Euristica sui dati raccolti: dice dove guardare, non dimostra che un risultato sia sbagliato.', '',
    '| Esito | Applicazioni |', '| --- | ---: |', ...Object.entries(conta).map(([k, v]) => `| ${k} | ${v} |`), '',
    '| Applicazione | Versioni | Costruzioni | Ricetta prima | Script build | prepare / postinstall | File generati nel clone | Esito |', '| --- | ---: | ---: | --- | --- | --- | --- | --- |',
    ...righe.map((r) => `| ${r.progetto} | ${r.versioniComplete} | ${r.logBuild} | ${r.ricettaPrima ? 'si' : 'no'} | ${r.scriptBuild === null ? 'n.d.' : r.scriptBuild ? 'si' : 'no'} | ${[r.prepare && 'prepare', r.postinstall && 'postinstall'].filter(Boolean).join(', ') || '-'} | ${r.artefatti === null ? 'n.d.' : r.artefatti.join(', ') || '-'} | ${r.esito} |`), '',
    '- `costruzione_per_versione`: una costruzione per versione (log `build-*.txt`) oppure una ricetta con `prima`: i file generati sono quelli della versione.',
    '- `rischio_artefatti_non_ricostruiti`: nel clone ci sono file generati ignorati da Git e nessuna costruzione per versione: le versioni storiche possono aver girato con file rimasti da un\'altra versione. Rieseguire con `-PulisciVersione` (e una ricetta di costruzione) e confrontare.',
    '- `da_verificare`: script di installazione che potrebbero generare file, ma nessun file generato visibile.',
    '- `nessun_artefatto_rilevato`: nessun segno di file generati.',
    '', 'Note: il clone e nello stato dell\'ultima versione eseguita; i log di costruzione contano solo le costruzioni fatte dal flusso (non quelle di un webServer o di un comando del progetto).'];
  fs.writeFileSync(path.join(dir, 'audit-costruzione.md'), `${md.join('\n')}\n`);
  const cols = ['progetto', 'campagna', 'versioniComplete', 'logBuild', 'ricettaPrima', 'scriptBuild', 'prepare', 'postinstall', 'artefatti', 'esito', 'nota'];
  const csv = (v) => { const s = Array.isArray(v) ? v.join(' ') : v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  fs.writeFileSync(path.join(dir, 'audit-costruzione.csv'), `${cols.join(',')}\n${righe.map((r) => cols.map((c) => csv(r[c])).join(',')).join('\n')}\n`);
  return conta;
}

module.exports = { artefattiIgnorati, scriptsDi, valuta, auditCostruzione, scriviAudit, campagneRecenti };
