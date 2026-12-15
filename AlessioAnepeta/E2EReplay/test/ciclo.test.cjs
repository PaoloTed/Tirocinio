'use strict';
// Cicli (1.1.0): un'applicazione eseguita una versione per campagna si unisce in un'unica storia nel riepilogo delle finestre.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('../src/finestre.cjs');
const { eseguiFinestre } = require('../src/cmd-finestre.cjs');

const sha = (n) => `${n}`.padStart(1, '0').repeat(40).slice(0, 40);
const SHA = [sha('a'), sha('b'), sha('c'), sha('d'), sha('e')]; // 0 = piu recente
const T = (id, stato) => ({ id, file: 'e2e/a.spec.ts', titolo: id, progetto: 'chromium', stato, durataMs: 100, sintomo: stato === 'fallito' ? { categoria: 'asserzione', dettaglio: 'expect_valore_diverso' } : null, messaggio: '' });

function scrivi(file, dati) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(dati, null, 2));
}

// Una campagna "baseline-only" per versione: ordine 0 nel suo file, come la scrive "esegui" con -Versioni 0.
function campagna(radice, nome, shaVersione, tests, progetto = 'o/app') {
  const dirApp = path.join(radice, nome, 'app', progetto.replace('/', '__'));
  const dati = { sha: shaVersione, conteggi: { totale: tests.length }, test: tests, blobTest: { 'e2e/a.spec.ts': 'A1' }, blobConfig: 'C1' };
  scrivi(path.join(dirApp, 'versioni', `00-${shaVersione.slice(0, 8)}.json`), { sha: shaVersione, ordine: 0, ...dati });
  scrivi(path.join(dirApp, 'esito.json'), { progetto, commit: shaVersione, classe: 'da_provare', baseline: dati, storico: { considerate: 0, complete: 0, bloccate: 0, arrestoStorico: null, versioni: [] }, transizioni: [], arresto: null, concluso: true, piano: { dirInstallazione: 'ui' } });
  scrivi(path.join(radice, nome, 'configurazione-usata.json'), { versioneStrumento: '1.1.0 (2026-11-15)', workers: 1, massimoTest: 100 });
  return path.join(radice, nome);
}

function risultati(storia, eseguite) {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'ciclo-'));
  // eseguite: indice nella storia -> test della versione; una campagna per versione, in ordine di esecuzione (prima la piu recente)
  const dirs = Object.keys(eseguite).map(Number).sort((a, b) => a - b).map((i, k) => campagna(radice, `replay-20261115-1${String(k).padStart(5, '0')}`, SHA[i], eseguite[i]));
  if (storia) scrivi(path.join(radice, 'cicli', 'o__app.json'), { progetto: 'o/app', repo: 'o/app', storia });
  return { radice, dirs };
}

test('leggiCicli: legge i file validi e ignora quelli rotti o senza storia', () => {
  const { radice, dirs } = risultati(SHA, { 0: [T('t', 'passato')] });
  fs.writeFileSync(path.join(radice, 'cicli', 'rotto.json'), '{non json');
  scrivi(path.join(radice, 'cicli', 'senza.json'), { progetto: 'o/x', storia: [] });
  scrivi(path.join(radice, 'cicli', 'maiuscole.json'), { progetto: 'O/Y', storia: [SHA[0].toUpperCase()] });
  fs.writeFileSync(path.join(radice, 'cicli', 'bom.json'), '\uFEFF' + JSON.stringify({ progetto: 'o/z', storia: [SHA[1]] }));
  const c = F.leggiCicli(dirs);
  assert.deepStrictEqual([...c.keys()].sort(), ['o/app', 'o/y', 'o/z'], 'anche il file con BOM (PowerShell 5.1)');
  assert.deepStrictEqual(c.get('o/y').storia, [SHA[0]], 'gli identificativi si confrontano in minuscolo');
});

