<#
E2EReplay - riesegue i test E2E (Playwright) di un'applicazione su una serie di versioni storiche, dentro Docker,
e misura se continuano a passare quando il file del test non cambia.

Il modo piu semplice: doppio clic su E2EReplay.cmd (menu guidato). Da PowerShell, nella cartella dello strumento:
  .\E2EReplay.ps1                                   menu guidato (chiede cosa fare)
  .\E2EReplay.ps1 prova                             prova rapida: una piccola applicazione, poche versioni
  .\E2EReplay.ps1 campagna                          le applicazioni del catalogo: esegue, ripete i fallimenti, prepara il riepilogo
  .\E2EReplay.ps1 campagna -Solo 'quilljs/quill' -Versioni 5
  .\E2EReplay.ps1 campagna -Riprendi                riprende l'ultima campagna interrotta (salta le applicazioni gia concluse)
  .\E2EReplay.ps1 finestre -Campagna ultima         riepilogo (apre la pagina HTML); anche: tutte, oppure replay-AAAAMMGG-HHMMSS
  .\E2EReplay.ps1 ripeti -Campagna ultima -Volte 5 -Cosa iniziali       ripete i fallimenti (transizioni, iniziali, baseline, tutti)
  .\E2EReplay.ps1 confronta -Campagna replay-A,replay-B                 stessi test e versioni: gli esiti cambiano tra due campagne?
  .\E2EReplay.ps1 esegui -Solo 'arnog/mathlive' -Workers 4              sonda a quattro worker (campagna separata)
  .\E2EReplay.ps1 esegui -Caso mathlive-cache-json                      controllo positivo (poi: controllo -Campagna ultima)
  .\E2EReplay.ps1 verifica | catalogo | audit | costruisci | shell
  .\E2EReplay.ps1 campagna -Solo 'ng-bootstrap/ng-bootstrap' -MassimoTest 210 -AppMin 60       suite con piu di 100 test

I risultati stanno in <cartella dello strumento>\risultati (-Risultati per cambiarla). Cloni, cache npm e browser stanno nel volume Docker
"e2ereplay-lavoro" (veloce perche non passa dal disco di Windows; "docker volume rm e2ereplay-lavoro" riparte da zero).
-SoloMostra stampa il comando equivalente senza eseguirlo (modo guidato).
#>
param(
    [Parameter(Position = 0)][ValidateSet('', 'guidato', 'prova', 'costruisci', 'verifica', 'scegli', 'esegui', 'finestre', 'ripeti', 'controllo', 'audit', 'confronta', 'catalogo', 'campagna', 'shell')][string]$Comando = '',
    [string[]]$Solo = @(),
    [ValidateSet('', 'eseguibili')][string]$Lotto = '',
    [double]$Ore = 0,
    [int]$MaxApp = 0,
    [int]$Versioni = -1,
    [int]$InstallazioneMin = 0,
    [int]$AppMin = 0,
    [int]$MassimoTest = 0,
    [int]$Volte = 0,
    [string]$Cosa = '',
    [string]$Caso = '',
    [string]$Modo = '',
    [switch]$PulisciVersione,
    [switch]$Riprendi,
    [int]$Workers = 0,
    [string]$Rete = '',
    [string]$Classi = '',
    [string[]]$Campagna = @(),
    [string]$Risultati = '',
    [ValidateSet('bookworm', 'bullseye')][string]$Debian = 'bookworm',
    [string]$Immagine = '',
    [string]$Volume = 'e2ereplay-lavoro',
    [switch]$SoloMostra,
    [switch]$NonAprire
)
$ErrorActionPreference = 'Continue'   # gli errori dei programmi esterni si controllano con $LASTEXITCODE
$strumento = $PSScriptRoot

