# E2EReplay

Riesegue i test end-to-end (Playwright) di un'applicazione su una serie di versioni storiche (commit) e misura se continuano a passare quando il file del test non cambia.
Gira dentro Docker: non installa nulla sul PC oltre a Docker Desktop.

## Avvio in tre passi
1. **Estrai** lo ZIP in una cartella senza virgole (per esempio `C:\E2EReplay`): tasto destro, *Estrai tutto*.
2. Serve **Docker Desktop** (motore Linux) e una connessione a internet. Se e spento lo avvia E2EReplay.
3. **Doppio clic su `E2EReplay.cmd`** e scegli *1) Prova rapida*. La prima volta costruisce l'immagine Docker (5-15 minuti), poi scarica browser e dipendenze dell'applicazione di prova.

Alla fine si apre la pagina `riepilogo-finestre.html` con i risultati. Se Windows blocca il file scaricato: tasto destro sullo ZIP, *Proprieta*, *Sblocca*, poi estrai.

## Cosa fa una campagna
Per ogni applicazione: clona il repository, esegue i test sul commit del dataset E2EGit (*baseline*), poi su fino a 20 versioni precedenti che toccano la cartella dell'applicazione.
Una *finestra* e una serie di versioni consecutive in cui il file di un test e identico; per ogni finestra dice se il test passa sempre, passa e poi fallisce, o fallisce fin dall'inizio.
I fallimenti si ripetono (5 volte) per distinguere test instabili da rotture. Protocollo e limiti: `PROTOCOLLO.md`.