test('unisciCiclo: l\'ordine viene dalla storia dichiarata e le versioni mai eseguite sono lacune dichiarate', () => {
  const { dirs } = risultati(SHA, { 0: [T('t', 'fallito')], 1: [T('t', 'passato')], 3: [T('t', 'passato')] });
  const voci = dirs.map((d, k) => ({ campagna: path.basename(d), dirCampagna: d, nome: 'o__app', app: F.leggiApp(path.join(d, 'app', 'o__app')) }));
  const u = F.unisciCiclo(voci, SHA);
  assert.deepStrictEqual(u.app.versioni.map((v) => [v.sha, v.ordine]), [[SHA[0], 0], [SHA[1], 1], [SHA[3], 3]]);
  assert.strictEqual(u.app.esito.storico.considerate, 4);
  assert.strictEqual(u.app.esito.storico.complete, 2);
  assert.strictEqual(u.app.esito.storico.bloccate, 2);
  assert.deepStrictEqual(u.app.esito.storico.versioni.map((v) => v.ordine), [2, 4]);
  assert.ok(u.app.esito.baseline && u.app.esito.baseline.sha === SHA[0]);
  assert.strictEqual(u.app.esito.ciclo.versioniEseguite, 3);
});

test('raccogliApplicazioni: con piu campagne unisce il ciclo in una sola applicazione; con una campagna sola no', () => {
  const { dirs } = risultati(SHA, { 0: [T('t', 'fallito')], 1: [T('t', 'passato')], 2: [T('t', 'passato')] });
  const r = F.raccogliApplicazioni(dirs, { escludiCasi: true });
  assert.strictEqual(r.risultati.length, 1);
  assert.strictEqual(r.risultati[0].app.versioni.length, 3);
  assert.strictEqual(r.cicliUniti.length, 1);
  assert.match(r.fonti[0].campagna, /ciclo \(3 campagne\)/);
  const una = F.raccogliApplicazioni([dirs[0]], { escludiCasi: false });
  assert.strictEqual(una.risultati[0].app.versioni.length, 1, 'una campagna sola: nessuna unione, nessuna lacuna inventata');
  assert.strictEqual(una.cicliUniti.length, 0);
});

test('senza file di ciclo resta la regola di una campagna per applicazione', () => {
  const { dirs } = risultati(null, { 0: [T('t', 'fallito')], 1: [T('t', 'passato')] });
  const r = F.raccogliApplicazioni(dirs, { escludiCasi: true });
  assert.strictEqual(r.risultati.length, 1);
  assert.strictEqual(r.risultati[0].app.versioni.length, 1);
  assert.deepStrictEqual(r.cicliUniti, []);
});

test('finestre sulla storia unita: transizione, lacuna e blocco non interpolato', () => {
  // t passa nelle versioni 3 e 1, fallisce nella 0; la 2 non e stata eseguita (lacuna fra 3 e 1); u fallisce sempre; v passa sempre
  const { dirs } = risultati(SHA, {
    0: [T('t', 'fallito'), T('u', 'fallito'), T('v', 'passato')],
    1: [T('t', 'passato'), T('u', 'fallito'), T('v', 'passato')],
    3: [T('t', 'passato'), T('u', 'fallito'), T('v', 'passato')],
  });
  const { risultati: ris } = F.raccogliApplicazioni(dirs, { escludiCasi: true });
  const a = F.analizzaApp(ris[0].app);
  const f = (id) => a.finestre.find((x) => x.test === id);
  assert.strictEqual(f('t').classe, 'passa_poi_fallisce');
  assert.strictEqual(f('t').osservazioni, 3);
  assert.strictEqual(f('u').classe, 'fallito_dall_inizio');
  assert.strictEqual(f('v').classe, 'sempre_passante');
  assert.strictEqual(a.sintesi.versioniConsiderate, 4);
  // la transizione e fra le versioni 1 e 0 (adiacenti, nessuna lacuna in mezzo); la lacuna (versione 2) sta dentro la finestra, fra 3 e 1
  assert.strictEqual(f('t').primaTransizione.adiacente, true);
  assert.strictEqual(f('t').primaTransizione.versioniBloccateTra, 0);
  assert.strictEqual(f('t').versioniBloccateDentro, 1, 'la versione 2 non eseguita e una lacuna dichiarata, non un esito interpolato');
});