# --- Controlli iniziali sulla cartella dello strumento -------------------------------------------------------------------------------
if ($strumento -match '\.zip(\\|$)') { throw 'Lo strumento e dentro uno ZIP: estrai prima tutto (tasto destro, Estrai tutto) e riprova dalla cartella estratta.' }
if (-not (Test-Path -LiteralPath (Join-Path $strumento 'e2ereplay.cjs'))) { throw "e2ereplay.cjs non trovato in ${strumento}: E2EReplay.ps1 deve stare nella cartella dello strumento." }
if ($strumento.Contains(',')) { throw 'Il percorso della cartella contiene una virgola (Docker non la accetta): sposta lo strumento in una cartella senza virgole, per esempio C:\E2EReplay.' }
$versione = (Get-Content -LiteralPath (Join-Path $strumento 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if (-not $Immagine) { $Immagine = $(if ($Debian -eq 'bullseye') { "e2ereplay:$versione-bullseye" } else { "e2ereplay:$versione" }) }
if (-not $Risultati) { $Risultati = Join-Path $strumento 'risultati' }
if (-not [IO.Path]::IsPathRooted($Risultati)) { $Risultati = Join-Path (Get-Location).Path $Risultati }
# Opzioni globali da passare identiche quando lo script richiama se stesso
$globali = @{}
foreach ($k in @('Risultati', 'Immagine', 'Volume', 'Debian')) { if ($PSBoundParameters.ContainsKey($k)) { $globali[$k] = $PSBoundParameters[$k] } }

# --- Funzioni comuni -----------------------------------------------------------------------------------------------------------------
# Docker Desktop.exe: installazione predefinita, per utente, oppure ricavato dalla posizione di docker.exe (...\Docker\resources\bin\docker.exe)
function Trova-DockerDesktop {
    $cand = @()
    foreach ($b in @($env:ProgramFiles, $env:ProgramW6432, ${env:ProgramFiles(x86)}, $(if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs' }))) {
        if ($b) { $cand += (Join-Path $b 'Docker\Docker\Docker Desktop.exe'); $cand += (Join-Path $b 'DockerDesktop\Docker Desktop.exe') }
    }
    $cmd = Get-Command docker -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { $cand += (Join-Path (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $cmd.Source))) 'Docker Desktop.exe') }
    foreach ($c in $cand) { if (Test-Path -LiteralPath $c) { return $c } }
    return $null
}

# Nel modo guidato: se Docker e spento lo si avvia subito, mentre la persona risponde alle domande (l'attesa vera e in Assicura-Docker).
function Avvia-DockerInAnticipo {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return }
    docker info --format '{{.OSType}}' *> $null
    if ($LASTEXITCODE -eq 0) { return }
    $exe = Trova-DockerDesktop
    if ($exe) {
        Write-Host 'Docker Desktop non e attivo: lo avvio adesso, mentre rispondi alle domande.'
        try { Start-Process -FilePath $exe } catch { }
    }
}

function Assicura-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker non e installato. Installa Docker Desktop (https://www.docker.com/products/docker-desktop/), avvialo e riprova.'
    }
    $os = docker info --format '{{.OSType}}' 2>$null
    if ($LASTEXITCODE -ne 0) {
        $exe = Trova-DockerDesktop
        if ($exe) {
            Write-Host 'Docker Desktop non e attivo: lo avvio.'
            try { Start-Process -FilePath $exe } catch { Write-Host "Avvio non riuscito: $($_.Exception.Message)" }
        } else {
            Write-Host 'Docker non risponde e non trovo Docker Desktop da avviare: avvialo tu dal menu Start.' -ForegroundColor Yellow
        }
        Write-Host 'Aspetto che Docker sia pronto (fino a 3 minuti; Ctrl+C per annullare)...'
        for ($i = 0; $i -lt 36 -and $LASTEXITCODE -ne 0; $i++) { Start-Sleep -Seconds 5; $os = docker info --format '{{.OSType}}' 2>$null }
    }
    if ($LASTEXITCODE -ne 0) { throw 'Docker non risponde dopo 3 minuti: se Docker Desktop e aperto ma l''icona non e ferma, riavvialo dal menu dell''icona (Restart); poi riprova.' }
    if ($os -ne 'linux') { throw 'Docker Desktop e in modalita Windows containers: dal menu dell''icona Docker scegli "Switch to Linux containers" e riprova.' }
    $mem = docker info --format '{{.MemTotal}}' 2>$null
    if ($LASTEXITCODE -eq 0 -and $mem -match '^\d+$' -and [double]$mem -lt 6GB) {
        Write-Host ('ATTENZIONE: a Docker sono assegnati solo {0:N1} GB di memoria: le applicazioni grandi possono fallire. Aumentala in Docker Desktop (Settings, Resources).' -f ([double]$mem / 1GB)) -ForegroundColor Yellow
    }
}

