# Elenco Repository da eseguire su Portatile (i5 11ª gen + 8 GB RAM)

Questo documento elenca le repository assegnate al portatile con **Intel Core i5 (11ª gen) e 8 GB di RAM**, suddivise in base a ciò che **deve fare**, ciò che può fare **solo con accorgimenti**, e ciò che va **lasciato a una macchina più potente (16+ GB RAM)**.

---

## 1. Repository da FARE su questo portatile (Consigliate)

Queste 16 repository sono leggere (single-container, nessun database pesante, nessuna richiesta di RAM elevata in build) e possono essere eseguite senza problemi su 8 GB di RAM.

### Playwright (12 repo)
- [ ] `arnog_mathlive` — libreria matematica frontend, build rapida
- [ ] `floating-ui_floating-ui` — libreria UI leggera (pnpm)
- [ ] `ianstormtaylor_slate` — editor di testo frontend (yarn)
- [ ] `ng-bootstrap_ng-bootstrap` — componenti Angular, single-container
- [ ] `nhn_tui.calendar` — componente calendario JS
- [ ] `quilljs_quill` — editor rich-text, basso consumo RAM
- [ ] `xtermjs_xterm.js` — emulatore terminale web
- [ ] `nasa_openmct` — web app single-container senza DB esterni
- [ ] `oasisprotocol_oasis-wallet-web` — web app frontend (yarn)
- [ ] `jupyterlite_jupyterlite` — versione client-side leggera di Jupyter
- [ ] `tryghost_koenig` — editor standalone di Ghost (lerna/yarn)
- [ ] `exogee-technology_graphweaver` — single-container pnpm (usare 1 worker)

### Cypress (4 repo)
- [ ] `angular-slickgrid` — libreria griglia Angular
- [ ] `owasp_threat-dragon` — web app single-container leggera
- [ ] `gladysassistant_gladys` — container singolo (chiudere altre app pesanti)
- [ ] `fallenbagel_jellyseerr` — web app yarn, gestibile su 8 GB

---

## 2. Repository opzionali / al limite (Solo se necessario)

Queste 7 repository richiedono `max-old-space-size=4096` (4 GB solo per Node.js) oppure avviano database (PostgreSQL/Redis). **Farle su questo portatile solo su Linux nativo, con almeno 8 GB di swap attiva e chiudendo tutti gli altri programmi.**

### Playwright (6 repo)
- [ ] `baptistearno_typebot.io` *(4 GB Node + PostgreSQL + Turborepo)*
- [ ] `documenso_documenso` *(4 GB Node + PostgreSQL)*
- [ ] `eclipse-theia_theia` *(4 GB Node, build lunga)*
- [ ] `jupyterlab_jupyterlab` *(4 GB Node + Python)*
- [ ] `shieldbattery_shieldbattery` *(PostgreSQL + Redis + pnpm)*
- [ ] `strapi_strapi` *(4 GB Node, monorepo CMS)*

### Cypress (1 repo)
- [ ] `marmelab_react-admin` *(4 GB Node + Lerna)*

---

## 3. Repository da NON fare su questo portatile

Queste repository vanno **saltate** su 8 GB di RAM (richiedono 6–8 GB solo per la build Node.js oppure stack `docker-compose` multi-container pesanti con Rust/DB) e vanno eseguite su una macchina con almeno 16 GB di RAM:

* `nocodb_nocodb` *(richiede 8 GB RAM per Node.js)*
* `n8n-io_n8n` *(richiede 6 GB RAM per Node.js)*
* `dxos_dxos` *(richiede 6 GB RAM per Node.js, monorepo Nx)*
* `opensumi_core` *(richiede 6 GB RAM per Node.js)*
* `tldraw_tldraw` *(richiede 6 GB RAM per Node.js)*
* `osrd-project_osrd` *(`docker-compose` con Rust/Cargo + PostgreSQL + Redis + Frontend)*
* `workadventure_workadventure` *(`docker-compose` multi-servizio pesante)*

### Escluse (`NonFunz`)
* `patternfly_patternfly-elementsNonFunz`
* `payloadcms_payloadNonFunz`
* `tryghost_ghostNonFunz`
* `xdan_joditNonFunz`

---

## Regole rapide prima di lanciare le repo

1. **Una repo alla volta**: non lanciare mai due build o due test E2E in parallelo.
2. **Playwright sempre a 1 worker**: usa `--workers=1`.
3. **Chiudi browser e IDE pesanti** durante `docker build` e `docker run`.
4. **Pulisci Docker** ogni 2–3 repository per non riempire l'SSD:
   ```bash
   docker system prune -af
   ```
5. **Swap attiva**: su Linux assicurati di avere almeno 8 GB di swap; su Windows imposta `memory=5GB` e `swap=8GB` in `.wslconfig`.
