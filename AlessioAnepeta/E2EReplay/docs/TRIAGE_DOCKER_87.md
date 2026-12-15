# Candidati con file Docker: cosa c'e davvero (scelta.json dello screening, 11 novembre)

Fonte: `scelta.json` dello screening (155 candidati; 87 con almeno un Dockerfile o Compose; 83 Dockerfile, 66 Compose).
Metodo: ho letto da GitHub, al commit del dataset, i file Docker non situati in examples/docs/.devcontainer e la config Playwright, e li ho
classificati con uno script (confronto tra porte esposte e porte dei test) **e poi a mano su 23 repository**. Gli altri 64 hanno solo il giudizio dello script,
che e debole: una porta uguale non prova che la ricetta avvii il commit.

| Dei 87 con Docker | n |
| --- | ---: |
| Classe facile / da_provare / escluso | 1 / 15 / 71 |
| Bloccati per `app_non_avviabile_da_qui` o `comando_non_node` (qui una ricetta potrebbe servire) | 31 |
| Bloccati per config_assente 16, config_ambigua 12, yarn_moderno 8, wordpress 3, lockfile 1 (Docker non li risolve) | 40 |

Lettura a mano (23 repository):

| Giudizio | n | Esempi |
| --- | ---: | --- |
| candidata (compose avvia l'app utile e coincide con la porta dei test) | 1 | flipt |
| incompleta ma preparabile una tantum | 1 | podkrepi-bg/frontend (serve `.env.local`; backend API non incluso) |
| stack pesante (molti servizi, build Java/Rust/Python per commit) | 12 | osrd, immich, supabase, formsg, parabol, signoz... |
| solo infrastruttura o immagine pubblicata, non il commit | 2 | documenso, opencast |
| non risolve (il problema e altrove) | 4 | pwabuilder (test su sito remoto), altair, shieldbattery, startupjs |
| non serve (gia funziona senza Docker) | 1 | paperless-ngx |
| porte che non coincidono | 1 | typebot |
| ricetta e2e propria (compose-e2e-test.yml), 1 solo test GUI nel dataset; un'esecuzione riferita non e piu documentata: non si conta, non provata | 1 | remark42 |

Conclusione: tra i 23 letti a mano, una ricetta che avvia il commit e coincide con le porte dei test e rara; la presenza di un file Docker resta un indizio.
Lo screening e la lettura a mano erano statici: nessuna ricetta era stata eseguita. Remark42 ha un compose e2e proprio, ma un'esecuzione che era stata riferita non e documentata da nessun dato: non conta come recupero.

Aggiornamento del 15 novembre (esecuzioni reali):
- flipt e stata eseguita con il suo Compose (`strumenti/Ciclo-Compose.ps1`): ciclo di 11 versioni, 48 test passati in ogni versione, nessuna transizione. Servono scelte a mano (file e servizio del Compose, porta, commit scelti con `-Tocca ui`, una variabile d'ambiente che la CI imposta e il Compose di sviluppo no).
- Prova a gruppo (`strumenti/Prova-Gruppo.ps1`, `docs/candidati_docker.csv`): 28 candidati, solo ricetta alla radice, senza preparazione e senza test. 14 senza ricetta alla radice, 4 con Compose di sole immagini, 3 partite (nessuna sulla porta dei test, due sono servizi di supporto), 2 con build fallita, 2 senza file Docker utile, 2 saltate per sicurezza, 1 con contenitori usciti. Nessuna nuova applicazione utilizzabile.
- Provata e tolta dai candidati (1.2.11): remark42. Una sola prova (15 novembre, 1.2.10): la suite ha 1 solo test (`frontend/e2e/tests/post-comment.spec.ts`, identico nei 20 commit), che fallisce perche serve `AUTH_DEV=true`, impostato solo da `compose-e2e-test.yml`; lo strumento aveva scelto il `docker-compose.yml` della radice. Non si ripete: un solo test non e un campione e la ricetta E2E del progetto richiederebbe una scelta a mano.
- Non provate: le ricette in sottocartelle (`-Annidati`), le 37 bloccate per cause che Docker non risolve, le 21 gia provate o giudicate non utili.

Aggiornamento del 17 novembre (esecuzioni reali, con la suite):
- Riprovo di 19 candidati con la 1.2.11 (`-Annidati`, `-ConTest`): 12 build fallite, 2 avviate ma non valide, 2 checkout falliti, 2 senza file Docker utile, 1 contenitore uscito. Nessuna applicazione valida. Con i 17 del 15 novembre sono 36 candidati riprovati con la versione finale, 0 validi.
- Le due avviate: oasis-wallet-web (2 passati, 50 falliti) e bigcapital (suite non partita). Il Compose avvia solo servizi di supporto (explorer, envoy, nodo, database, gotenberg) e non l'applicazione che i test visitano (le porte 3000 e 4000 non rispondono): la suite era collegata a un servizio di supporto. I 2 test passati di oasis-wallet-web non sono una baseline dell'applicazione: non vale come utilizzabile.
- Cause lette nei log delle build fallite (con la baserow, che e in realta un `docker run` fallito, le build vere sono 11): Debian 11 fuori supporto, `404 Not Found` da `bullseye-security` (graphweaver, woocommerce-gateway-stripe; stesso 404 per mullvad e i due workadventure, distribuzione non verificata); cartella da generare prima della build (insomnia, reactype, rsschool-app); `ERR_PNPM_UNSUPPORTED_ENGINE` (umbrel); immagine non scaricabile (mattermost: `osixia/openldap:1.4.0`); azure-sdk-tools installa con `dotnet tool` un pacchetto pubblicato e chiede `FAULT_INJECTOR_VERSION` e `NUGET_SOURCE`.
- baserow: la build riesce, `docker run` fallisce con `no command specified` (`heroku.Dockerfile` non ha CMD ne ENTRYPOINT).
- lizmap-web-client: checkout fallito su Windows (`invalid path`, un nome di file con `*`); nhost stesso esito, causa non verificata; squidex: contenitore uscito con codice 139, causa non letta.