# Informazioni sul PC (Windows, processore, memoria, PowerShell) e su Docker Desktop (versione, CPU e memoria assegnate al motore), per documentare l'ambiente.
# Ogni voce e in un blocco a parte: se una non si legge, le altre restano e la campagna non si ferma.
function Info-Host {
    $r = @()
    try {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop
        $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction SilentlyContinue
        $rilascio = if ($cv -and $cv.DisplayVersion) { "$($cv.DisplayVersion)" } elseif ($cv -and $cv.ReleaseId) { "$($cv.ReleaseId)" } else { 'rilascio non letto' }
        $revisione = if ($cv -and $null -ne $cv.UBR) { ".$($cv.UBR)" } else { '' }
        $r += "  Windows: $($os.Caption) $rilascio, versione $($os.Version)$revisione (build $($os.BuildNumber)), $($os.OSArchitecture)"
        $r += "  Memoria del PC: $([Math]::Round($os.TotalVisibleMemorySize / 1MB, 1)) GB"
    } catch { $r += "  Windows: non letto ($($_.Exception.Message))" }
    try {
        $cpu = @(Get-CimInstance -ClassName Win32_Processor -ErrorAction Stop)[0]
        $nomeCpu = "$($cpu.Name)".Trim()
        $r += "  Processore: $nomeCpu, $($cpu.NumberOfCores) core, $($cpu.NumberOfLogicalProcessors) logici"
    } catch { $r += '  Processore: non letto' }
    $r += "  PowerShell: $($PSVersionTable.PSVersion)"
    try {
        $dd = @(docker version 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -match 'Docker Desktop' })
        $r += "  Docker Desktop: $(if ($dd.Count -gt 0) { $dd[0].Trim() } else { 'versione non riportata da docker version' })"
        $info = "$(docker info --format '{{.NCPU}};{{.MemTotal}};{{.KernelVersion}};{{.OperatingSystem}}' 2>&1)" -split ';'
        if ($info.Count -ge 4 -and $info[0] -match '^\d+$') {
            $r += "  Assegnati al motore Docker: $($info[0]) CPU, $([Math]::Round([double]$info[1] / 1GB, 1)) GB di memoria; kernel $($info[2]); $($info[3])"
        } else { $r += '  Assegnati al motore Docker: non letti' }
    } catch { $r += '  Docker Desktop: non letto' }
    return $r
}

function Costruisci-Immagine {
    Write-Host "Costruisco l'immagine $Immagine (serve solo la prima volta o dopo un aggiornamento: 5-15 minuti, serve internet)..."
    docker build --build-arg "BASE=node:20.11.1-$Debian" -t $Immagine -f (Join-Path $strumento 'docker\Dockerfile') (Join-Path $strumento 'docker')
    if ($LASTEXITCODE -ne 0) { throw 'Costruzione dell''immagine non riuscita (controlla la connessione e riprova).' }
}

function Elenco-Campagne {
    if (-not (Test-Path -LiteralPath $Risultati)) { return @() }
    $out = @()
    foreach ($d in (Get-ChildItem -LiteralPath $Risultati -Directory | Where-Object { $_.Name -match '^(replay|facile)-' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'app')) } | Sort-Object Name -Descending)) {
        $info = ''
        $conf = Join-Path $d.FullName 'configurazione-usata.json'
        if (Test-Path -LiteralPath $conf) {
            try { $c = Get-Content -LiteralPath $conf -Raw | ConvertFrom-Json; $info = ", $(([string]$c.versioneStrumento).Split(' ')[0]), $($c.workers) worker" } catch { $info = '' }
        }
        $n = @(Get-ChildItem -LiteralPath (Join-Path $d.FullName 'app') -Directory).Count
        $out += [pscustomobject]@{ Nome = $d.Name; Testo = ('{0}  ({1} applicazioni{2})' -f $d.Name, $n, $info) }
    }
    return $out
}

