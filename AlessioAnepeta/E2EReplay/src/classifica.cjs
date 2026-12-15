'use strict';
// Classificazione statica di un candidato, senza clonare né installare nulla.
// Funzione pura: riceve l'elenco dei percorsi dell'albero Git e una funzione per leggere singoli file.
//
// Classi:
//   facile      setup uniforme riconosciuto, nessun rischio rilevato
//   da_provare  setup riconosciuto ma con almeno un rischio dichiarato (viene provato dopo i facili)
//   escluso     almeno un blocco certo: non viene tentato, il motivo resta nel report
const { posix: P } = require('node:path');

const RE_CONFIG = /(^|\/)playwright[^/]*\.config\.[cm]?[jt]s$/;
const RE_ESCLUDI = /(^|\/)(node_modules|fixtures?|__fixtures__|examples?|templates?|docs?|samples?|test-?data)\//i;
const RE_LOCALE = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i;
const RE_COMANDO_NON_NODE = /(^|[\s;&|(/])(docker(-compose)?|python3?|pip3?|poetry|uvicorn|gunicorn|flask|django-admin|manage\.py|java|gradle|gradlew|mvn|mvnw|go\s+run|cargo|dotnet|php|composer|artisan|bundle|bundler|rails|rake|ruby|make|jupyter|nbmerge-web|wp-env|supabase|vagrant|kubectl|terraform|tilt)(\s|$)/i;
const LOCK = [
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['yarn.lock', 'yarn'],
  ['pnpm-lock.yaml', 'pnpm'],
];
const NATIVI = ['canvas', 'node-gyp', 'node-sass', 'bcrypt', 'sqlite3', 'better-sqlite3', 'sharp', 'grpc', 're2', 'pg-native', 'cpu-features'];
const DB = [
  ['sqlite', ['sqlite3', 'better-sqlite3', 'sqlite', 'sql.js']],
  ['postgresql', ['pg', 'postgres', 'pg-promise']],
  ['mysql', ['mysql', 'mysql2']],
  ['mongodb', ['mongodb', 'mongoose']],
  ['redis', ['redis', 'ioredis']],
];
const SCRIPT_AVVIO = ['start', 'dev', 'serve', 'preview'];

// Toglie i commenti JavaScript/TypeScript senza toccare stringhe, template ed espressioni regolari.
// (Una versione precedente usava due espressioni regolari e scambiava per commento il "/*" dentro una stringa glob come
// '**/*.spec.js': cancellava tutto fino al "*/" successivo, anche il blocco webServer.)
function senzaCommenti(testo) {
  const t = String(testo || '');
  let out = '';
  let i = 0;
  let ultimo = ''; // ultimo carattere significativo fuori da commenti e spazi: serve a distinguere "/" di divisione da inizio regex
  while (i < t.length) {
    const c = t[i];
    const n = t[i + 1];
    if (c === '/' && n === '/') {
      while (i < t.length && t[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      const fine = t.indexOf('*/', i + 2);
      i = fine === -1 ? t.length : fine + 2;
      out += ' ';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < t.length && t[j] !== c) {
        if (t[j] === '\\') j++;
        j++;
      }
      out += t.slice(i, j + 1);
      i = j + 1;
      ultimo = c;
      continue;
    }
    if (c === '/' && (ultimo === '' || '(,=:[!&|?{};+-*%<>~^'.includes(ultimo))) {
      // inizio di un'espressione regolare: si copia fino alla "/" di chiusura (le "/" dentro [...] o precedute da "\\" non chiudono)
      let j = i + 1;
      let classe = false;
      while (j < t.length && t[j] !== '\n') {
        if (t[j] === '\\') j++;
        else if (t[j] === '[') classe = true;
        else if (t[j] === ']') classe = false;
        else if (t[j] === '/' && !classe) break;
        j++;
      }
      if (j < t.length && t[j] === '/') {
        out += t.slice(i, j + 1);
        i = j + 1;
        ultimo = '/';
        continue;
      }
    }
    out += c;
    if (!/\s/.test(c)) ultimo = c;
    i++;
  }
  return out;
}

function leggiConfig(testo) {
  const t = senzaCommenti(testo);
  const comandi = [...t.matchAll(/\bcommand\s*:\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)].map((m) => m[2]);
  const urlChiave = [...t.matchAll(/\b(?:baseURL|url)\s*:\s*(['"`])(https?:\/\/[^'"`]+)\1/g)].map((m) => m[2]);
  const urlLiterali = [...t.matchAll(/https?:\/\/[^\s'"`)\],]+/g)].map((m) => m[0]);
  let porta = null;
  const pm = t.match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})/i) || t.match(/\bport\s*:\s*(\d{2,5})/);
  if (pm) porta = Number(pm[1]);
  const td = t.match(/\btestDir\s*:\s*(['"`])([^'"`]+)\1/);
  return { webServer: /\bwebServer\b/.test(t), comandi, urlChiave, urlLiterali, porta, testDir: td ? td[2] : null };
}

// Verifica approssimata di un intervallo engines.node rispetto al solo major in uso.
// Per i token che non riconosce concede il beneficio del dubbio.
function soddisfaMajor(intervallo, major) {
  if (!intervallo) return true;
  const alternative = String(intervallo).split('||');
  return alternative.some((alt) => {
    const token = alt.trim().replace(/\s+-\s+/g, ' - ').split(/\s+/).filter(Boolean);
    return token.every((tk) => {
      const m = tk.match(/^(>=|<=|>|<|\^|~|=)?v?(\d+)(?:\.[\dx*]+)*$/i);
      if (!m) return true;
      const op = m[1] || '=';
      const n = Number(m[2]);
      if (op === '>=') return major >= n;
      if (op === '>') return major > n;
      if (op === '<=') return major <= n;
      if (op === '<') return major < n;
      return major === n;
    });
  });
}

// Espande gli script npm richiamati da un comando (al massimo due livelli) per vedere gli strumenti realmente usati.
function espandiScript(cmd, scripts, livello = 0) {
  if (livello >= 2 || !scripts) return cmd;
  return String(cmd).replace(/\b(?:npm\s+run(?:-script)?|yarn(?:\s+run)?|pnpm(?:\s+run)?)\s+([\w:.-]+)/g, (m, nome) => (scripts[nome] ? `${m} ${espandiScript(scripts[nome], scripts, livello + 1)}` : m))
    .replace(/\bnpm\s+start\b/g, (m) => (scripts.start ? `${m} ${espandiScript(scripts.start, scripts, livello + 1)}` : m));
}

function antenati(dir) {
  const out = [];
  let d = dir;
  for (;;) {
    out.push(d);
    if (d === '') break;
    d = P.dirname(d) === '.' ? '' : P.dirname(d);
  }
  return out;
}
const unisci = (d, f) => (d ? `${d}/${f}` : f);

function leggiJson(leggi, percorso) {
  try {
    const t = leggi(percorso);
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
}

function coperto(dir, pkg) {
  const ws = Array.isArray(pkg?.workspaces) ? pkg.workspaces : pkg?.workspaces?.packages || [];
  return ws.some((p) => {
    const base = String(p).replace(/\/?\*+.*$/, '');
    return dir === p || (base && (dir === base || dir.startsWith(base + '/')));
  });
}

// Dockerfile e file Compose presenti nell'albero al commit (solo presenza: non dice se la ricetta avvia l'app utile ai test).
const RE_DOCKERFILE = /(^|\/)(Dockerfile(\.[\w-]+)?|[\w.-]+\.dockerfile)$/i;
const RE_DOCKER_CODICE = /\.(m?[jt]sx?|cjs|json|md|py|txt|ya?ml)$/i; // es. Dockerfile.ts o dockerfile.md non sono ricette
const RE_COMPOSE = /(^|\/)(docker-)?compose[^/]*\.ya?ml$/i;
const RE_DOCKER_IGNORA = /(^|\/)(node_modules|\.git|\.yarn|vendor)\//;
function rilevaDocker(files) {
  const util = files.filter((f) => !RE_DOCKER_IGNORA.test(f));
  return { dockerfile: util.filter((f) => RE_DOCKERFILE.test(f) && !RE_DOCKER_CODICE.test(f)).slice(0, 10), compose: util.filter((f) => RE_COMPOSE.test(f)).slice(0, 10) };
}

function classifica({ progetto, files, leggi, nodeMajor = 20, nodeMajors = null, scansionaTest = true, ricetta = null }) {
  const majorDisponibili = nodeMajors && nodeMajors.length ? nodeMajors : [nodeMajor];
  const elenco = new Set(files);
  const motivi = []; // {codice, tipo: blocco|rischio|info, dettaglio}
  const aggiungi = (tipo, codice, dettaglio = '') => motivi.push({ tipo, codice, dettaglio });
  const risultato = (extra = {}) => {
    const blocchi = motivi.filter((m) => m.tipo === 'blocco');
    const rischi = motivi.filter((m) => m.tipo === 'rischio');
    const classe = blocchi.length ? 'escluso' : rischi.length ? 'da_provare' : 'facile';
    return { progetto, classe, punteggio: blocchi.length ? 0 : punteggio(extra.piano, rischi.length, extra.info), motivi, docker: rilevaDocker(files), ...extra };
  };

  // 1. Configurazione Playwright: una sola, non dentro cartelle di esempio o fixture.
  let configs;
  if (ricetta?.config) {
    // La ricetta indica la configurazione: vale anche dentro examples/ o tra piu configurazioni.
    if (!elenco.has(ricetta.config)) {
      aggiungi('blocco', 'ricetta_config_non_trovata', `la ricetta indica ${ricetta.config}, assente al commit`);
      return risultato();
    }
    configs = [ricetta.config];
    aggiungi('rischio', 'ricetta', `configurazione scelta dalla ricetta: ${ricetta.config}`);
  } else {
    configs = files.filter((f) => RE_CONFIG.test(f) && !RE_ESCLUDI.test(f));
  }
  if (!configs.length) {
    aggiungi('blocco', 'config_assente', 'nessun playwright.config nell\'albero al commit');
    return risultato();
  }
  const profondita = (f) => f.split('/').length;
  const minima = Math.min(...configs.map(profondita));
  const prime = configs.filter((f) => profondita(f) === minima).sort();
  if (prime.length > 1) {
    aggiungi('blocco', 'config_ambigua', `${prime.length} configurazioni alla stessa profondita: ${prime.slice(0, 3).join(', ')}`);
    return risultato();
  }
  const config = prime[0];
  if (configs.length > 1) aggiungi('rischio', 'piu_config', `${configs.length} configurazioni; scelta la piu superficiale`);
  const dirConfig = P.dirname(config) === '.' ? '' : P.dirname(config);
  const cfg = leggiConfig(leggi(config));

  // 2. Dove si installa: la cartella con il lockfile piu vicina alla configurazione.
  const catena = antenati(dirConfig);
  const dirPkg = catena.find((d) => elenco.has(unisci(d, 'package.json')));
  if (dirPkg === undefined) {
    aggiungi('blocco', 'package_json_assente', 'nessun package.json sopra la configurazione');
    return risultato();
  }
  let dirLock;
  let lock;
  let gestore;
  for (const d of catena) {
    const trovato = LOCK.find(([nome]) => elenco.has(unisci(d, nome)));
    if (trovato) {
      dirLock = d;
      [lock, gestore] = trovato;
      break;
    }
  }
  if (dirLock === undefined) {
    aggiungi('blocco', 'lockfile_assente', 'senza lockfile le versioni delle dipendenze non sono riproducibili');
    return risultato();
  }
  const pkgLock = leggiJson(leggi, unisci(dirLock, 'package.json'));
  const pkgPrima = dirPkg === dirLock ? pkgLock : leggiJson(leggi, unisci(dirPkg, 'package.json'));
  const pkgRadice = leggiJson(leggi, 'package.json');
  const dichiarato = String(pkgLock?.packageManager || '');
  // Un .yarnrc.yml puo solo fissare Yarn Classic ("yarnPath: .yarn/releases/yarn-1.22.x.js"): non e Yarn moderno (caso ng-bootstrap).
  const fileRc = elenco.has(unisci(dirLock, '.yarnrc.yml')) ? unisci(dirLock, '.yarnrc.yml') : elenco.has('.yarnrc.yml') ? '.yarnrc.yml' : null;
  const rcClassico = fileRc !== null && /yarnPath\s*:\s*\S*yarn-1\.\d+/.test(leggi(fileRc) || '');
  if (gestore === 'yarn' && ((fileRc !== null && !rcClassico) || /^yarn@[2-9]/.test(dichiarato))) {
    if (ricetta?.installazione) {
      aggiungi('rischio', 'ricetta', 'Yarn moderno: installazione indicata dalla ricetta');
    } else {
      aggiungi('blocco', 'yarn_moderno', 'Yarn 2+ non supportato: serve la procedura dedicata');
      return risultato();
    }
  }
  const pnpmMajor = gestore === 'pnpm' ? (dichiarato.match(/^pnpm@(\d+)/) || [])[1] || null : null;

  // 3. Dipendenze e caratteristiche del pacchetto.
  const dip = { ...(pkgPrima?.dependencies || {}), ...(pkgPrima?.devDependencies || {}), ...(pkgLock?.dependencies || {}), ...(pkgLock?.devDependencies || {}) };
  const numDip = Object.keys({ ...(pkgLock?.dependencies || {}), ...(pkgLock?.devDependencies || {}) }).length;
  const info = {
    dipendenze: numDip,
    nativi: NATIVI.filter((n) => dip[n]),
    database: DB.filter(([, nomi]) => nomi.some((n) => dip[n])).map(([k]) => k),
    dbNota: 'dichiarato in package.json; uso effettivo non verificato',
  };
  // Electron blocca solo se e usato dai test o dall'avvio: molte app web hanno anche una versione desktop.
  if (/_electron/.test(leggi(config) || '')) {
    aggiungi('blocco', 'desktop_electron', 'la configurazione usa Electron: applicazione desktop, non web');
    return risultato({ info });
  }
  if (dip.electron) aggiungi('info', 'dipendenza_electron', 'esiste anche una versione desktop; i test vanno verificati sul web');

  // WordPress: l'ambiente di prova ufficiale (wp-env) richiede Docker e PHP, non e una semplice app Node.
  if (elenco.has('.wp-env.json') || elenco.has(unisci(dirLock, '.wp-env.json')) || dip['@wordpress/env']) {
    aggiungi('blocco', 'wordpress_wp_env', 'plugin o tema WordPress: i test usano wp-env (Docker e PHP)');
    return risultato({ info });
  }

  // 4. Monorepo e workspace: non bloccano, ma l'installazione e piu pesante e puo servire una build interna.
  const ws =
    pkgLock?.workspaces ||
    (dirLock !== '' && coperto(dirLock, pkgRadice)) ||
    elenco.has('pnpm-workspace.yaml') ||
    (dirLock === '' && ['lerna.json', 'nx.json', 'turbo.json', 'rush.json'].some((f) => elenco.has(f)));
  if (ws) aggiungi('rischio', 'monorepo_workspace', 'workspace o strumento di monorepo: build interne possibili');
  if (dirPkg !== dirLock) aggiungi('rischio', 'lock_in_cartella_superiore', `package.json in "${dirPkg || '.'}", lockfile in "${dirLock || '.'}"`);

  // 5. Destinazione: i test devono parlare con un'app locale.
  const remotoChiave = cfg.urlChiave.filter((u) => !RE_LOCALE.test(u));
  if (remotoChiave.length) {
    aggiungi('blocco', 'destinazione_remota', `baseURL o url remoto nella configurazione: ${remotoChiave[0]}`);
    return risultato({ info });
  }
  if (cfg.urlLiterali.some((u) => !RE_LOCALE.test(u))) aggiungi('rischio', 'url_remoto_nel_config', 'URL non locale citato nella configurazione');

  // Piano senza avvio dell'app da parte dello strumento (1.2.10): per i candidati bloccati solo perche l'app non parte con "npm start" o con un webServer
  // di Node, il piano di installazione e di esecuzione dei test esiste lo stesso. Serve quando l'app la fornisce Docker (-Rete container:...): la classe resta
  // "escluso" (di norma non si tenta), ma con -Classi ...,escluso il motore sa dove installare e cosa lanciare invece di fermarsi su un piano mancante.
  const pianoSenzaAvvio = (avvio, comandi) => ({
    config,
    dirConfig,
    dirInstallazione: dirLock,
    dirPackage: dirPkg,
    gestore,
    lockfile: unisci(dirLock, lock),
    pnpmMajor,
    avvio,
    comandiWebServer: comandi,
    scriptAvvio: null,
    porta: cfg.porta,
    testDir: cfg.testDir,
    buildPrima: null,
    engineNode: pkgLock?.engines?.node || pkgRadice?.engines?.node || null,
  });

  // 6. Come parte l'app.
  const scripts = pkgPrima?.scripts || pkgLock?.scripts || {};
  const scriptAvvio = SCRIPT_AVVIO.find((s) => scripts[s]) || null;
  let avvio = null;
  if (cfg.webServer) {
    avvio = 'webServer';
    const strano = cfg.comandi.find((c) => RE_COMANDO_NON_NODE.test(espandiScript(c, scripts)));
    if (strano) {
      aggiungi('blocco', 'comando_non_node', `webServer richiede uno strumento esterno: ${strano.slice(0, 80)}`);
      return risultato({ info, piano: pianoSenzaAvvio('webServer', cfg.comandi) });
    }
    if (cfg.comandi.some((c) => /\.sh\b|(^|\s)(rm|cp|mv|export)\s/.test(c))) aggiungi('rischio', 'script_unix', 'il comando di avvio usa sintassi Unix (rilevante su Windows)');
  } else if (scriptAvvio && cfg.porta) {
    avvio = 'npm_start';
    if (scriptAvvio !== 'start') aggiungi('rischio', 'avvio_non_standard', `si usa lo script "${scriptAvvio}" al posto di start`);
  } else {
    aggiungi('blocco', 'app_non_avviabile_da_qui', 'nessun webServer e nessuno script di avvio con porta nota: l\'app e probabilmente altrove');
    return risultato({ info, piano: pianoSenzaAvvio(null, []) });
  }

  const comandiAvvio = avvio === 'webServer' ? cfg.comandi : [scripts[scriptAvvio] || ''];
  if (comandiAvvio.some((c) => /(^|[\s;&|(/])electron(-forge|-vite)?(\s|$)/.test(espandiScript(c, scripts)))) {
    aggiungi('blocco', 'desktop_electron', "il comando di avvio lancia Electron");
    return risultato({ info });
  }

  // Nota (non cambia la classe): script con sintassi Unix. Nel contenitore Linux girano sotto bash, senza ripieghi.
  const corpiScript = [scripts.prepare, scripts.preinstall, scripts.postinstall, ...comandiAvvio.map((x) => espandiScript(x, scripts))].filter(Boolean).join(' ; ');
  if (/(^|[;&|\s])bash\s|\.sh\b|(^|[;&|(]\s*|\s)[A-Z][A-Z0-9_]{2,}=\S+\s+\w|\brm\s+-|\bexport\s/.test(corpiScript)) {
    aggiungi('info', 'script_unix', 'script npm con sintassi Unix (nel contenitore Linux non crea problemi)');
  }

  // 6b. Un dev server che fa da proxy verso un'API indica un backend da avviare a parte.
  const cartellaApp = dirPkg;
  const confServer = ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.mts', 'vue.config.js', 'webpack.config.js', 'webpack.dev.js', 'webpack.config.ts']
    .map((f) => unisci(cartellaApp, f)).filter((f) => elenco.has(f));
  const haProxy = confServer.some((f) => /\bproxy\s*:/.test(senzaCommenti(leggi(f) || ''))) || Boolean(pkgPrima?.proxy);
  if (haProxy) aggiungi('rischio', 'proxy_verso_backend', 'il dev server inoltra richieste a un\'API: probabile backend da avviare');

  // 7. Test che navigano direttamente su siti esterni (caso PWABuilder).
  if (scansionaTest) {
    const base = unisci(dirConfig, cfg.testDir ? P.normalize(cfg.testDir).replace(/^\.\/?/, '') : '');
    const testFile = files.filter((f) => (base === '' || f.startsWith(base.replace(/\/$/, '') + '/')) && /\.(spec|test)\.[cm]?[jt]sx?$/.test(f) && !RE_ESCLUDI.test(f)).sort().slice(0, 20);
    let esterni = 0;
    for (const f of testFile) {
      const t = leggi(f);
      if (!t) continue;
      esterni += (t.match(/\.goto\(\s*['"`]https?:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)/g) || []).length;
      // Caso comune: const url = 'https://sito-esterno'; ... page.goto(url)
      for (const m of t.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*['"`]https?:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[^'"`]+/g)) {
        esterni += (t.match(new RegExp('\\.goto\\(\\s*' + m[1] + '\\b', 'g')) || []).length;
      }
    }
    if (esterni) aggiungi('rischio', 'url_remoto_nei_test', `${esterni} navigazioni verso siti non locali nei primi file di test`);
  }

  // 8. Altri rischi.
  const richiesto = pkgLock?.engines?.node || pkgRadice?.engines?.node;
  if (richiesto && !majorDisponibili.some((m) => soddisfaMajor(richiesto, m))) aggiungi('rischio', 'node_non_compatibile', `engines.node ${richiesto}, Node disponibili: ${majorDisponibili.join(', ')}`);
  if (numDip > 150) aggiungi('rischio', 'molte_dipendenze', `${numDip} dipendenze dirette: installazione lunga`);

  // Server che servono un risultato di build (vite preview, next start, serve dist): serve eseguire prima "build".
  const testoAvvio = comandiAvvio.map((c) => espandiScript(c, scripts)).join(' ; ');
  const serveBuild = /\bvite\s+preview\b|\bnext\s+start\b|\b(npm|yarn|pnpm)\s+(run\s+)?preview\b|\b(http-server|serve)\b[^;&|]*\b(dist|build|out)\b/.test(testoAvvio) && !/\bbuild\b/.test(testoAvvio);
  const buildPrima = serveBuild && Boolean(scripts.build);
  const piano = {
    config,
    dirConfig,
    dirInstallazione: dirLock,
    dirPackage: dirPkg,
    gestore,
    lockfile: unisci(dirLock, lock),
    pnpmMajor,
    avvio,
    comandiWebServer: cfg.comandi,
    scriptAvvio,
    porta: cfg.porta,
    testDir: cfg.testDir,
    buildPrima: buildPrima ? 'build' : null,
    engineNode: richiesto || null,
  };
  return risultato({ piano, info });
}

function punteggio(piano, nRischi, info) {
  if (!piano) return 0;
  let p = 60;
  p += piano.avvio === 'webServer' ? 15 : 5;
  p += { npm: 10, yarn: 5, pnpm: 3 }[piano.gestore] || 0;
  const n = info?.dipendenze ?? 0;
  p += n <= 30 ? 10 : n <= 80 ? 5 : 0;
  if (info?.database?.includes('sqlite')) p += 5; // indicazione del professore: DB senza servizio separato
  if (info?.nativi?.length) p -= 5;
  p -= 8 * nRischi;
  return Math.max(0, Math.min(100, p));
}

const ORDINE_CLASSI = { facile: 0, da_provare: 1, escluso: 2, non_valutato: 3 };
function ordina(lista) {
  return [...lista].sort(
    (a, b) =>
      ORDINE_CLASSI[a.classe] - ORDINE_CLASSI[b.classe] ||
      b.punteggio - a.punteggio ||
      a.progetto.localeCompare(b.progetto),
  );
}

module.exports = { classifica, ordina, leggiConfig, soddisfaMajor, senzaCommenti, RE_LOCALE, rilevaDocker };
