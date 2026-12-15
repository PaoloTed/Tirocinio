<#
Prova a gruppo (1.2.0, aggiornata nella 1.2.5): quanti candidati con file Docker partono con la loro ricetta, senza preparazione manuale.

Per ogni candidato dell'elenco (docs\candidati_docker.csv: repository, commit del dataset, priorita, porta usata dai test):
  1. scarica solo l'albero dei file di quel commit e sceglie la ricetta alla radice del repository: il Compose (docker-compose.yml, compose.yaml, ...)
     se costruisce qualcosa (ha "build:"), altrimenti il Dockerfile;
  2. Compose: "docker compose up -d --build"; Dockerfile: "docker build" dalla radice del repository e "docker run -d -P";
  3. aspetta che qualche porta pubblicata risponda via HTTP (qualunque risposta conta, anche 404 o 500);
  4. salva stato e log dei contenitori, poi ferma e cancella tutto (contenitori, volumi, immagini costruite, cache di build, clone).
Senza -ConTest non esegue i test Playwright: risponde solo a "con la sua ricetta, parte?". "Parte" non vuol dire "baseline utilizzabile".
Con -ConTest (1.2.2) e il passo dopo, senza scelte a mano: se qualche porta risponde, lascia acceso il contenitore e lancia la suite di quel solo commit
(E2EReplay esegui -Versioni 0) con la rete del contenitore (-Rete container:<nome>): i test vedono l'applicazione su localhost, come nel ciclo di flipt
(Ciclo-Compose.ps1). Contenitore scelto: quello che ha, dentro, una delle porte dei test; altrimenti il primo che risponde. Se la suite non parte
(la configurazione avvia un suo server sulla stessa porta, manca un backend, ...) lo scrive e passa oltre. "Utilizzabile" = almeno un test passato.
Per le applicazioni con Compose e almeno un test passato scrive anche il comando di Ciclo-Compose.ps1 per le 20 versioni (colonna ciclo_suggerito).
Dalla 1.2.5: i contenitori di database, code e cache (mongo, mysql, postgres, redis, rabbitmq, ... o con solo le loro porte) non contano come "risposta" e non sono
scelti per i test (mongo risponde con una pagina HTTP di avviso); le campagne delle suite stanno in <gruppo>\campagne\, non in risultati\.
Dalla 1.2.7: la suite si lancia anche per i candidati che lo screening statico "esclude" (-Classi ...,escluso): qui l'applicazione la avvia Docker e quei blocchi
(per esempio "comando_non_node", "app_non_avviabile_da_qui") non valgono; e prima di ogni candidato si controlla lo spazio libero (-MinLiberoGB, predefinito 12; 0 = nessun controllo):
sotto il minimo si cancellano la cache di build e le immagini scaricate da questo lancio (mai quelle che c'erano prima ne quelle dello strumento) e, se non basta, ci si ferma con -Riprendi.
Con -Riprendi si rifanno anche i candidati rimasti senza esito (suite "nessun_esito" o esito "errore_dello_script"); il riepilogo di prima resta in riepilogo.csv.bak.
Dalla 1.2.8: (1) oltre alle porte pubblicate si guardano le porte in ascolto dentro il contenitore (docker exec ... cat /proc/net/tcp): i test le raggiungono su
localhost con -Rete container:, quindi un'applicazione che non pubblica nulla (joplin, tldraw) puo essere provata; la nota dice "in ascolto dentro il contenitore: <nome>=<porte>";
(2) se la build dalla radice fallisce per file mancanti (COPY di un file accanto al Dockerfile) si riprova con la cartella del Dockerfile e con quella sopra come contesto;
(3) non si scelgono Dockerfile di CI, Gitpod, di base (.base) o modelli (.tpl): non avviano l'applicazione.
Dalla 1.2.9: le build di Compose si fanno con --progress plain, cosi build-errori.log contiene l'output del passo che fallisce (prima Compose lo nascondeva);
-ArgomentiBuild NOME=VALORE[,NOME=VALORE] passa argomenti di build (docker build --build-arg; per Compose "compose build --build-arg" e poi "up -d"): e una scelta a mano,
vale per tutti i candidati del lancio e si scrive nella nota ("argomenti di build scelti a mano"). Serve per i Dockerfile che costruiscono anche i test dentro la build
e li saltano con un argomento:  .\strumenti\Prova-Gruppo.ps1 -Annidati -ConTest -Solo proprietario/progetto -ArgomentiBuild NOME=VALORE
Dalla 1.2.12: (1) se la build riesce e docker run fallisce l'esito e avvio_fallito (prima finiva in build_fallita e il messaggio andava perso: ora e in avvio-errori.log);
(2) la nota di build_fallita aggiunge la prima riga di errore del log (E: di apt, 404 Not Found, ERR_...; si guardano build-errori.log e build.log), non solo l'ultima, che di solito e solo "did not complete successfully";
(3) se git checkout fallisce la nota riporta il messaggio di git (su Windows i file con * ? : < > | nel nome non si possono creare: succede con il checkout sul PC, non in Linux).
Dalla 1.2.6 la copia di ogni candidato si sposta in risultati\ricette\_da_cancellare e si cancella in background: la prova non aspetta piu la rimozione.

Esiti (colonna "esito" di riepilogo.csv):
  avviata_porta_test            una porta pubblicata risponde ed e quella usata dai test: i test potrebbero girare
  avviata                       qualche porta pubblicata risponde, non quella dei test (porta diversa, o i test usano un dev server proprio)
  in_esecuzione_senza_risposta  contenitori attivi ma nessuna porta risponde (ne pubblicata ne in ascolto dentro) entro l'attesa
  contenitori_usciti            tutti i contenitori sono usciti (codici di uscita nella nota)
  build_fallita, build_timeout  la build non finisce (ultima riga dell'errore nella nota, e la prima riga di errore del log: per apt-get, pnpm, ...)
  avvio_fallito                 la build riesce ma docker run non parte (codice e messaggio nella nota, testo intero in avvio-errori.log)
  manca_env                     serve un file .env o una variabile che la ricetta non da (con -CopiaEsempiEnv si prova con il suo .env.example)
  compose_solo_immagini         il Compose usa solo immagini pubblicate: non costruisce il commit, quindi non lo mette alla prova
  saltata_per_sicurezza         il Compose chiede privileged, il socket di Docker o il PID dell'host: non si esegue sul PC
  nessuna_ricetta_alla_radice   i file Docker ci sono solo in sottocartelle (monorepo): con -Annidati si prova anche la piu vicina alla radice
  nessun_file_docker_utile, commit_non_raggiungibile, checkout_fallito, nessun_contenitore

Esempio (dalla cartella del pacchetto; i candidati di priorita 1 e 2, al massimo 6 ore):
  .\strumenti\Prova-Gruppo.ps1
Tutti gli 86 candidati con file Docker, con i test (di notte; non insieme a Campagna-Finale.ps1: stesse porte e stesso Docker):
  .\strumenti\Prova-Gruppo.ps1 -Priorita 0,1,2,3 -ConTest -OreMax 14
Limite di tempo per la suite di ogni applicazione (predefinito dello strumento: 30 minuti):  -SuiteMin 20
Con piu contenitori che rispondono (un backend e una interfaccia, per esempio) la suite si prova al massimo su 2, nell'ordine detto sopra:  -MaxContenitori 1
Un solo repository:   .\strumenti\Prova-Gruppo.ps1 -Solo kong/insomnia
Anche le ricette in sottocartelle (secondo giro, monorepo):   .\strumenti\Prova-Gruppo.ps1 -Annidati
Riprendere dopo un'interruzione (salta quelli gia nel riepilogo):   .\strumenti\Prova-Gruppo.ps1 -Riprendi
Risultati in <risultati>\ricette-gruppo\gruppo-<data>\: riepilogo.csv, riepilogo.md e una cartella per repository (build.log, ps.txt, logs.txt).
Non lanciarlo mentre gira Ciclo-Compose.ps1: usano le stesse porte (8080, 5173, 3000, ...) e lo stesso Docker.
Il Git di Windows converte i fine riga: qui si disattiva (core.autocrlf=false), altrimenti gli script .sh copiati nei contenitori Linux si rompono.
#>
param(
    [string]$Elenco = (Join-Path (Split-Path $PSScriptRoot -Parent) 'docs\candidati_docker.csv'),
    [int[]]$Priorita = @(1, 2),
    [string[]]$Solo = @(),
    [int]$Massimo = 0,
    [double]$OreMax = 6,
    [double]$BuildMin = 12,
    [double]$AttesaMin = 3,
    [switch]$Annidati,
    [switch]$CopiaEsempiEnv,
    [switch]$ConTest,
    [int]$SuiteMin = 0,
    [int]$MaxContenitori = 2,
    [double]$MinLiberoGB = 12,
    [switch]$TieniCache,
    [switch]$TieniCloni,
    [switch]$Riprendi,
    [string[]]$ArgomentiBuild = @(),
    [string]$Cartella = (Join-Path (Split-Path $PSScriptRoot -Parent) 'risultati')
)
$ErrorActionPreference = 'Continue'
# Argomenti di build scelti a mano (NOME=VALORE), per esempio SKIP_BACKEND_TEST=true: una scelta dichiarata, che vale per tutti i candidati del lancio
$ArgomentiBuild = @($ArgomentiBuild | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
foreach ($a in $ArgomentiBuild) { if ($a -notmatch '^[A-Za-z_][A-Za-z0-9_]*=') { throw "-ArgomentiBuild vuole NOME=VALORE, trovato: $a" } }
$opzArgs = @()
foreach ($a in $ArgomentiBuild) { $opzArgs += @('--build-arg', $a) }
# Senza barra di avanzamento: Remove-Item e Invoke-WebRequest rallentano molto quando la disegnano (migliaia di file)
$ProgressPreference = 'SilentlyContinue'
$Solo = @($Solo | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$radiceGruppi = Join-Path $Cartella 'ricette-gruppo'
New-Item -ItemType Directory -Force -Path $radiceGruppi | Out-Null

$os = docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $os -ne 'linux') { throw 'Avvia Docker Desktop con il motore Linux.' }
if (-not (Test-Path -LiteralPath $Elenco)) { throw "Elenco non trovato: $Elenco" }

# Cartella dei risultati: con -Riprendi l'ultima esistente
$dirOut = $null
if ($Riprendi) {
    $ultima = Get-ChildItem -LiteralPath $radiceGruppi -Directory | Sort-Object Name -Descending | Select-Object -First 1
    if ($ultima) {
        # Il riepilogo di una versione precedente ha meno colonne: non si aggiungono righe diverse allo stesso file
        $riepVecchio = Join-Path $ultima.FullName 'riepilogo.csv'
        $intestazione = ''
        if (Test-Path -LiteralPath $riepVecchio) { $intestazione = "$(Get-Content -LiteralPath $riepVecchio -TotalCount 1)" }
        if ($intestazione -and $intestazione -notmatch 'ciclo_suggerito') { Write-Host 'Il riepilogo piu recente e di una versione precedente (colonne diverse): si riparte in una cartella nuova.' }
        else { $dirOut = $ultima.FullName }
    }
}
if (-not $dirOut) { $dirOut = Join-Path $radiceGruppi ('gruppo-' + (Get-Date -Format 'yyyyMMdd-HHmmss')) }
New-Item -ItemType Directory -Force -Path $dirOut | Out-Null
$fileRiep = Join-Path $dirOut 'riepilogo.csv'
# Le campagne create dalle suite stanno qui e non in risultati\: non si mescolano alle campagne vere (menu, "ultima", -Riprendi, "tutte")
$dirCampagne = Join-Path $dirOut 'campagne'
if ($ConTest) { New-Item -ItemType Directory -Force -Path $dirCampagne | Out-Null }

$fatti = @{}
if ($Riprendi -and (Test-Path -LiteralPath $fileRiep)) {
    # Si rifanno i candidati rimasti senza esito: la suite non ha prodotto nessuna campagna (screening statico, prima della 1.2.7) o lo script e andato in errore
    # (per esempio disco pieno). Il riepilogo di prima resta in riepilogo.csv.bak.
    $tutte = @(Import-Csv -LiteralPath $fileRiep)
    $daRifare = @($tutte | Where-Object { $_.suite -eq 'nessun_esito' -or $_.esito -eq 'errore_dello_script' })
    if ($daRifare.Count) {
        Copy-Item -LiteralPath $fileRiep -Destination "$fileRiep.bak" -Force
        $resto = @($tutte | Where-Object { $daRifare -notcontains $_ })
        if ($resto.Count) { $resto | Export-Csv -LiteralPath $fileRiep -NoTypeInformation -Encoding UTF8 } else { Remove-Item -LiteralPath $fileRiep -Force }
        Write-Host "Rifaccio $($daRifare.Count) candidati rimasti senza esito: $((@($daRifare | ForEach-Object { $_.progetto })) -join ', ')"
    }
    if (Test-Path -LiteralPath $fileRiep) {
        foreach ($x in @(Import-Csv -LiteralPath $fileRiep)) { $fatti[$x.progetto.ToLower()] = $true }
    }
}
$candidati = @(Import-Csv -LiteralPath $Elenco | Where-Object { $Priorita -contains [int]$_.priorita })
if ($Solo.Count) { $candidati = @(Import-Csv -LiteralPath $Elenco | Where-Object { $Solo -contains $_.progetto }) }
$coda = @($candidati | Where-Object { -not $fatti.ContainsKey($_.progetto.ToLower()) })
if ($Massimo -gt 0) { $coda = @($coda | Select-Object -First $Massimo) }
Write-Host "Candidati da provare: $($coda.Count) (priorita $($Priorita -join ','), gia nel riepilogo: $($fatti.Count)). Cartella: $dirOut"

function Prova-Porta([int]$porta) {
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$porta/" -UseBasicParsing -TimeoutSec 5
        return [int]$r.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return $null
    }
}

function Ferma-Processo($p) {
    try { $p.Kill($true) } catch { try { $p.Kill() } catch {} }
}

# Esegue "docker <argomenti>" con limite di tempo; restituisce il codice di uscita come testo, oppure 'timeout'
function Esegui-Con-Limite([string[]]$argomenti, [string]$cartellaLavoro, [string]$logOut, [string]$logErr) {
    $p = Start-Process -FilePath 'docker' -ArgumentList $argomenti -WorkingDirectory $cartellaLavoro -NoNewWindow -PassThru -RedirectStandardOutput $logOut -RedirectStandardError $logErr
    $null = $p.Handle # senza questo ExitCode puo risultare vuoto con -NoNewWindow -PassThru
    $scaduto = -not $p.WaitForExit([int]($BuildMin * 60000))
    if ($scaduto) { Ferma-Processo $p; return 'timeout' }
    return "$($p.ExitCode)"
}

# Contenitori che corrispondono a un filtro di "docker ps": nome, stato, porte pubblicate sul PC, codice di uscita
function Leggi-Contenitori([string]$filtro) {
    $risultato = @()
    foreach ($l in @(docker ps -a --filter $filtro --format '{{.Names}};{{.State}};{{.Ports}};{{.Status}};{{.Labels}}' 2>$null)) {
        if (-not "$l".Trim()) { continue }
        $x = "$l" -split ';', 5
        $porte = @([regex]::Matches("$($x[2])", ':(\d+)->') | ForEach-Object { [int]$_.Groups[1].Value })
        # Porte dentro il contenitore (quelle che i test vedono con -Rete container:...), per esempio "0.0.0.0:8080->3000/tcp" e 3000
        $interne = @([regex]::Matches("$($x[2])", '->(\d+)/') | ForEach-Object { [int]$_.Groups[1].Value } | Select-Object -Unique)
        $uscita = ''
        if ("$($x[3])" -match 'Exited \((\d+)\)') { $uscita = $Matches[1] }
        $servizio = ''
        if ($x.Count -ge 5 -and "$($x[4])" -match 'com\.docker\.compose\.service=([^,;]+)') { $servizio = $Matches[1] }
        $risultato += [pscustomobject]@{ Nome = $x[0]; Stato = $x[1]; Porte = $porte; Interne = $interne; Uscita = $uscita; Servizio = $servizio; InAscolto = @() }
    }
    return $risultato
}

# Database, code e cache: se risponde uno di questi l'applicazione non e per questo avviata (mongo risponde alle richieste HTTP con una pagina di avviso).
# Si riconoscono dal nome del servizio di Compose o perche dentro hanno solo porte di questo tipo.
$reInfrastruttura = '^(mongo|mongodb|mysql|mariadb|postgres|postgresql|redis|valkey|memcached|rabbitmq|kafka|zookeeper|elasticsearch|opensearch|clickhouse|cassandra|neo4j|influxdb|etcd|nats|mssql|minio|mailhog|mailpit|adminer|phpmyadmin|pgadmin)([-_.][A-Za-z0-9_.-]+)?$'
$porteInfrastruttura = @(1433, 2181, 2379, 3306, 4222, 5432, 5672, 6379, 7474, 7687, 8086, 9042, 9092, 9200, 9300, 11211, 15672, 27017)
function Infrastruttura($c2) {
    if ("$($c2.Servizio)" -match $reInfrastruttura) { return $true }
    $interne = @($c2.Interne)
    if ($interne.Count -gt 0 -and @($interne | Where-Object { $porteInfrastruttura -notcontains $_ }).Count -eq 0) { return $true }
    return $false
}

# Porte TCP in ascolto dentro un contenitore (1.2.8): si leggono /proc/net/tcp e /proc/net/tcp6 con "docker exec" (nell'immagine basta "cat").
# I test, con -Rete container:<nome>, condividono la rete del contenitore e raggiungono queste porte su localhost anche se
# la ricetta non le pubblica sul PC (joplin e tldraw non ne pubblicano nessuna). Si saltano il DNS interno di Docker
# (127.0.0.11, porta casuale) e le porte di database e code.
function Porte-In-Ascolto([string]$nome) {
    $porte = @()
    foreach ($riga in @(docker exec $nome cat /proc/net/tcp /proc/net/tcp6 2>$null)) {
        $x = "$riga".Trim() -split '\s+'
        if ($x.Count -lt 4 -or $x[3] -ne '0A') { continue }
        $loc = $x[1] -split ':'
        if ($loc.Count -lt 2 -or $loc[0] -eq '0B00007F') { continue }
        try { $porte += [Convert]::ToInt32($loc[-1], 16) } catch { }
    }
    return @($porte | Where-Object { $_ -gt 0 -and $porteInfrastruttura -notcontains $_ } | Sort-Object -Unique)
}

# Elenco senza i valori nulli (un array con un solo null avrebbe Count 1)
function Elenco($valore) { return @(@($valore) | Where-Object { $null -ne $_ }) }

# Aspetta che una porta pubblicata risponda, o che l'applicazione si metta in ascolto dentro il contenitore:
# si ferma se risponde (o ascolta) quella dei test, 45 secondi dopo la prima risposta, se tutti i contenitori sono usciti o allo scadere dell'attesa
function Attendi-Risposta([string]$filtro, [int[]]$portaTest) {
    $fine = (Get-Date).AddMinutes($AttesaMin)
    $rispondono = @{}
    $ignorati = @{}
    $dentro = @{}
    $prima = $null
    $cont = @()
    while ($true) {
        $cont = @(Leggi-Contenitori $filtro)
        foreach ($c2 in $cont) {
            if (Infrastruttura $c2) { $ignorati[$c2.Nome] = $true; continue }
            foreach ($pt in $c2.Porte) {
                if (-not $rispondono.ContainsKey($pt)) {
                    $cod = Prova-Porta $pt
                    if ($null -ne $cod) { $rispondono[$pt] = $cod; if ($null -eq $prima) { $prima = Get-Date } }
                }
            }
            if ($c2.Stato -eq 'running') {
                $ascolto = @(Porte-In-Ascolto $c2.Nome)
                if ($ascolto.Count) { $dentro[$c2.Nome] = $ascolto; if ($null -eq $prima) { $prima = Get-Date } }
            }
        }
        $attivi = @($cont | Where-Object { $_.Stato -in @('running', 'restarting', 'created') }).Count
        $dentroTutte = @(@($dentro.Values | ForEach-Object { $_ }) | Sort-Object -Unique)
        $testOk = @($portaTest | Where-Object { $rispondono.ContainsKey($_) -or ($dentroTutte -contains $_) }).Count
        if ($cont.Count -gt 0 -and $attivi -eq 0) { break }
        if ($testOk -gt 0) { break }
        if ($null -ne $prima -and (Get-Date) -gt $prima.AddSeconds(45)) { break }
        if ((Get-Date) -gt $fine) { break }
        Start-Sleep -Seconds 5
    }
    foreach ($c2 in $cont) { if ($dentro.ContainsKey($c2.Nome)) { $c2.InAscolto = @($dentro[$c2.Nome]) } }
    return [pscustomobject]@{ Contenitori = $cont; Rispondono = $rispondono; Dentro = $dentro; Ignorati = @($ignorati.Keys | Sort-Object) }
}

# Sceglie la ricetta fra i percorsi dei file del commit (esclusi esempi, documentazione, devcontainer, dipendenze).
# Di norma solo quella alla radice del repository (docker-compose.yml, compose.yaml, Dockerfile): e quella che l'autore indica per avviare il progetto.
# Con -Annidati anche quelle in sottocartelle (la piu vicina alla radice, fuori da test ed e2e): in un monorepo puo essere un altro componente.
function Scegli-Ricetta([string[]]$percorsi, [bool]$annidati) {
    $esclusi = '(^|/)(examples?|docs?|\.devcontainer|\.github|node_modules|vendor|samples?|demos?)(/|$)'
    # Dalla 1.2.8 anche i Dockerfile che non avviano l'applicazione: immagini per la CI, per Gitpod, di base, modelli (.tpl)
    $nonApplicativi = '(^|/)(\.gitpod|\.circleci|\.buildkite|azure-pipelines|ci|actions|templates?)(/|$)|(^|/)\.gitpod[^/]*$|\.tpl$|[._-](base|ci)$'
    $buoni = @($percorsi | Where-Object { $_ -notmatch $esclusi -and $_ -notmatch $nonApplicativi })
    $compose = @($buoni | Where-Object { ($_ -split '/')[-1] -match '^(docker-)?compose([._-][A-Za-z0-9._-]*)?\.ya?ml$' })
    $dockerfile = @($buoni | Where-Object { $n = ($_ -split '/')[-1]; $n -match '^Dockerfile([._-][A-Za-z0-9._-]*)?$' -or $n -match '\.Dockerfile$' })
    $scelta = $null
    foreach ($n in @('docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml')) {
        if ($null -eq $scelta -and $compose -contains $n) { $scelta = $n }
    }
    $scelto = $null
    if ($dockerfile -contains 'Dockerfile') { $scelto = 'Dockerfile' }
    if ($annidati) {
        $fuoriTest = '(^|/)(tests?|e2e)(/|$)'
        if ($null -eq $scelta) {
            $utili = @($compose | Where-Object { $_ -notmatch $fuoriTest -and ($_ -split '/')[-1] -notmatch 'override|template|example|sample|prod' } | Sort-Object { $_.Length }, { $_ })
            if ($utili.Count) { $scelta = $utili[0] }
        }
        if ($null -eq $scelto) {
            $utili = @($dockerfile | Where-Object { $_ -notmatch $fuoriTest } | Sort-Object { $_.Length }, { $_ })
            if ($utili.Count) { $scelto = $utili[0] }
        }
    }
    $altri = @(@($compose) + @($dockerfile) | Where-Object { $_ -ne $scelta -and $_ -ne $scelto } | Select-Object -First 4)
    return [pscustomobject]@{ Compose = $scelta; Dockerfile = $scelto; Altri = $altri }
}

# Cancellare migliaia di file piccoli su Windows e lento (Defender li guarda uno per uno). Per non aspettare: la cartella si sposta in
# ricette\_da_cancellare (rinominare sullo stesso disco e istantaneo) e la cancella un processo separato, mentre la prova passa al candidato dopo.
# Se non si puo spostare (un file e aperto) si cancella sul posto, prima con rmdir (molto piu veloce di Remove-Item) e poi con Remove-Item.
$cestino = Join-Path $Cartella 'ricette\_da_cancellare'
function Cancella-In-Background([string]$dir) {
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "rmdir /s /q `"$dir`"" -WindowStyle Hidden
}
function Pulisci-Cartella([string]$dir) {
    if (-not (Test-Path -LiteralPath $dir)) { return }
    $dest = Join-Path $cestino ([guid]::NewGuid().ToString('N'))
    try {
        New-Item -ItemType Directory -Force -Path $cestino | Out-Null
        Move-Item -LiteralPath $dir -Destination $dest -ErrorAction Stop
        Cancella-In-Background $dest
        return
    } catch { }
    cmd /c rmdir /s /q "$dir" 2>$null
    if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}
# Spazio libero sul disco dei risultati (dove cresce anche il disco virtuale di Docker) e pulizia di quello che questo lancio ha scaricato.
$immaginiIniziali = @{}
foreach ($id in @(docker images -q 2>$null)) { if ("$id".Trim()) { $immaginiIniziali["$id".Trim()] = $true } }
function Spazio-Libero-GB {
    try {
        $radiceDisco = [IO.Path]::GetPathRoot((Resolve-Path -LiteralPath $Cartella).Path)
        return [math]::Round(([IO.DriveInfo]$radiceDisco).AvailableFreeSpace / 1GB, 1)
    } catch { return 9999 }
}
# Cache di build e immagini nate dopo l'avvio dello script (non quelle di prima, non quelle dello strumento: e2ereplay:...). I volumi non si toccano mai.
function Libera-Spazio-Docker {
    docker builder prune -a -f *> $null
    foreach ($riga in @(docker images --format '{{.ID}};{{.Repository}}' 2>$null)) {
        $x = "$riga" -split ';', 2
        if ($x.Count -lt 2 -or $immaginiIniziali.ContainsKey($x[0]) -or $x[1] -eq 'e2ereplay') { continue }
        docker rmi -f $x[0] *> $null
    }
}
# Avanzi di un lancio interrotto mentre cancellava
if (Test-Path -LiteralPath $cestino) {
    foreach ($avanzo in @(Get-ChildItem -LiteralPath $cestino -Directory -ErrorAction SilentlyContinue)) { Cancella-In-Background $avanzo.FullName }
}

# Dalla 1.2.8: la build dalla radice del repository e fallita perche manca un file che il Dockerfile copia (COPY entrypoint.sh, ...)?
function Contesto-Mancante([string]$logErrori) {
    if (-not (Test-Path -LiteralPath $logErrori)) { return $false }
    $t = Get-Content -LiteralPath $logErrori -Raw
    return ("$t" -match 'failed to compute cache key|failed to calculate checksum|lstat [^\r\n]*no such file or directory')
}

function Ultima-Riga([string]$file) {
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    $r = @(Get-Content -LiteralPath $file -Tail 40 | Where-Object { "$_".Trim() })
    if (-not $r.Count) { return '' }
    $t = "$($r[-1])".Trim()
    if ($t.Length -gt 220) { $t = $t.Substring(0, 220) }
    return $t
}

# La prima riga non vuota di un file: per docker run e il messaggio vero ("docker: Error response from daemon: ..."); l'ultima riga e solo "Run 'docker run --help' for more information"
function Prima-Riga([string]$file) {
    if (-not $file -or -not (Test-Path -LiteralPath $file)) { return '' }
    $r = @(Get-Content -LiteralPath $file -TotalCount 40 | Where-Object { "$_".Trim() })
    if (-not $r.Count) { return '' }
    $t = "$($r[0])".Trim()
    if ($t.Length -gt 220) { $t = $t.Substring(0, 220) }
    return $t
}

# La prima riga del log che dice perche (E: di apt, 404 Not Found, ERR_PNPM_..., Err:1 ...): l'ultima riga di una build fallita e quasi sempre solo "did not complete successfully"
function Prima-Causa([string[]]$files) {
    $esistenti = @($files | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
    if (-not $esistenti.Count) { return '' }
    $riga = Select-String -LiteralPath $esistenti -Pattern '\bE: ', '404\s+Not Found', 'ERR_[A-Z_]+', '\bErr:[0-9]' | Where-Object { $_.Line -notmatch 'failed to solve' } | Select-Object -First 1
    if (-not $riga) { return '' }
    $t = ("$($riga.Line)".Trim() -replace '\s+', ' ')
    if ($t.Length -gt 200) { $t = $t.Substring(0, 200) }
    return $t
}

# Con -ConTest: la suite di quel solo commit contro l'applicazione avviata, con la rete del contenitore (come Ciclo-Compose.ps1)
$radiceStrumento = Split-Path $PSScriptRoot -Parent

# I contenitori a cui collegare i test, nell'ordine in cui provarli: attivi, con una porta pubblicata che risponde o una porta in ascolto dentro
# (dalla 1.2.8); prima quelli che hanno una porta dei test al loro interno
function Scegli-Bersagli($att, [int[]]$portaTest) {
    $vivi = @($att.Contenitori | Where-Object { $_.Stato -eq 'running' -and -not (Infrastruttura $_) -and ((@($_.Porte | Where-Object { $att.Rispondono.ContainsKey($_) }).Count -gt 0) -or ((Elenco $_.InAscolto).Count -gt 0)) })
    $conTest = @($vivi | Where-Object { @(@(Elenco $_.Interne) + @(Elenco $_.InAscolto) | Where-Object { $portaTest -contains $_ }).Count -gt 0 })
    $altri = @($vivi | Where-Object { $conTest -notcontains $_ })
    return @($conTest) + @($altri)
}

function Ultima-Campagna-Nome {
    $d = Get-ChildItem -LiteralPath $dirCampagne -Directory -Filter 'replay-*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if ($d) { return $d.Name } else { return '' }
}

# Lancia E2EReplay su questo solo commit e legge l'esito della baseline nella campagna appena creata
function Esegui-Suite($c, [string]$sha, [string]$slug, $bersaglio, $r) {
    $r.suite = ''; $r.test_passati = ''; $r.test_falliti = ''; $r.utilizzabile = ''; $r.campagna = ''
    $prima = Ultima-Campagna-Nome
    $extra = @()
    if ($SuiteMin -gt 0) { $extra += @('-AppMin', "$SuiteMin") }
    Write-Host "    suite di $($c.progetto)@$($sha.Substring(0, 8)) con la rete di $($bersaglio.Nome)"
    & (Join-Path $radiceStrumento 'E2EReplay.cmd') esegui -Solo "$($c.progetto)@$sha" -Versioni 0 -Rete "container:$($bersaglio.Nome)" -Classi 'facile,da_provare,escluso' -Risultati $dirCampagne -NonAprire @extra
    $dopo = Ultima-Campagna-Nome
    $fe = ''
    if ($dopo -and $dopo -ne $prima) { $fe = Join-Path $dirCampagne "$dopo\app\$slug\esito.json" }
    if ($fe -and (Test-Path -LiteralPath $fe)) {
        $r.campagna = $dopo
        $e = Get-Content -LiteralPath $fe -Raw | ConvertFrom-Json
        if ($e.commit -ne $sha) { $r.suite = 'esito_di_un_altro_commit' }
        elseif ($e.baseline -and $e.baseline.conteggi) {
            $r.test_passati = "$($e.baseline.conteggi.passati)"
            $r.test_falliti = "$($e.baseline.conteggi.falliti)"
            $r.suite = "$($r.test_passati) passati, $($r.test_falliti) falliti"
            $r.utilizzabile = $(if ([int]$e.baseline.conteggi.passati -gt 0) { 'si' } else { 'no' })
        } else { $r.suite = 'suite_non_partita' }
    } else {
        $r.suite = 'nessun_esito'
    }
}

# Comando di Ciclo-Compose.ps1 per le 20 versioni, per le applicazioni con Compose la cui suite ha almeno un test passato
function Ciclo-Suggerito($c, [string]$sha, $r, $bersaglio, $att) {
    if ($r.modalita -ne 'compose' -or -not $bersaglio.Servizio) { return '' }
    $porta = @($bersaglio.Porte | Where-Object { $att.Rispondono.ContainsKey($_) } | Select-Object -First 1)
    $dentro = ''
    if ($porta.Count -eq 0) {
        # Nessuna porta pubblicata che risponde: si usa quella in ascolto dentro il contenitore (prima una porta dei test), e il ciclo la aspetta con -PortaInterna
        $deiTest = @("$($c.porta_test)" -split '[ ,;]+' | Where-Object { $_ } | ForEach-Object { [int]$_ })
        $ascolto = @(Elenco $bersaglio.InAscolto)
        $porta = @(@($ascolto | Where-Object { $deiTest -contains $_ }) + @($ascolto) | Select-Object -First 1)
        if ($porta.Count -eq 0) { return '' }
        $dentro = ' -PortaInterna'
    }
    $t = ".\strumenti\Ciclo-Compose.ps1 -Repo $($c.progetto) -Commit $sha -Servizio $($bersaglio.Servizio) -Porta $($porta[0])$dentro -Versioni 20"
    if ($r.file -ne 'docker-compose.yml') { $t += " -FileCompose $($r.file)" }
    return $t
}

function Prova-Candidato($c) {
    $sha = $c.commit.ToLower()
    $slug = $c.progetto -replace '[^\w.-]+', '__'
    $minuscolo = $slug.ToLower() -replace '[^a-z0-9_-]', '-'
    $prog = 'e2ereplay-g-' + $minuscolo
    $dir = Join-Path $dirOut $slug
    $clone = Join-Path $Cartella "ricette\_gruppo\$slug"
    New-Item -ItemType Directory -Force -Path $dir, $clone | Out-Null
    $portaTest = @("$($c.porta_test)" -split '[ ,;]+' | Where-Object { $_ } | ForEach-Object { [int]$_ })
    $r = [ordered]@{ progetto = $c.progetto; commit = $sha; modalita = ''; file = ''; esito = ''; porte_http = ''; porta_test = "$($c.porta_test)"; porta_test_ok = ''; build_s = ''; contenitori = ''; nota = ''; rete_contenitore = ''; servizio = ''; porta_interna_test = ''; suite = ''; test_passati = ''; test_falliti = ''; utilizzabile = ''; campagna = ''; ciclo_suggerito = '' }
    $cronoTotale = [Diagnostics.Stopwatch]::StartNew()
    $avviato = $false
    try {
        # 1. Albero dei file del commit (senza scaricare i file) e scelta della ricetta
        if (-not (Test-Path -LiteralPath (Join-Path $clone '.git'))) {
            git init -q $clone
            git -C $clone remote add origin "https://github.com/$($c.progetto).git"
        }
        git -C $clone fetch -q --depth=1 --filter=blob:none origin $sha 2>$null
        if ($LASTEXITCODE -ne 0) { git -C $clone fetch -q --depth=1 origin $sha 2>$null }
        if ($LASTEXITCODE -ne 0) { $r.esito = 'commit_non_raggiungibile'; return }
        $percorsi = @(git -C $clone ls-tree -r --name-only FETCH_HEAD 2>$null)
        $ric = Scegli-Ricetta $percorsi $Annidati.IsPresent
        if (-not $ric.Compose -and -not $ric.Dockerfile) {
            if ($ric.Altri.Count) { $r.esito = 'nessuna_ricetta_alla_radice'; $r.nota = 'altri file Docker: ' + ($ric.Altri -join '; ') + ' (con -Annidati si provano)' }
            else { $r.esito = 'nessun_file_docker_utile'; $r.nota = 'nessun file Docker fuori da esempi e documentazione' }
            return
        }
        $erroreCheckout = git -C $clone -c core.autocrlf=false -c core.longpaths=true checkout -q -f --detach FETCH_HEAD 2>&1
        if ($LASTEXITCODE -ne 0) {
            $r.esito = 'checkout_fallito'
            $r.nota = 'git checkout: ' + ((@($erroreCheckout | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) | Select-Object -First 2) -join ' / ')
            if ($r.nota -match 'invalid path') { $r.nota += ' (Windows non puo creare file con alcuni caratteri nel nome, per esempio * ? : < > | o uno spazio finale: succede con il checkout sul PC, non in Linux)' }
            return
        }

        # 2. Compose che costruisce qualcosa e non chiede privilegi sul PC, altrimenti Dockerfile
        $usaCompose = $false
        if ($ric.Compose) {
            $testo = Get-Content -LiteralPath (Join-Path $clone $ric.Compose) -Raw
            $haBuild = $testo -match '(?m)^\s*build\s*:'
            $insicuro = ($testo -match '(?im)^\s*privileged\s*:\s*[\x27\x22]?true') -or ($testo -match '/var/run/docker\.sock') -or ($testo -match '(?im)^\s*pid\s*:\s*[\x27\x22]?host')
            if ($haBuild -and -not $insicuro) { $usaCompose = $true }
            elseif ($insicuro -and -not $ric.Dockerfile) { $r.esito = 'saltata_per_sicurezza'; $r.file = $ric.Compose; return }
            elseif (-not $haBuild -and -not $ric.Dockerfile) { $r.esito = 'compose_solo_immagini'; $r.file = $ric.Compose; $r.nota = 'nessun servizio con build, nessun Dockerfile'; return }
        }
        $log = Join-Path $dir 'build.log'
        $logErr = Join-Path $dir 'build-errori.log'
        $avviato = $true
        $cronoBuild = [Diagnostics.Stopwatch]::StartNew()
        if ($usaCompose) {
            $r.modalita = 'compose'
            $r.file = $ric.Compose
            if ($CopiaEsempiEnv) {
                $dirCompose = Split-Path (Join-Path $clone $ric.Compose) -Parent
                if (-not (Test-Path -LiteralPath (Join-Path $dirCompose '.env'))) {
                    foreach ($e in @('.env.example', '.env.sample', '.env.template', '.env.dist', 'example.env')) {
                        if (-not (Test-Path -LiteralPath (Join-Path $dirCompose '.env')) -and (Test-Path -LiteralPath (Join-Path $dirCompose $e))) {
                            Copy-Item -LiteralPath (Join-Path $dirCompose $e) -Destination (Join-Path $dirCompose '.env')
                            $r.nota = "copiato .env da $e (preparazione manuale dichiarata). "
                        }
                    }
                }
            }
            if ($opzArgs.Count) {
                # Scelta a mano dichiarata (-ArgomentiBuild): prima la build con gli argomenti, poi l'avvio senza ricostruire
                $r.nota += 'argomenti di build scelti a mano: ' + ($ArgomentiBuild -join ' ') + '. '
                $codice = Esegui-Con-Limite (@('compose', '--progress', 'plain', '-f', $ric.Compose, '-p', $prog, 'build') + $opzArgs) $clone $log $logErr
                if ($codice -eq '0') {
                    $logAvvio = Join-Path $dir 'avvio.log'
                    $logErrAvvio = Join-Path $dir 'avvio-errori.log'
                    $codice = Esegui-Con-Limite @('compose', '-f', $ric.Compose, '-p', $prog, 'up', '-d') $clone $logAvvio $logErrAvvio
                    if ($codice -ne '0') { $logErr = $logErrAvvio }
                }
            } else {
                # --progress plain: senza, Compose nasconde l'output del passo che fallisce (i test di una build, apt-get, ...)
                $codice = Esegui-Con-Limite @('compose', '--progress', 'plain', '-f', $ric.Compose, '-p', $prog, 'up', '-d', '--build') $clone $log $logErr
            }
            $filtro = "label=com.docker.compose.project=$prog"
        } else {
            $r.modalita = 'dockerfile'
            $r.file = $ric.Dockerfile
            $nome = $prog
            if ($opzArgs.Count) { $r.nota += 'argomenti di build scelti a mano: ' + ($ArgomentiBuild -join ' ') + '. ' }
            $codice = Esegui-Con-Limite (@('build', '-t', $prog) + $opzArgs + @('-f', $ric.Dockerfile, '.')) $clone $log $logErr
            if ($codice -ne '0' -and $codice -ne 'timeout' -and $ric.Dockerfile.Contains('/') -and (Contesto-Mancante $logErr)) {
                # Monorepo: i Dockerfile in sottocartelle spesso si costruiscono con la loro cartella (o quella sopra) come contesto, non con la radice
                $primoErrore = Ultima-Riga $logErr
                $cartellaDf = $ric.Dockerfile.Substring(0, $ric.Dockerfile.LastIndexOf('/'))
                $contesti = @($cartellaDf)
                if ($cartellaDf.Contains('/')) { $contesti += $cartellaDf.Substring(0, $cartellaDf.LastIndexOf('/')) }
                foreach ($contesto in $contesti) {
                    $codice = Esegui-Con-Limite (@('build', '-t', $prog) + $opzArgs + @('-f', $ric.Dockerfile, $contesto)) $clone $log $logErr
                    if ($codice -eq '0') { $r.nota += "build riuscita con il contesto $contesto (dalla radice mancavano file: $primoErrore). "; break }
                    if ($codice -eq 'timeout') { break }
                }
                if ($codice -ne '0') { $r.nota += "provati i contesti $($contesti -join ', ') dopo l'errore dalla radice ($primoErrore). " }
            }
            if ($codice -eq '0') {
                $esitoRun = docker run -d -P --name $nome $prog 2>&1
                if ($LASTEXITCODE -ne 0) {
                    $codice = "run_$LASTEXITCODE"
                    # Il messaggio di docker run (porta occupata, nome gia in uso, eseguibile non trovato, ...) resta in avvio-errori.log e nella nota
                    $logErr = Join-Path $dir 'avvio-errori.log'
                    ($esitoRun | Out-String) | Set-Content -LiteralPath $logErr -Encoding UTF8
                }
            }
            $filtro = 'name=^' + $nome + '$'
        }
        $r.build_s = [string][int]$cronoBuild.Elapsed.TotalSeconds
        if ($codice -ne '0') {
            $errore = $(if ("$codice" -like 'run_*') { Prima-Riga $logErr } else { Ultima-Riga $logErr })
            if ($codice -eq 'timeout') { $r.esito = 'build_timeout' }
            elseif ("$errore" -match 'env file|\.env|variable is not set|required variable|is required') { $r.esito = 'manca_env' }
            elseif ("$codice" -like 'run_*') { $r.esito = 'avvio_fallito' }
            else { $r.esito = 'build_fallita' }
            $r.nota += "codice $codice. $errore"
            $causa = Prima-Causa @($logErr, $log)
            if ($causa -and $causa -ne $errore) { $r.nota += " Prima riga di errore nel log: $causa" }
            return
        }

        # 3. Qualche porta pubblicata risponde?
        $att = Attendi-Risposta $filtro $portaTest
        $r.contenitori = "$($att.Contenitori.Count)"
        $r.porte_http = (@($att.Rispondono.Keys | Sort-Object) -join ' ')
        $dentroTutte = @(@($att.Dentro.Values | ForEach-Object { $_ }) | Sort-Object -Unique)
        $portaTestOk = @($portaTest | Where-Object { $att.Rispondono.ContainsKey($_) -or ($dentroTutte -contains $_) })
        $r.porta_test_ok = if ($portaTestOk.Count) { 'si' } elseif ($portaTest.Count) { 'no' } else { '' }
        $attivi = @($att.Contenitori | Where-Object { $_.Stato -in @('running', 'restarting', 'created') })
        $parte = ($att.Rispondono.Count -gt 0) -or ($dentroTutte.Count -gt 0)
        if ($parte -and $portaTestOk.Count) { $r.esito = 'avviata_porta_test' }
        elseif ($parte) { $r.esito = 'avviata' }
        elseif ($att.Contenitori.Count -eq 0) { $r.esito = 'nessun_contenitore' }
        elseif ($attivi.Count -eq 0) {
            $r.esito = 'contenitori_usciti'
            $r.nota += 'uscita: ' + ((@($att.Contenitori | ForEach-Object { "$($_.Nome)=$($_.Uscita)" })) -join ', ')
        } else {
            $r.esito = 'in_esecuzione_senza_risposta'
            $r.nota += 'porte pubblicate: ' + $(if (@($att.Contenitori | ForEach-Object { $_.Porte }).Count) { (@($att.Contenitori | ForEach-Object { $_.Porte }) -join ' ') } else { 'nessuna' })
        }

        if (@($att.Ignorati).Count) { $r.nota += 'ignorati (database o code): ' + (@($att.Ignorati) -join ', ') + '. ' }
        if ($att.Dentro.Count) { $r.nota += 'in ascolto dentro il contenitore: ' + ((@($att.Dentro.Keys | Sort-Object) | ForEach-Object { "$_=" + (@($att.Dentro[$_]) -join '/') }) -join ', ') + '. ' }

        # 3b. Con -ConTest: i test contro l'applicazione che risponde, prima di spegnerla
        if ($ConTest -and $parte) {
            $bersagli = @(Scegli-Bersagli $att $portaTest | Select-Object -First $MaxContenitori)
            if ($bersagli.Count -eq 0) { $r.suite = 'nessun_contenitore_attivo' }
            foreach ($bersaglio in $bersagli) {
                $r.rete_contenitore = $bersaglio.Nome
                $r.servizio = $bersaglio.Servizio
                $r.porta_interna_test = $(if (@(@(Elenco $bersaglio.Interne) + @(Elenco $bersaglio.InAscolto) | Where-Object { $portaTest -contains $_ }).Count) { 'si' } else { 'no' })
                Esegui-Suite $c $sha $slug $bersaglio $r
                $r.nota += "suite con $($bersaglio.Nome): $($r.suite). "
                if ($r.utilizzabile -eq 'si') { $r.ciclo_suggerito = Ciclo-Suggerito $c $sha $r $bersaglio $att; break }
            }
        }

        # 4. Stato e log prima della pulizia
        if ($usaCompose) {
            Push-Location $clone
            try {
                docker compose -f $ric.Compose -p $prog ps -a *> (Join-Path $dir 'ps.txt')
                docker compose -f $ric.Compose -p $prog logs --no-color --tail 120 *> (Join-Path $dir 'logs.txt')
            } finally { Pop-Location }
        } else {
            docker ps -a --filter $filtro *> (Join-Path $dir 'ps.txt')
            docker logs --tail 120 $nome *> (Join-Path $dir 'logs.txt')
        }
    } catch {
        $r.nota += "eccezione: $($_.Exception.Message)"
    } finally {
        # Pulizia anche se qualcosa e andato storto
        if ($avviato) {
            if ($r.modalita -eq 'compose') {
                Push-Location $clone
                try { docker compose -f $r.file -p $prog down -v --remove-orphans --rmi local *> (Join-Path $dir 'down.log') } finally { Pop-Location }
            } else {
                docker rm -f $prog *> $null
                docker rmi -f $prog *> $null
            }
        }
        if (-not $TieniCache) { docker builder prune -f *> $null }
        if (-not $TieniCloni) { Pulisci-Cartella $clone }
        $cronoTotale.Stop()
        if (-not $r.esito) { $r.esito = 'errore_dello_script' }
        [pscustomobject]$r | Export-Csv -LiteralPath $fileRiep -Append -NoTypeInformation -Encoding UTF8
        Write-Host ("    {0}  {1}  porte {2}  {3} s  {4}{5}" -f $r.esito, $r.modalita, $r.porte_http, [int]$cronoTotale.Elapsed.TotalSeconds, $r.nota, $(if ($r.suite) { "  suite: $($r.suite)" } else { '' }))
    }
}

$inizio = Get-Date
$n = 0
foreach ($c in $coda) {
    $n++
    if ((Get-Date) -gt $inizio.AddHours($OreMax)) { Write-Host "Limite di $OreMax ore raggiunto: mi fermo. Per continuare: -Riprendi."; break }
    if ($MinLiberoGB -gt 0 -and (Spazio-Libero-GB) -lt $MinLiberoGB) {
        Write-Host "Spazio libero $(Spazio-Libero-GB) GB, meno di ${MinLiberoGB}: pulisco la cache di build e le immagini scaricate da questo lancio."
        Libera-Spazio-Docker
        if ((Spazio-Libero-GB) -lt $MinLiberoGB) {
            Write-Host "!! Spazio insufficiente anche dopo la pulizia ($(Spazio-Libero-GB) GB liberi, minimo $MinLiberoGB): mi fermo prima di $($c.progetto). Libera spazio (se Docker Desktop ha ingrandito il suo disco virtuale va ristretto: vedi la guida) e rilancia con -Riprendi." -ForegroundColor Yellow
            break
        }
    }
    Write-Host "=== [$n/$($coda.Count)] $($c.progetto) $(Get-Date -Format HH:mm)"
    Prova-Candidato $c
}

# Riepilogo
if (Test-Path -LiteralPath $fileRiep) {
    $righe = @(Import-Csv -LiteralPath $fileRiep)
    $conteggi = @($righe | Group-Object esito | Sort-Object Count -Descending)
    $partite = @($righe | Where-Object { $_.esito -in @('avviata', 'avviata_porta_test') })
    $conSuite = @($righe | Where-Object { $_.suite })
    $utili = @($righe | Where-Object { $_.utilizzabile -eq 'si' })
    $nota = 'Parte non vuol dire utilizzabile: la suite non e stata eseguita (si fa con -ConTest).'
    if ($conSuite.Count) { $nota = "Suite eseguita su $($conSuite.Count) applicazioni avviate; con almeno un test passato, cioe con una baseline utilizzabile con il solo Docker: $($utili.Count)." }
    $md = @('# Prova a gruppo delle ricette Docker', '', "Provati: $($righe.Count). Con una porta che risponde: $($partite.Count). Di cui sulla porta dei test: $(@($righe | Where-Object { $_.esito -eq 'avviata_porta_test' }).Count).", '',
        $nota, '', '| Esito | Repository |', '| --- | ---: |')
    foreach ($g in $conteggi) { $md += "| $($g.Name) | $($g.Count) |" }
    $md += ''
    foreach ($g in $conteggi) { $md += "## $($g.Name)"; $md += ''; foreach ($x in $g.Group) { $md += "- $($x.progetto) ($($x.modalita) $($x.file)) porte: $($x.porte_http) $($x.nota)" }; $md += '' }
    if ($conSuite.Count) {
        $md += '## Suite eseguita contro le applicazioni avviate'
        $md += ''
        $md += '| Repository | Modalita | Suite | Utilizzabile | Ciclo suggerito |'
        $md += '| --- | --- | --- | --- | --- |'
        foreach ($x in $conSuite) { $md += "| $($x.progetto) | $($x.modalita) | $($x.suite) | $($x.utilizzabile) | $($x.ciclo_suggerito) |" }
        $md += ''
    }
    $md | Set-Content -LiteralPath (Join-Path $dirOut 'riepilogo.md') -Encoding UTF8
    Write-Host ''
    $conteggi | Select-Object Count, Name | Format-Table -AutoSize | Out-String | Write-Host
    $testo = "Provati $($righe.Count); con una porta che risponde $($partite.Count)."
    if ($conSuite.Count) { $testo += " Con la suite: $($conSuite.Count); con almeno un test passato: $($utili.Count)." }
    Write-Host "$testo Riepilogo: $dirOut"
}
docker system df