test('CLI finestre --tutte: stampa il ciclo unito e scrive i risultati', () => {
  const { radice } = risultati(SHA, { 0: [T('t', 'passato')], 1: [T('t', 'passato')], 2: [T('t', 'passato')] });
  const righe = [];
  const orig = console.log;
  console.log = (...x) => righe.push(x.join(' '));
  let codice;
  try {
    codice = eseguiFinestre(['--tutte', radice]);
  } finally {
    console.log = orig;
  }
  assert.strictEqual(codice, 0);
  assert.ok(righe.some((r) => /Ciclo unito: o\/app, 3 versioni eseguite su 5 dichiarate/.test(r)), righe.join('\n'));
  const out = fs.readdirSync(radice).find((d) => d.startsWith('finestre-aggregate-'));
  assert.ok(out, 'cartella dei risultati aggregati');
  const csv = fs.readFileSync(path.join(radice, out, 'finestre.csv'), 'utf8');
  assert.match(csv, /sempre_passante/);
});

test('inizioCampagna: legge l\'ora UTC dal nome della cartella', () => {
  assert.strictEqual(F.inizioCampagna('replay-20261115-111433'), Date.parse('2026-11-15T11:14:33Z'));
  assert.strictEqual(F.inizioCampagna('facile-20260101-000000'), Date.parse('2026-01-01T00:00:00Z'));
  assert.strictEqual(F.inizioCampagna('prova'), null);
  assert.strictEqual(F.inizioCampagna('replay-20261399-999999'), null, 'data impossibile');
});

test('un ciclo con creatoUtc non unisce le campagne iniziate prima (ciclo precedente, altra configurazione)', () => {
  // Le campagne di campagna() si chiamano replay-20261115-100000, -100001, -100002 (ordine di esecuzione); il ciclo nuovo e iniziato alle 10:00:01 UTC
  const { radice, dirs } = risultati(SHA, { 0: [T('t', 'fallito')], 1: [T('t', 'passato')], 2: [T('t', 'passato')] });
  assert.deepStrictEqual(dirs.map((d) => path.basename(d)), ['replay-20261115-100000', 'replay-20261115-100001', 'replay-20261115-100002']);
  scrivi(path.join(radice, 'cicli', 'o__app.json'), { progetto: 'o/app', repo: 'o/app', creatoUtc: '2026-11-15T10:00:01Z', storia: SHA });
  const r = F.raccogliApplicazioni(dirs, { escludiCasi: true });
  assert.strictEqual(r.risultati[0].app.versioni.length, 2, 'la campagna delle 10:00:00 e di un ciclo precedente');
  assert.deepStrictEqual(r.risultati[0].app.versioni.map((v) => v.sha), [SHA[1], SHA[2]]);
  assert.strictEqual(r.cicliUniti[0].campagneIgnorate, 1);
  // "Altre campagne": le campagne del ciclo e quelle ignorate non sono "altre"; si riporta solo quante sono state ignorate
  assert.deepStrictEqual(r.fonti[0].altre, [], 'nessuna altra campagna fuori dal ciclo');
  assert.strictEqual(r.fonti[0].campagneIgnorate, 1);
  // senza creatoUtc (cicli della 1.1.0) o con un valore illeggibile si uniscono tutte
  scrivi(path.join(radice, 'cicli', 'o__app.json'), { progetto: 'o/app', repo: 'o/app', creatoUtc: 'non una data', storia: SHA });
  assert.strictEqual(F.raccogliApplicazioni(dirs, { escludiCasi: true }).risultati[0].app.versioni.length, 3);
  scrivi(path.join(radice, 'cicli', 'o__app.json'), { progetto: 'o/app', repo: 'o/app', storia: SHA });
  const senza = F.raccogliApplicazioni(dirs, { escludiCasi: true });
  assert.strictEqual(senza.risultati[0].app.versioni.length, 3);
  assert.deepStrictEqual(senza.fonti[0].altre, [], 'le tre campagne sono del ciclo: nessuna e "altra"');
  assert.strictEqual(senza.fonti[0].campagneIgnorate, 0);
});