## Comandi (PowerShell nella cartella estratta, oppure `E2EReplay.cmd <comando>`)
| Comando | Cosa fa |
| --- | --- |
| `.\E2EReplay.ps1` | menu guidato |
| `.\E2EReplay.ps1 prova` | prova rapida: killedbygoogle (2 test), 3 versioni storiche |
| `.\E2EReplay.ps1 campagna` | le applicazioni del catalogo (`dati\applicazioni_eseguibili.json`): esegue, ripete i fallimenti, prepara il riepilogo (molte ore) |
| `.\E2EReplay.ps1 campagna -Solo 'quilljs/quill','arnog/mathlive' -Versioni 5` | applicazioni a scelta (`owner/repo`; fuori dal dataset serve `owner/repo@commit`) |
| `.\E2EReplay.ps1 campagna -Riprendi` | riprende l'ultima campagna interrotta, saltando le applicazioni concluse |
| `.\E2EReplay.ps1 finestre -Campagna ultima` | riepilogo di una campagna (`ultima`, il nome della cartella, oppure `tutte` per uno unico) |
| `.\E2EReplay.ps1 ripeti -Campagna ultima -Cosa iniziali -Volte 5` | ripete i fallimenti (`transizioni`, `iniziali`, `baseline`, `tutti`) |
| `.\E2EReplay.ps1 esegui -Solo 'arnog/mathlive' -Workers 4` | sonda a quattro worker: campagna separata; poi `confronta -Campagna replay-A,replay-B` |
| `.\E2EReplay.ps1 esegui -Caso mathlive-cache-json` | controllo positivo: la regressione nota di MathLive; poi `controllo -Campagna ultima` |
| `.\strumenti\Ciclo-Compose.ps1 -Repo ... -Commit ... -Servizio ... -Porta ... [-Tocca ui] [-Ambiente NOME=VALORE]` | applicazione che parte con il Docker Compose del suo repository: una campagna per versione; poi `finestre -Campagna tutte` le unisce (vedi l'intestazione dello script) |
| `.\strumenti\Campagna-Finale.ps1 [-SoloMostra] [-Riprendi] [-Salta flipt]` | la campagna finale in un solo comando: lotto, ng-bootstrap, ngx-bootstrap, flipt, graphweaver (app con database SQLite) e documenso (app con database PostgreSQL e Prisma), poi il riepilogo delle sole campagne di quel lancio (molte ore; vedi l'intestazione dello script) |
| `.\strumenti\Campagna-Docker.ps1 [-SoloMostra] [-Riprendi] [-SenzaCicli] [-Priorita 0,1,2,3]` | la campagna dei candidati con file Docker in un solo comando: prova con i test, cicli delle versioni, giudizio per candidato ("valida come le altre"): `risultati\campagna-docker-<inizio>.md` |
| `.\strumenti\Prova-Gruppo.ps1 [-Solo owner/repo] [-Annidati] [-ConTest] [-Priorita 0,1,2,3]` | quanti candidati con file Docker partono con la loro ricetta; con `-ConTest` lancia anche la suite contro l'applicazione avviata (dalla 1.2.8 anche se ascolta solo dentro il contenitore; dalla 1.2.9 `-ArgomentiBuild NOME=VALORE` passa argomenti di build dichiarati): `risultati\ricette-gruppo\...\riepilogo.csv` |
| `.\E2EReplay.ps1 verifica`, `catalogo`, `audit`, `shell` | controllo dell'ambiente, elenco delle applicazioni, audit dei file costruiti, shell nel contenitore |

Opzioni utili: `-Versioni N` (20 predefinite, 0 = solo baseline), `-Ore N` (budget totale), `-MassimoTest N` (limite di esecuzioni per applicazione, 100 predefinito), `-AppMin N`, `-PulisciVersione` (albero pulito e installazione da zero per ogni versione),
`-Risultati <cartella>`, `-NonAprire`. Un'applicazione con ricetta, backend o Playwright vecchio: `dati\ricette.json`, `-Debian bullseye`, `-Rete 'container:<nome>'` (`PROTOCOLLO.md`, `docs/CHANGELOG.md`).

## Dove stanno le cose
- `risultati\replay-AAAAMMGG-HHMMSS\`: una campagna (`riepilogo.md/.html`, `app\<owner__repo>\` con esiti e log, `ripetizioni.md/.html`). Il riepilogo delle finestre e in `...\finestre\`: `riepilogo-finestre.html/.md`, `finestre.csv` (con data e giorni coperti da ogni finestra), `osservazioni.csv`, `commit.csv` (data e tipo di ogni commit visitato). In `app\<owner__repo>\commit-info.json` le stesse informazioni per commit; per le campagne fatte con la 1.0.1 o prima `finestre` le ricava dai cloni, se esistono ancora.
  `risultati\ambiente-docker-<data>.txt`: versioni di Docker, Git, Node e npm usate, e il PC (Windows, processore, memoria, Docker Desktop). `arresti.txt` nella campagna: perche un'applicazione si e fermata.
- Volume Docker `e2ereplay-lavoro`: cloni, cache npm e browser (veloce, fuori dal disco di Windows). `docker volume rm e2ereplay-lavoro` riparte da zero.
- `src\`, `e2ereplay.cjs`: il codice (Node, gira nel contenitore); `docker\Dockerfile`; `dati\`: candidati E2EGit, ricette, catalogo; `docs\`: storico delle versioni e delle prove; `test\`: `node --test`.

## Se qualcosa non va
- *Docker non risponde / modalita Windows containers*: avvia Docker Desktop e, se serve, dal menu dell'icona scegli *Switch to Linux containers*.
- *Memoria*: assegna a Docker almeno 6 GB (Docker Desktop, Settings, Resources).
- *La campagna si e interrotta* (PC in sospensione, chiusura della finestra): `campagna -Riprendi`. Con campagne lunghe disattiva la sospensione.
- *Spazio su disco*: la campagna completa porta il volume di lavoro a 15-20 GB; Windows non restituisce lo spazio da solo (compattazione del disco virtuale di Docker con `diskpart`, `compact vdisk`).
- *Un'applicazione si ferma*: leggi `arresti.txt` e i file in `risultati\<campagna>\app\<owner__repo>\log`.
- *Campagne della versione precedente (Facile E2EGit)*: le cartelle `facile-*` si leggono con `-Risultati '<cartella>\risultati'`; il vecchio volume si usa con `-Volume facile-lavoro`.
