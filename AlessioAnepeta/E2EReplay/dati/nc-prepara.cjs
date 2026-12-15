'use strict';
// Prepara Nextcloud per i test di pulsejet/memories. La lancia la ricetta di pulsejet/memories, per ogni versione, dopo la compilazione
// dell'app (cartella di lavoro: la radice del repository di memories). Ripete i passi di scripts/ci-test.sh del progetto (la sua CI con SQLite):
//  1. scarica la release di Nextcloud (28.0.3, quella della CI del progetto al commit del dataset: stable28) in una cartella di appoggio
//     (una volta sola per contenitore) e la decomprime da zero;
//  2. php occ maintenance:install, con SQLite e l'utente admin / password che i test usano per entrare;
//  3. disattiva le app che la CI disattiva per velocita e quelle che la release include e il checkout di git del server, usato dalla CI,
//     non ha (tra queste firstrunwizard: senza disattivarla compare una finestra di benvenuto che copre la pagina e i test falliscono);
//  4. collega la cartella del repository come app memories, la attiva con --force e lancia maintenance:repair;
//  5. copia le foto di prova del progetto (memories-assets) nei file dell'utente admin, le scansiona e le indicizza con memories:index;
//  6. salva lo stato (cartella data con il database SQLite, e config.php) in <base>/pristine: dati/nc-avvio.cjs lo ripristina prima di ogni
//     esecuzione dei test.
// Differenza dichiarata rispetto alla CI: il server e la release (zip) e non il checkout git di stable28 con i sottomoduli; le app in piu della
// release sono disattivate (viewer non si puo disattivare). Non usa pacchetti esterni.
// Cartella di Nextcloud: <cartella del repository>/../nextcloud, cioe accanto al repository nella cartella di lavoro dell'applicazione. Nel
// contenitore e nel volume Docker "e2ereplay-lavoro", che resta tra un'esecuzione e l'altra: la release e le foto si scaricano una volta sola.
// Uso: node nc-prepara.cjs [cartella]   (cartella o variabile NC_BASE per cambiarla; NC_VERSION, predefinita 28.0.3, per il server)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repo = process.cwd();
const base = process.argv[2] || process.env.NC_BASE || path.join(path.dirname(repo), 'nextcloud');
const versione = process.env.NC_VERSION || '28.0.3';
const cache = path.join(base, 'cache');
const nc = path.join(base, 'nc');
const pristine = path.join(base, 'pristine');
const urlServer = `https://download.nextcloud.com/server/releases/nextcloud-${versione}.zip`;
const urlFoto = 'https://raw.githubusercontent.com/pulsejet/memories-assets/main/Files.zip';

function esegui(cmd, args, opz = {}) {
  console.log(`[e2ereplay] nc-prepara: ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opz });
  if (r.status !== 0 && !opz.tollera) {
    console.error(`[e2ereplay] nc-prepara: "${cmd} ${args.join(' ')}" e finito con ${r.status === null ? 'un segnale' : r.status}`);
    process.exit(1);
  }
  return r.status;
}
const occ = (...args) => esegui('php', ['occ', ...args], { cwd: nc });
const occTollerante = (...args) => esegui('php', ['occ', ...args], { cwd: nc, tollera: true });

function scarica(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  esegui('curl', ['-fsSL', '--retry', '3', '-o', file + '.parziale', url]);
  fs.renameSync(file + '.parziale', file);
}

if (!fs.existsSync(path.join(repo, 'appinfo', 'info.xml')) || !fs.existsSync(path.join(repo, 'js'))) {
  console.error(`[e2ereplay] nc-prepara: ${repo} non sembra il repository di memories compilato (manca appinfo/info.xml o js/)`);
  process.exit(1);
}

// 1. server
const zipServer = path.join(cache, `nextcloud-${versione}.zip`);
scarica(urlServer, zipServer);
fs.rmSync(nc, { recursive: true, force: true });
fs.rmSync(pristine, { recursive: true, force: true });
fs.rmSync(path.join(base, 'tmp'), { recursive: true, force: true });
fs.mkdirSync(path.join(base, 'tmp'), { recursive: true });
esegui('unzip', ['-q', zipServer, '-d', path.join(base, 'tmp')]);
fs.renameSync(path.join(base, 'tmp', 'nextcloud'), nc);
fs.rmSync(path.join(base, 'tmp'), { recursive: true, force: true });

// 2. installazione con SQLite (senza --database: il predefinito)
fs.mkdirSync(path.join(nc, 'data'), { recursive: true });
occ('maintenance:install', '--admin-user', 'admin', '--admin-pass', 'password');

// 3. app disattivate
const comeLaCI = ['comments', 'contactsinteraction', 'dashboard', 'weather_status', 'user_status', 'updatenotification', 'systemtags', 'files_sharing'];
const soloNellaRelease = ['activity', 'circles', 'files_pdfviewer', 'firstrunwizard', 'logreader', 'nextcloud_announcements', 'notifications',
  'password_policy', 'photos', 'privacy', 'recommendations', 'related_resources', 'serverinfo', 'support', 'survey_client', 'text'];
for (const a of comeLaCI) occ('app:disable', a);
for (const a of soloNellaRelease) occTollerante('app:disable', a);

// 4. l'app: il repository stesso, collegato (la build e in js/)
fs.rmSync(path.join(nc, 'apps', 'memories'), { recursive: true, force: true });
fs.symlinkSync(repo, path.join(nc, 'apps', 'memories'));
occ('app:enable', '--force', 'memories');
occ('maintenance:repair');
occ('config:system:set', '--type', 'bool', '--value', 'true', 'debug');

// 5. foto di prova
const zipFoto = path.join(cache, 'Files.zip');
scarica(urlFoto, zipFoto);
esegui('unzip', ['-qq', '-o', zipFoto, '-d', path.join(nc, 'data', 'admin', 'files')]);
occ('files:scan', '--all');
occ('memories:index');
occ('user:setting', 'admin', 'memories', 'timelinePath', '/Photos');

// 6. stato di partenza dei test
fs.mkdirSync(pristine, { recursive: true });
esegui('cp', ['-a', path.join(nc, 'data'), path.join(pristine, 'data')]);
fs.copyFileSync(path.join(nc, 'config', 'config.php'), path.join(pristine, 'config.php'));
console.log(`[e2ereplay] nc-prepara: Nextcloud ${versione} pronto in ${nc}; stato salvato in ${pristine}`);
