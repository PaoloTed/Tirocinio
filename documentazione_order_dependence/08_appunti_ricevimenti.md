# Appunti Ricevimenti — Tirocinio

Raccolta ordinata delle indicazioni ricevute dal professore durante i vari ricevimenti (accorpata da `ricevimento_1.txt`, `ricevimento_2.txt`, `ricevimento_3.txt` e `ricevimento 4 `).

---

## Ricevimento 1 — Scelta e definizione dei possibili progetti

> Fonte: [ricevimento_1.txt](./ricevimento_1.txt)

Il professore ha presentato due possibili tracce di progetto:

### Opzione 1 — Nuovo progetto (`Prog1 NUOVO`)
- **Tema:** Realizzazione di un tool per l'analisi di repository legati a *skill AI* (`pydrillerdataset`, `gitskill`).
- **Cosa analizzare:** L'andamento del progetto nel tempo — commit, commenti alle commit, errori, code smells, ecc. (in parallelo).
- **Dataset di riferimento:**
  - [MSR 2027 Mining Challenge](https://2027.msrconf.org/track/msr-2027-mining-challenge)

### Opzione 2 — Prosecuzione di un progetto già avviato (`Prog2 CONTINUO DI UNO GIA' AVVIATO`)
- **Tema:** Analisi di test *end-to-end* (E2E).
- **Obiettivo:** Eseguire i test e verificare perché non sono cambiati nel tempo, valutando se reggono ancora o se si sono rotti.
- **Materiale e riferimenti:**
  - Articolo IEEE: <https://ieeexplore.ieee.org/document/11025750>
  - Dataset / record Zenodo: <https://zenodo.org/records/14234731>
  - PDF conferenza: <https://valeriapontillo.github.io/documents/conference/C4.pdf>

---

## Ricevimento 2 — Indicazioni operative sul progetto E2E

> Fonte: [ricevimento_2.txt](./ricevimento_2.txt)

- **Titolo ufficiale del progetto:** *Implementazione di un tool per l'analisi automatica di test e2e web in repository software*
- **Prossimo appuntamento:** Martedì 3

### Cosa ha richiesto il professore
1. **Selezione e scrematura iniziale (dai 472 progetti):**
   - Individuare i progetti Node con il maggior numero di test.
   - Guardare il numero di commit e identificare i test che cambiano più spesso (con tanti commit).
   - Iniziare a stilare una lista iniziale a partire dai 472 repository.
2. **Analisi del ciclo di vita dei test:**
   - Tracciare quando nasce un test e quante versioni dell'applicazione intercorrono tra la creazione/modifica di un test e la sua modifica successiva.
   - Se un test non funziona più, capire a partire da quale versione dell'applicazione smette di funzionare e se viene corretto nella versione successiva.
3. **Esecuzione riproducibile con Docker *(da valutare)*:**
   - Usare container (`Dockerfile`) e script per eseguire i test su una determinata versione.
   - *Nota:* da valutare se includerlo, perché potrebbe risultare troppo difficile.
4. **Primo test pratico:**
   - Iniziare con un paio di programmi campione, testarli e raccogliere i primi dati.

---

## Ricevimento 3

> Fonte: [ricevimento_3.txt](./ricevimento_3.txt)

> [!NOTE]
> Il file `ricevimento_3.txt` contiene attualmente una copia identica di `ricevimento_1.txt` (probabilmente copiata per errore). Se hai altri appunti per il terzo ricevimento, puoi aggiungerli qui sotto.

- *(Da completare con le note effettive del terzo ricevimento)*

---

## Ricevimento 4 — Focus Node.js/Playwright, Dockerfile unico e strategia di test

> Fonte: [ricevimento 4 ](./ricevimento%204%20)

### 1. Selezione tecnologica
- **Stack:** Concentrarsi esclusivamente su **Node.js** e **Playwright**.
- Eseguire l'analisi dei repository filtrando solo queste tecnologie.

### 2. Strategia Docker e automazione dei test
- **Un singolo Dockerfile per repository:**
  - Investire l'effort iniziale per far partire e configurare la prima versione del Dockerfile (al commit $t_0$).
  - Analizzare preliminarmente se i repository contengono già un Dockerfile o istruzioni per i test / setup.
- **Workflow standardizzato con script di interfaccia:**
  - Fornire l'intervallo dei commit da analizzare.
  - Utilizzare script di interfaccia uniformi per tutti i repository con compiti definiti:
    1. Far partire l'applicazione/repository
    2. Riavviare
    3. Eseguire il reset al commit base ($t_0$)
    4. Checkout al commit $x$
    5. Eseguire i test
    6. Recuperare i valori e i risultati delle esecuzioni

### 3. Analisi delle finestre di commit e ottimizzazioni
- **Lunghezza delle finestre di commit:**
  - Generare un report per analizzare la lunghezza delle finestre di commit.
  - Verificare eventuali correlazioni (es. correlazione tra lunghezza della finestra e probabilità di fallimento dei test).
- **Esecuzione binaria (bisezione):**
  - Se le finestre di commit risultano troppo lunghe, valutare la possibilità di implementare un'esecuzione/ricerca binaria nella finestra per ridurre il numero totale di commit da testare.


---

# Ricevimento 4 (Appunti)

Ricevimento 4 con il professore.

Concentrarsi su nodejs e playwright, fare una analisi dei repository solo su queste tecnologie.
Andare ad aver un singolo docker file per repository, 
effort iniziale per far partire la prima versione del docker file.
Analizzare se le reposiotry contengono gia un docker file o istruzioni per test o altro.
Far paritre il primo docker file, al commit t0,
fornisco l'intervallo dei commit da analizzare e  
copio script di interfaccia che fanno :
partire il repo;
riavviare;
reset a t0;
checkout commit x;
eseguire test,
recuperare i valori.

La procedura dovrebbe essegure unifrome a tutti i repository, 
report lunghezza delle finestre di commit, analizzare queste finestre quanto sono lunghe,
vedere se ci sono correlazioni, ad esempio se ci sono correlazioni tra lunghezza della finestra e probabilità di falliemtno di test.
vedere se le finestre spno troppo lunghe la possibilida idi eseguire una "esecuzione binaria" 
della finestra di commit, per ridurre il numero di commit da testare.

















Andare ad eseguire i test, in ordine inverso ordine e/o casuale e vedere dipedenze dai test, in ceh punto vengono introodtte, cercare di unire i test che dipendono tra di loro e  cercare di separarli, l'obiettivo è avere una serie di test che siano il più possibiili indipendneti tra di loro.
Analizzare se c'è una correlazione tra la lunghezza della finestra e la probabilità di fallimento dei test.