test('riepilogo: la colonna "Altre campagne" di un ciclo non elenca le campagne del ciclo e dice quante precedenti sono ignorate', () => {
  const { radice } = risultati(SHA, { 0: [T('t', 'fallito')], 1: [T('t', 'passato')], 2: [T('t', 'passato')] });
  scrivi(path.join(radice, 'cicli', 'o__app.json'), { progetto: 'o/app', repo: 'o/app', creatoUtc: '2026-11-15T10:00:01Z', storia: SHA });
  const orig = console.log;
  console.log = () => {};
  try { assert.strictEqual(eseguiFinestre(['--tutte', radice]), 0); } finally { console.log = orig; }
  const out = fs.readdirSync(radice).find((d) => d.startsWith('finestre-aggregate-'));
  const md = fs.readFileSync(path.join(radice, out, 'riepilogo-finestre.md'), 'utf8');
  const riga = md.split('\n').find((r) => r.startsWith('| o/app |') && r.includes('ciclo ('));
  assert.ok(riga, 'riga della fonte di o/app');
  assert.ok(!/replay-20261115-10000\d \(/.test(riga.split('|')[4]), `la colonna delle altre campagne non elenca le campagne del ciclo: ${riga}`);
  assert.match(riga, /1 campagne precedenti al ciclo ignorate/);
});

// Lo script PowerShell non si esegue qui (niente PowerShell ne Docker nell'ambiente di sviluppo): controlli di testo e di struttura.
test('Ciclo-Compose.ps1: struttura, parametri e chiamate attese (non eseguito in sviluppo)', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'strumenti', 'Ciclo-Compose.ps1'), 'utf8');
  for (const p of ['$Repo', '$Commit', '$Servizio', '$Porta', '$FileCompose', '$Versioni', '$Escludi', '$AttesaMin', '$BuildMin', '$MaxFalliti', '$Riprendi', '$Cartella', '$Tocca', '$Ambiente']) assert.ok(t.includes(`[`) && t.includes(p), `parametro ${p}`);
  assert.match(t, /\[string\[\]\]\$Tocca = @\(\)/, '-Tocca: nessun filtro per percorso se non indicato');
  assert.match(t, /\$inclusi = if \(\$Tocca\.Count\) \{ \$Tocca \} else \{ @\('\.'\) \}/, 'i commit si scelgono fra quelli che toccano i percorsi indicati');
  assert.match(t, /Ambiente = @\(\$Ambiente \| ForEach-Object \{ \$_ -split ',' \}/, '-Ambiente accetta anche un elenco separato da virgole');
  assert.match(t, /NOME=VALORE/, 'le variabili d\'ambiente si controllano');
  assert.match(t, /e2ereplay-override\.yml/, 'file di override del Compose');
  assert.match(t, /\$opzCompose \+= @\('-f', \$override\)/);
  assert.ok(!/compose -f \$FileCompose/.test(t), 'tutte le chiamate a Compose usano le stesse opzioni (anche l\'override)');
  assert.ok((t.match(/docker compose @opzCompose -p \$progetto/g) || []).length >= 5);
  assert.match(t, /creatoUtc/, 'l\'inizio del ciclo va nel file di ciclo');
  assert.ok(!/\$prima\s*=.*ConvertFrom-Json/.test(t), 'creatoUtc si legge come testo: ConvertFrom-Json di PowerShell 7 converte le date');
  assert.match(t, /log --first-parent --format=%H -n \$Versioni "\$Commit\^"/, 'storia first-parent prima del commit del dataset');
  assert.match(t, /esegui -Solo "\$Repo@\$sha" -Versioni 0 -Classi 'facile,da_provare,escluso' -Rete "container:\$id" -NonAprire/, 'una campagna per versione con la rete del servizio');
  assert.match(t, /'up', '-d', '--build', '--force-recreate', \$Servizio/);
  assert.match(t, /down -v --remove-orphans/);
  assert.match(t, /UTF8Encoding\(\$false\)/, 'il file di ciclo si scrive senza BOM');
  assert.match(t, /cicli/, 'la storia dichiarata va in risultati\\cicli');
  assert.ok(!/[^\x00-\x7f]/.test(t), 'ASCII puro');
  // parentesi bilanciate (controllo grossolano, ignora stringhe e commenti)
  const senza = t.replace(/<#[\s\S]*?#>/g, '').replace(/'[^'\n]*'/g, "''").replace(/"[^"\n]*"/g, '""').replace(/#.*$/gm, '');
  for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.strictEqual(senza.split(a).length, senza.split(b).length, `${a}${b} bilanciate`);
});