# Dalla campagna da riprendere: applicazioni (scelta.json), versioni storiche e worker usati (configurazione-usata.json)
function Info-Campagna([string]$nome) {
    $r = @{ Solo = @(); Versioni = -1; Workers = 0 }
    $dir = Join-Path $Risultati $nome
    try { $r.Solo = @((Get-Content -LiteralPath (Join-Path $dir 'scelta.json') -Raw -Encoding UTF8 | ConvertFrom-Json) | ForEach-Object { $_.progetto }) } catch { }
    try {
        $c = Get-Content -LiteralPath (Join-Path $dir 'configurazione-usata.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $r.Versioni = [int]$c.budget.massimoVersioni
        $r.Workers = [int]$c.workers
    } catch { }
    return $r
}

function Apri-Riepilogo {
    if ($NonAprire -or [Console]::IsInputRedirected) { return }
    try {
        $p = Join-Path $Risultati 'ultimo-riepilogo.txt'
        if (-not (Test-Path -LiteralPath $p)) { return }
        $f = Join-Path $Risultati ((Get-Content -LiteralPath $p -Raw).Trim())
        if (Test-Path -LiteralPath $f) { Write-Host "Apro il riepilogo: $f"; Start-Process -FilePath $f }
    } catch { }
}

# --- Modo guidato -------------------------------------------------------------------------------------------------------------------
function Leggi([string]$testo) {
    if ([Console]::IsInputRedirected) {
        $r = [Console]::In.ReadLine()
        if ($null -eq $r) { throw 'Input terminato' }
        Write-Host "$testo $r"
        return $r
    }
    return (Read-Host $testo)
}

function Scegli([string]$titolo, [string[]]$voci, [int]$predefinito = 1) {
    Write-Host ''
    Write-Host $titolo -ForegroundColor Cyan
    for ($i = 0; $i -lt $voci.Count; $i++) { Write-Host ('  {0}) {1}' -f ($i + 1), $voci[$i]) }
    while ($true) {
        $r = (Leggi "Scelta [$predefinito]").Trim()
        if ($r -eq '') { return $predefinito }
        $n = 0
        if ([int]::TryParse($r, [ref]$n) -and $n -ge 1 -and $n -le $voci.Count) { return $n }
        Write-Host 'Numero non valido.' -ForegroundColor Yellow
    }
}

function Numero([string]$domanda, [double]$predefinito, [double]$min, [double]$max) {
    while ($true) {
        $r = (Leggi "$domanda [$predefinito]").Trim().Replace(',', '.')
        if ($r -eq '') { return $predefinito }
        $n = 0.0
        if ([double]::TryParse($r, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$n) -and $n -ge $min -and $n -le $max) { return $n }
        Write-Host "Inserire un numero tra $min e $max." -ForegroundColor Yellow
    }
}

# (Il nome "Si" e un alias di Set-Item in PowerShell: le funzioni con quel nome non verrebbero mai chiamate.)
function ChiediSiNo([string]$domanda, [bool]$predefinito) {
    $d = if ($predefinito) { 'S/n' } else { 's/N' }
    while ($true) {
        $r = (Leggi "$domanda [$d]").Trim().ToLower()
        if ($r -eq '') { return $predefinito }
        if ($r -in @('s', 'si', 'y', 'yes')) { return $true }
        if ($r -in @('n', 'no')) { return $false }
    }
}

function Quota($v) {
    $s = [string]$v
    if ($s -match "[\s,;/\\]") { return "'" + $s.Replace("'", "''") + "'" }
    return $s
}

function Scegli-Campagna([string]$titolo, [switch]$ConTutte) {
    $el = @(Elenco-Campagne)
    if ($el.Count -eq 0) { Write-Host "Nessuna campagna in ${Risultati}: eseguirne prima una (o indicare la cartella con -Risultati)." -ForegroundColor Yellow; exit 1 }
    $voci = @($el | Select-Object -First 12 | ForEach-Object { $_.Testo })
    if ($ConTutte) { $voci += 'Tutte (riepilogo unico, una riga per applicazione)' }
    $n = Scegli $titolo $voci 1
    if ($ConTutte -and $n -eq $voci.Count) { return 'tutte' }
    return $el[$n - 1].Nome
}

function Catalogo-Applicazioni {
    $file = Join-Path $strumento 'dati\applicazioni_eseguibili.json'
    if (-not (Test-Path -LiteralPath $file)) { throw "Catalogo non trovato: $file" }
    return @((Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json).applicazioni)
}

function Guidato {
    $p = [ordered]@{}
    Write-Host ''
    Write-Host "E2EReplay $versione - modo guidato" -ForegroundColor Green
    Write-Host 'Riesegue i test E2E (Playwright) su versioni storiche e misura se continuano a passare quando il loro file non cambia.'
    Write-Host 'Invio sceglie il valore tra parentesi quadre.'
    $scelta = Scegli 'Che cosa vuoi fare?' @(
        'Prova rapida: una piccola applicazione, poche versioni (per vedere come funziona)',
        'Campagna sulle applicazioni del catalogo (molte ore)',
        'Campagna su applicazioni scelte da me',
        'Riprendere l''ultima campagna interrotta',
        'Vedere i risultati: riepilogo delle finestre (pagina HTML)',
        'Altro: ripetere i fallimenti, confrontare campagne, sonda a 4 worker, controllo positivo, verifica dell''ambiente...') 1
    $comando = ''
    switch ($scelta) {
        1 { $comando = 'prova' }
        2 { $comando = 'campagna'; $p['Lotto'] = 'eseguibili'; ParametriCampagna $p 12 }
        3 {
            $comando = 'campagna'
            $nomi = (Leggi 'Applicazioni: owner/repo separati da virgola (Invio = sceglierne una dal catalogo)').Trim()
            if ($nomi -eq '') {
                $cat = Catalogo-Applicazioni
                $n = Scegli 'Quale applicazione?' @($cat | ForEach-Object { '{0}  ({1}, {2})' -f $_.progetto, $_.modoEsecuzione, $_.codice }) 1
                $p['Solo'] = $cat[$n - 1].progetto
                ParametriCampagna $p 2
            } else {
                while ($nomi -notmatch '^[\w.\-]+/[\w.\-]+(\s*,\s*[\w.\-]+/[\w.\-]+)*$') {
                    Write-Host 'Formato: owner/repo, owner/repo ...' -ForegroundColor Yellow
                    $nomi = (Leggi 'Applicazioni: owner/repo separati da virgola').Trim()
                }
                $lista = @($nomi -split '\s*,\s*' | Where-Object { $_ })
                $p['Solo'] = ($lista -join ',')
                ParametriCampagna $p ([Math]::Max(2, [Math]::Ceiling($lista.Count * 0.75)))
            }
        }
        4 { $comando = 'campagna'; $p['Riprendi'] = $true; Write-Host '  Riprende la campagna piu recente con le stesse applicazioni e versioni: salta quelle gia concluse.' }
        5 { $comando = 'finestre'; $p['Campagna'] = Scegli-Campagna 'Quale campagna?' -ConTutte }
        6 {
            $s = Scegli 'Che cosa?' @(
                'Ripetere i fallimenti di una campagna gia eseguita',
                'Confrontare due campagne (per esempio 1 contro 4 worker)',
                'Sonda a quattro worker (indipendenza dei test) su applicazioni scelte da me',
                'Controllo positivo: il caso noto di MathLive (regressione documentata)',
                'Verificare l''ambiente (Docker, Git, Node, rete)',
                'Elenco delle applicazioni del catalogo',
                'Audit dei file costruiti rimasti nei cloni',
                'Ricostruire l''immagine Docker',
                'Aprire una shell dentro il contenitore') 1
            switch ($s) {
                1 {
                    $comando = 'ripeti'
                    $p['Campagna'] = Scegli-Campagna 'Quale campagna?'
                    $c = Scegli 'Quali fallimenti ripetere?' @('Le transizioni passa->fallisce', 'I test falliti dall''inizio (prima osservazione della finestra)', 'I test falliti alla baseline', 'Transizioni e falliti alla baseline') 1
                    $p['Cosa'] = @('transizioni', 'iniziali', 'baseline', 'tutti')[$c - 1]
                    $p['Volte'] = [int](Numero 'Tentativi per versione' 5 1 20)
                    if ((Scegli 'Come ripetere?' @('Solo i test falliti (veloce)', 'L''intera suite (stesso assetto della campagna, piu lento)') 1) -eq 2) { $p['Modo'] = 'suite' }
                }
                2 {
                    $comando = 'confronta'
                    $a = Scegli-Campagna 'Prima campagna (A)?'
                    $b = Scegli-Campagna 'Seconda campagna (B), o tutte le altre?' -ConTutte
                    $p['Campagna'] = "$a,$b"
                }
                3 {
                    $comando = 'esegui'
                    $nomi = ''
                    while ($nomi -notmatch '^[\w.\-]+/[\w.\-]+(\s*,\s*[\w.\-]+/[\w.\-]+)*$') { $nomi = (Leggi 'Applicazioni: owner/repo separati da virgola').Trim() }
                    $p['Solo'] = (@($nomi -split '\s*,\s*' | Where-Object { $_ }) -join ',')
                    $p['Workers'] = 4
                    $p['Versioni'] = [int](Numero 'Versioni storiche per applicazione' 5 1 50)
                    Write-Host '  Campagna separata da quella di base (un worker): non entra nei conteggi unici; poi: confronta.' -ForegroundColor Yellow
                }
                4 { $comando = 'esegui'; $p['Caso'] = 'mathlive-cache-json'; Write-Host '  Esegue le quattro versioni note del caso MathLive (circa 20-30 minuti); poi: controllo -Campagna ultima.' }
                5 { $comando = 'verifica' }
                6 { $comando = 'catalogo' }
                7 { $comando = 'audit' }
                8 { $comando = 'costruisci' }
                9 { $comando = 'shell' }
            }
        }
    }
    return @{ Comando = $comando; Parametri = $p }
}

function ParametriCampagna($p, [double]$oreSuggerite) {
    $p['Versioni'] = [int](Numero 'Versioni storiche per applicazione (20 = valore di riferimento del protocollo, 5 = piu veloce)' 20 1 50)
    $o = Numero 'Budget totale in ore (30 minuti per applicazione, di piu per quelle con ricetta)' $oreSuggerite 0.5 72
    $p['Ore'] = $(if ($o -eq [Math]::Floor($o)) { [int]$o } else { $o })
    if (ChiediSiNo 'Opzioni avanzate (worker, limite di test per applicazione, albero pulito per ogni versione)?' $false) {
        $m = [int](Numero 'Limite di esecuzioni per applicazione (oltre, la raccolta si ferma; alzarlo allunga i tempi)' 100 10 1000)
        if ($m -ne 100) { $p['MassimoTest'] = $m }
        $w = [int](Numero 'Worker di Playwright (1 = protocollo di base; di piu = sonda separata)' 1 1 16)
        if ($w -gt 1) { $p['Workers'] = $w }
        if (ChiediSiNo 'Albero pulito e installazione da zero per ogni versione (piu lento)?' $false) { $p['PulisciVersione'] = $true }
    }
}

if ($Comando -eq '' -or $Comando -eq 'guidato') {
    if (-not $SoloMostra -and -not [Console]::IsInputRedirected) { Avvia-DockerInAnticipo }
    $g = Guidato
    $riga = '.\E2EReplay.ps1 ' + $g.Comando
    foreach ($k in $g.Parametri.Keys) {
        $v = $g.Parametri[$k]
        if ($v -is [bool]) { if ($v) { $riga += " -$k" } } else { $riga += " -$k " + (Quota $v) }
    }
    Write-Host ''
    Write-Host 'Comando equivalente:' -ForegroundColor Cyan
    Write-Host "COMANDO: $riga"
    if ($SoloMostra) { return }
    if ($g.Parametri.Contains('Ore') -and $g.Parametri['Ore'] -ge 2) {
        Write-Host "Puo richiedere fino a $($g.Parametri['Ore']) ore: lascia il PC acceso (senza sospensione) e non lanciare altri comandi Docker nel frattempo." -ForegroundColor Yellow
    }
    if (-not (ChiediSiNo 'Lo lancio?' $true)) { Write-Host 'Annullato.'; return }
    $h = @{}
    foreach ($k in $g.Parametri.Keys) { $h[$k] = $g.Parametri[$k] }
    foreach ($k in $globali.Keys) { $h[$k] = $globali[$k] }
    if ($NonAprire) { $h['NonAprire'] = $true }
    & $PSCommandPath $g.Comando @h
    return
}

# --- Prova rapida: una applicazione piccola (2 test, nessuna ricetta), baseline piu 3 versioni storiche ----------------------------------
if ($Comando -eq 'prova') {
    Write-Host 'Prova rapida: codyogden/killedbygoogle (2 test), baseline e 3 versioni storiche. La prima volta scarica browser e dipendenze.'
    $h = @{ Solo = @('codyogden/killedbygoogle'); Versioni = 3; Ore = 1 }
    foreach ($k in $globali.Keys) { $h[$k] = $globali[$k] }
    if ($NonAprire) { $h['NonAprire'] = $true }
    & $PSCommandPath 'campagna' @h
    return
}

# --- Campagna: esegui, ripeti le transizioni, ripeti i falliti dall'inizio, analizza le finestre --------------------------------------
# Accetta gli stessi parametri di "esegui"; le ripetizioni sono 5 per versione (-Volte per cambiarle).
if ($Comando -eq 'campagna') {
    $esclusi = @('Comando', 'Solo', 'Lotto', 'Ore', 'MaxApp', 'Versioni', 'InstallazioneMin', 'AppMin', 'Classi', 'Caso', 'PulisciVersione', 'Riprendi', 'Workers', 'MassimoTest', 'Cosa', 'Campagna', 'Volte', 'Modo', 'SoloMostra')
    $comuni = @{}
    foreach ($k in $PSBoundParameters.Keys) { if ($esclusi -notcontains $k) { $comuni[$k] = $PSBoundParameters[$k] } }
    $passoEsegui = @{}
    foreach ($k in $PSBoundParameters.Keys) { if (@('Comando', 'NonAprire', 'SoloMostra') -notcontains $k) { $passoEsegui[$k] = $PSBoundParameters[$k] } }
    $volte = if ($Volte -gt 0) { $Volte } else { 5 }
    $conWorkers = @{}
    if ($Workers -gt 0) { $conWorkers['Workers'] = $Workers }
    Write-Host '== Campagna, passo 1 di 4: esegui =='
    & $PSCommandPath 'esegui' @passoEsegui
    Write-Host '== Campagna, passo 2 di 4: ripetizione delle transizioni =='
    & $PSCommandPath 'ripeti' @comuni @conWorkers -Campagna 'ultima' -Cosa 'transizioni' -Volte $volte
    Write-Host "== Campagna, passo 3 di 4: ripetizione dei falliti dall'inizio =="
    & $PSCommandPath 'ripeti' @comuni @conWorkers -Campagna 'ultima' -Cosa 'iniziali' -Volte $volte
    Write-Host '== Campagna, passo 4 di 4: finestre =='
    & $PSCommandPath 'finestre' @comuni -Campagna 'ultima'
    return
}

# --- Da qui: comandi che usano Docker ------------------------------------------------------------------------------------------------
Assicura-Docker
New-Item -ItemType Directory -Force -Path $Risultati | Out-Null

if ($Comando -eq 'costruisci') { Costruisci-Immagine; return }
docker image inspect $Immagine *> $null
if ($LASTEXITCODE -ne 0) { Costruisci-Immagine }

# Applicazioni: per esegui, senza -Solo, -Classi e -Caso, si usano quelle del catalogo con almeno un test passato e al massimo 100 esecuzioni.
# Nessun elenco di applicazioni e scritto nello script: il catalogo e dati\applicazioni_eseguibili.json.
$opz = @()
if ($Comando -eq 'esegui') {
    if ($Riprendi) {
        $ultima = @(Elenco-Campagne)
        if ($ultima.Count -eq 0) { throw "Nessuna campagna da riprendere in $Risultati" }
        $info = Info-Campagna $ultima[0].Nome
        if ($Solo.Count -eq 0 -and $info.Solo.Count -gt 0) { $Solo = @($info.Solo) }
        if ($Versioni -lt 0 -and $info.Versioni -gt 0) { $Versioni = $info.Versioni }
        if ($Workers -le 0 -and $info.Workers -gt 1) { $Workers = $info.Workers }
        $opz += @('--riprendi', "/risultati/$($ultima[0].Nome)")
        Write-Host "Riprendo la campagna $($ultima[0].Nome): $($Solo.Count) applicazioni, salto quelle gia concluse."
    } elseif ($Solo.Count -eq 0 -and -not $Classi -and -not $Caso -and -not $Lotto) {
        $Lotto = 'eseguibili'
    }
    if ($Lotto -eq 'eseguibili' -and $Solo.Count -eq 0) {
        $Solo = @(Catalogo-Applicazioni | Where-Object { $_.baseline.passati -gt 0 -and ($_.baseline.passati + $_.baseline.falliti) -le 100 } | ForEach-Object { $_.progetto })
        if ($Solo.Count -eq 0) { throw 'Il catalogo non contiene applicazioni eseguibili.' }
        Write-Host "Applicazioni del catalogo: $($Solo.Count)."
    }
    if ($Ore -le 0 -and $Solo.Count -gt 0) { $Ore = [Math]::Max(2, [Math]::Ceiling($Solo.Count * 0.75)) }
}

# Opzioni dello strumento (ogni valore tra apici singoli: niente doppi apici, che PowerShell 5.1 perde verso i programmi esterni)
if ($Solo.Count -gt 0) { $opz += @('--solo', ($Solo -join ',')) }
if ($Ore -gt 0) { $opz += @('--ore', "$Ore") }
if ($MaxApp -gt 0) { $opz += @('--max-app', "$MaxApp") }
if ($Classi) { $opz += @('--classi', $Classi) }
if ($Caso) { $opz += @('--caso', $Caso) }
if ($PulisciVersione) { $opz += @('--pulisci-versione') }
if ($Workers -gt 0) { $opz += @('--workers', $Workers) }
if ($MassimoTest -gt 0) { $opz += @('--massimo-test', "$MassimoTest") }
if ($Comando -eq 'ripeti') {
    if ($Modo) { $opz += @('--modo', $Modo) }
    if ($Volte -gt 0) { $opz += @('--volte', "$Volte") }
    if ($Cosa) { $opz += @('--cosa', $Cosa) }
}
$opzBash = ($opz | ForEach-Object { "'" + $_ + "'" }) -join ' '

# Documentazione dell'ambiente (Docker, immagine, Git, Node, npm), salvata accanto ai risultati
if (@('esegui', 'ripeti', 'verifica') -contains $Comando) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $fileAmbiente = Join-Path $Risultati "ambiente-docker-$stamp.txt"
    $righe = @("Data: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", "E2EReplay $versione", "Comando: $Comando $opzBash", "Immagine: $Immagine")
    $righe += 'Docker (host):'
    $righe += (docker version --format 'client {{.Client.Version}} / server {{.Server.Version}} ({{.Server.Os}}/{{.Server.Arch}})' 2>&1 | ForEach-Object { "  $_" })
    $righe += 'PC (host):'
    $righe += (Info-Host)
    $righe += "ID immagine: $(docker image inspect $Immagine --format '{{.Id}}')"
    $righe += 'Dentro il contenitore:'
    $sonda = 'git --version; echo node $(node -v) npm $(npm -v); echo node18 $(/opt/node18/bin/node -v) npm $(/opt/node18/bin/npm -v); head -n 2 /etc/os-release; uname -m'
    $righe += (docker run --rm $Immagine bash -lc $sonda 2>&1 | ForEach-Object { "  $_" })
    Set-Content -LiteralPath $fileAmbiente -Value $righe -Encoding UTF8
    Write-Host "Ambiente documentato in $fileAmbiente"
}

$comune = @('run', '--rm', '--init', '--shm-size=1g')
# -Rete 'container:<nome>' fa condividere al contenitore la rete di un altro (es. il backend di una ricetta Compose): localhost:8080 e il suo.
if ($Rete) { $comune += @('--network', $Rete) }
$comune += @(
    '-v', "${Volume}:/dati",
    '--mount', "type=bind,source=$strumento,target=/app,readonly",
    '--mount', "type=bind,source=$Risultati,target=/risultati",
    '-e', "E2EREPLAY_IMMAGINE=$Immagine")
$prep = 'set -e; mkdir -p /dati /risultati; ln -sfn /risultati /dati/risultati; cd /app'

if ($Comando -eq 'shell') { docker @comune -it $Immagine bash; return }

if ($Comando -eq 'finestre') {
    $campagne = @($Campagna | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
    if ($campagne.Count -eq 0) { $campagne = @('ultima') }
    if ($campagne -contains 'tutte') {
        $altre = @($campagne | Where-Object { $_ -ne 'tutte' })
        $elencoAltre = if ($altre.Count -gt 0) { ' ' + (($altre | ForEach-Object { "'/risultati/$_'" }) -join ' ') } else { '' }
        $cmd = "$prep; node e2ereplay.cjs finestre --tutte /risultati$elencoAltre --lavoro /dati/lavoro"
    } else {
        $elencoCampagne = ($campagne | ForEach-Object { if ($_ -eq 'ultima') { "'ultima'" } else { "'/risultati/$_'" } }) -join ' '
        $cmd = "$prep; node e2ereplay.cjs finestre $elencoCampagne --radice /risultati --lavoro /dati/lavoro"
    }
} else {
    # Cambia solo alcuni numeri del file di configurazione (in una copia dentro il contenitore): commit storici, limite di installazione, tempo per app
    $cfgFile = '/app/configurazione.json'
    $modifiche = @()
    if ($Versioni -ge 0) { $modifiche += "s/\(massimoVersioni[^0-9]*\)[0-9][0-9]*/\1$Versioni/" }
    if ($InstallazioneMin -gt 0) { $modifiche += "s/\(installazioneMin[^0-9]*\)[0-9][0-9]*/\1$InstallazioneMin/" }
    if ($AppMin -gt 0) { $modifiche += "s/\(appMin[^0-9]*\)[0-9][0-9]*/\1$AppMin/" }
    if ($modifiche.Count -gt 0) {
        $prep += '; sed ' + (($modifiche | ForEach-Object { "-e '" + $_ + "'" }) -join ' ') + ' /app/configurazione.json > /tmp/cfg.json'
        $cfgFile = '/tmp/cfg.json'
    }
    $destinazione = ''
    if ($Comando -eq 'confronta') {
        $due = @($Campagna | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
        if ($due.Count -ne 2) { throw 'Indica due campagne: -Campagna replay-A,replay-B (anche ultima o tutte)' }
        $destinazione = ($due | ForEach-Object { if ($_ -eq 'ultima' -or $_ -eq 'tutte') { " '$_'" } else { " '/risultati/$_'" } }) -join ''
    }
    if ($Comando -eq 'ripeti' -or $Comando -eq 'controllo') {
        $primaCampagna = @($Campagna | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
        if ($primaCampagna.Count -gt 0 -and $primaCampagna[0] -ne 'ultima') { $destinazione = " '/risultati/$($primaCampagna[0])'" } else { $destinazione = " 'ultima'" }
    }
    $cmd = "$prep; node e2ereplay.cjs $Comando$destinazione --config $cfgFile $opzBash"
}
Write-Host "Avvio nel contenitore: $Comando $opzBash"
docker @comune $Immagine bash -lc $cmd
if ($LASTEXITCODE -ne 0) { throw "Terminato con codice $LASTEXITCODE; vedere i messaggi precedenti e la cartella $Risultati" }
Write-Host "Risultati in $Risultati (cartella piu recente: replay-...)"
if ($Comando -eq 'finestre') { Apri-Riepilogo }
elseif ($Comando -eq 'esegui') { Write-Host 'Per il riepilogo: .\E2EReplay.ps1 finestre -Campagna ultima' }
