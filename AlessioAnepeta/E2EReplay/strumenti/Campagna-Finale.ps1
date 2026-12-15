<#
Campagna finale (1.2.1, nel pacchetto 1.2.2): tutti i passi per rifare i dati con una sola versione dello strumento, in un solo comando.

Passi, in ordine (ognuno e una campagna a parte; "finestre" prende per ogni applicazione quella con piu versioni complete):
  lotto           le applicazioni del catalogo con almeno un test passato e al massimo 100 esecuzioni:  campagna -Lotto eseguibili -Versioni 20
  ng-bootstrap    suite oltre 100 esecuzioni, con limite alzato:  campagna -Solo ng-bootstrap/ng-bootstrap -MassimoTest 210 -AppMin 180
  ngx-bootstrap   idem per valor-software/ngx-bootstrap
  flipt           ciclo con il Docker Compose del repository (Ciclo-Compose.ps1: -Tocca ui e la variabile d'ambiente dei token)
  graphweaver     applicazione del dataset con database SQLite (classe "escluso": serve -Classi); il server lo avvia Playwright a ogni esecuzione dei test
                  e il database si ripristina a ogni esecuzione (dati/gw-avvio.cjs, vedi la nota della ricetta in dati/ricette.json); e un passo a parte per tenere separate le campagne:
                  campagna -Solo exogee-technology/graphweaver -Classi facile,da_provare,escluso -Versioni 20 -Ore 4
  documenso       applicazione del dataset con database PostgreSQL e Prisma (Next.js): la ricetta installa PostgreSQL 15 con apt nel contenitore, ricrea il database a ogni versione,
                  compila, applica le migrazioni, popola i dati, riattiva il webServer commentato nella configurazione dei test (cosi il server lo avvia Playwright) e avvia un finto server di posta (dati/smtp-sink.cjs); classe "escluso", quindi serve -Classi:
                  campagna -Solo documenso/documenso -Classi facile,da_provare,escluso -Versioni 20 -Ore 8
Poi il riepilogo delle finestre calcolato SOLO sulle campagne create da questo lancio (non sulle vecchie nella cartella risultati).

Esempi (da PowerShell, dalla cartella dello strumento):
  .\strumenti\Campagna-Finale.ps1                       tutto, con le impostazioni predefinite (molte ore: lasciare il PC acceso e collegato)
  .\strumenti\Campagna-Finale.ps1 -SoloMostra           stampa i comandi senza eseguire nulla
  .\strumenti\Campagna-Finale.ps1 -Riprendi             dopo un'interruzione: salta i passi finiti e riprende quello interrotto
  .\strumenti\Campagna-Finale.ps1 -Nuovo                butta lo stato di un lancio non concluso e ricomincia da capo
  .\strumenti\Campagna-Finale.ps1 -Salta flipt          salta un gruppo di passi (lotto, grandi, flipt, graphweaver, documenso)
  .\strumenti\Campagna-Finale.ps1 -VersioniGrandi 5     ng-bootstrap e ngx-bootstrap con 5 versioni (come prima), molto piu in fretta
  .\strumenti\Campagna-Finale.ps1 -Riprendi             se il lancio con i primi quattro passi e gia concluso (stato in risultati\campagna-finale-stato.txt), esegue solo graphweaver e documenso
                                                       e rifa il riepilogo su tutte le campagne di quel lancio

Tempi (non misurati su questa versione, sono limiti e non previsioni): 30 minuti per applicazione, alzati da alcune ricette (fino a 150); il lotto ha un
budget totale di 14 ore (-OreLotto), ng-bootstrap e ngx-bootstrap 5 ore l'una e 180 minuti per applicazione (-OreGrandi, -AppMinGrandi). Se un limite scatta, la
campagna si ferma con le versioni gia eseguite e lo dichiara: i dati restano validi, con meno storia. ng-bootstrap e ngx-bootstrap nei dati del 14 novembre
avevano 5 versioni (scarto dal piano): con 20 il tempo cresce in proporzione, e il riepilogo dice quante ne sono entrate.
Stato e log: risultati\campagna-finale-stato.txt e risultati\campagna-finale-<data>.log.

Dopo: per confrontare con i dati del 14 novembre copiare le loro cartelle (facile-*) in risultati, solo a lancio concluso, e lanciare per ogni campagna nuova
(il riepilogo di questo script elenca i nomi):  .\E2EReplay.ps1 confronta -Campagna replay-NUOVA,tutte
Confronta quella campagna con tutte le altre nella cartella, applicazione per applicazione, sui test e le versioni in comune.
Non rilanciare "finestre -Campagna tutte" dopo averle copiate: mescolerebbe dati vecchi e nuovi. Il riepilogo finale e quello scritto da questo script.
Non lanciare Prova-Gruppo.ps1 mentre gira questo script: usano le stesse porte e lo stesso Docker (prima uno, poi l'altro).
Il ciclo di flipt non usa -Risultati: scrive sempre nella cartella risultati accanto allo strumento (come Ciclo-Compose.ps1).
#>
param(
    [double]$OreLotto = 14,
    [int]$Versioni = 20,
    [int]$VersioniGrandi = 20,
    [double]$OreGrandi = 5,
    [double]$OreGraphweaver = 4,
    [double]$OreDocumenso = 8,
    [int]$AppMinGrandi = 180,
    [int]$VersioniFlipt = 10,
    [ValidateSet('lotto', 'grandi', 'flipt', 'graphweaver', 'documenso')][string[]]$Salta = @(),
    [switch]$Riprendi,
    [switch]$Nuovo,
    [switch]$SoloMostra
)
$ErrorActionPreference = 'Continue'
$radice = Split-Path $PSScriptRoot -Parent
$e2e = Join-Path $radice 'E2EReplay.ps1'
$ciclo = Join-Path $PSScriptRoot 'Ciclo-Compose.ps1'
$Risultati = Join-Path $radice 'risultati'
$fileStato = Join-Path $Risultati 'campagna-finale-stato.txt'
$versione = (Get-Content -LiteralPath (Join-Path $radice 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$formato = 'yyyyMMdd-HHmmss'
$cultura = [Globalization.CultureInfo]::InvariantCulture

# I passi. "Parametri" sono i parametri veri dello script chiamato (un test li confronta con quelli dichiarati).
$passi = @(
    [ordered]@{ Nome = 'lotto'; Gruppo = 'lotto'; Tipo = 'campagna'; Titolo = "applicazioni del catalogo, $Versioni versioni storiche"
        Parametri = @{ Lotto = 'eseguibili'; Versioni = $Versioni; Ore = $OreLotto; NonAprire = $true } },
    [ordered]@{ Nome = 'ng-bootstrap'; Gruppo = 'grandi'; Tipo = 'campagna'; Titolo = "ng-bootstrap, $VersioniGrandi versioni storiche, suite oltre 100 esecuzioni"
        Parametri = @{ Solo = @('ng-bootstrap/ng-bootstrap'); Versioni = $VersioniGrandi; MassimoTest = 210; AppMin = $AppMinGrandi; Ore = $OreGrandi; NonAprire = $true } },
    [ordered]@{ Nome = 'ngx-bootstrap'; Gruppo = 'grandi'; Tipo = 'campagna'; Titolo = "ngx-bootstrap, $VersioniGrandi versioni storiche, suite oltre 100 esecuzioni"
        Parametri = @{ Solo = @('valor-software/ngx-bootstrap'); Versioni = $VersioniGrandi; MassimoTest = 210; AppMin = $AppMinGrandi; Ore = $OreGrandi; NonAprire = $true } },
    [ordered]@{ Nome = 'flipt'; Gruppo = 'flipt'; Tipo = 'ciclo'; Titolo = "flipt con il Compose del repository, $VersioniFlipt versioni storiche che toccano ui"
        Parametri = @{ Repo = 'flipt-io/flipt'; Commit = '7578c102814de2d47cebb3184fd4456f36107884'; Servizio = 'server'; Porta = 8080; Versioni = $VersioniFlipt; Tocca = @('ui'); Ambiente = @('FLIPT_AUTHENTICATION_METHODS_TOKEN_ENABLED=true') } },
    [ordered]@{ Nome = 'graphweaver'; Gruppo = 'graphweaver'; Tipo = 'campagna'; Titolo = "graphweaver (database SQLite ripristinato a ogni esecuzione, server avviato da Playwright), $Versioni versioni storiche"
        Parametri = @{ Solo = @('exogee-technology/graphweaver'); Classi = 'facile,da_provare,escluso'; Versioni = $Versioni; Ore = $OreGraphweaver; NonAprire = $true } },
    [ordered]@{ Nome = 'documenso'; Gruppo = 'documenso'; Tipo = 'campagna'; Titolo = "documenso (database PostgreSQL con Prisma, webServer riattivato e posta finta dalla ricetta), $Versioni versioni storiche"
        Parametri = @{ Solo = @('documenso/documenso'); Classi = 'facile,da_provare,escluso'; Versioni = $Versioni; Ore = $OreDocumenso; NonAprire = $true } }
)

function Testo-Comando($passo, $h) {
    $nomeScript = if ($passo.Tipo -eq 'ciclo') { '.\strumenti\Ciclo-Compose.ps1' } else { '.\E2EReplay.ps1 campagna' }
    $parti = @()
    foreach ($k in ($h.Keys | Sort-Object)) {
        $v = $h[$k]
        if ($v -is [bool]) { if ($v) { $parti += "-$k" } }
        elseif ($v -is [array]) { $parti += "-$k '" + ($v -join ',') + "'" }
        elseif ($v -is [string] -and $v -match ',') { $parti += "-$k '$v'" }
        else { $parti += "-$k $v" }
    }
    return "$nomeScript $($parti -join ' ')"
}

function Ultima-Campagna {
    $c = Get-ChildItem -LiteralPath $Risultati -Directory -Filter 'replay-*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if ($c) { return $c.Name } else { return '' }
}

# Stato: una riga per evento, "inizio;<yyyyMMdd-HHmmss UTC>;<versione>" oppure "<passo>;iniziato;<ultima campagna prima>" o "<passo>;fatto;".
# Testo semplice e non JSON: ConvertFrom-Json di PowerShell 7 trasforma in date le stringhe che sembrano date.
function Leggi-Stato {
    $s = @{ inizio = ''; passi = @{} }
    if (-not (Test-Path -LiteralPath $fileStato)) { return $s }
    foreach ($riga in (Get-Content -LiteralPath $fileStato)) {
        $p = $riga -split ';', 3
        if ($p.Count -lt 2) { continue }
        if ($p[0] -eq 'inizio') { $s.inizio = $p[1]; continue }
        if ($p[1] -eq 'iniziato') { $s.passi[$p[0]] = @{ stato = 'iniziato'; prima = $(if ($p.Count -ge 3) { $p[2] } else { '' }) } }
        elseif ($p[1] -eq 'fatto') { $s.passi[$p[0]] = @{ stato = 'fatto'; prima = '' } }
    }
    return $s
}
function Scrivi-Stato([string]$riga) { Add-Content -LiteralPath $fileStato -Value $riga -Encoding ASCII }

# --- Solo mostra -----------------------------------------------------------------------------------------------------------------------
if ($SoloMostra) {
    Write-Host "Campagna finale con E2EReplay ${versione}: comandi che verrebbero eseguiti, in ordine."
    foreach ($p in $passi) {
        if ($Salta -contains $p.Gruppo) { Write-Host "  (saltato) $($p.Titolo)"; continue }
        Write-Host "  $($p.Titolo)"
        Write-Host "      $(Testo-Comando $p $p.Parametri)"
    }
    Write-Host '  riepilogo delle finestre sulle sole campagne create da questo lancio:  .\E2EReplay.ps1 finestre -Campagna <elenco> -NonAprire'
    return
}

New-Item -ItemType Directory -Force -Path $Risultati | Out-Null
$stato = Leggi-Stato
$incompiuto = ($stato.inizio -ne '') -and (@($passi | Where-Object { ($Salta -notcontains $_.Gruppo) -and (-not $stato.passi.ContainsKey($_.Nome) -or $stato.passi[$_.Nome].stato -ne 'fatto') }).Count -gt 0)
if ($Riprendi) {
    if ($stato.inizio -eq '') { throw 'Non c''e un lancio da riprendere (manca risultati\campagna-finale-stato.txt): lancia senza -Riprendi.' }
    Write-Host "Riprendo il lancio iniziato il $($stato.inizio) (UTC)."
} else {
    if ($incompiuto -and -not $Nuovo) { throw "C'e un lancio non concluso (iniziato il $($stato.inizio) UTC). -Riprendi lo continua; -Nuovo lo butta e ricomincia da capo (le sue campagne non entreranno nel riepilogo)." }
    $stato = @{ inizio = [DateTime]::UtcNow.ToString($formato, $cultura); passi = @{} }
    Set-Content -LiteralPath $fileStato -Value "inizio;$($stato.inizio);$versione" -Encoding ASCII
}

$trascrizione = $false
try { Start-Transcript -LiteralPath (Join-Path $Risultati "campagna-finale-$(Get-Date -Format $formato).log") -Append | Out-Null; $trascrizione = $true } catch { }
$cronoTotale = [Diagnostics.Stopwatch]::StartNew()
$esiti = @()
try {
    Write-Host "Campagna finale con E2EReplay $versione. Inizio (UTC): $($stato.inizio). Previsione: molte ore, PC acceso e collegato."
    foreach ($p in $passi) {
        if ($Salta -contains $p.Gruppo) { Write-Host "== Salto: $($p.Titolo)"; $esiti += "$($p.Nome): saltato"; continue }
        $s = $stato.passi[$p.Nome]
        if ($s -and $s.stato -eq 'fatto') { Write-Host "== Gia fatto: $($p.Titolo)"; $esiti += "$($p.Nome): gia fatto"; continue }
        $h = @{}
        foreach ($k in $p.Parametri.Keys) { $h[$k] = $p.Parametri[$k] }
        # Un passo interrotto si riprende: per una campagna se dopo il suo inizio e comparsa una campagna nuova (altrimenti non era ancora partita),
        # per il ciclo sempre (Ciclo-Compose salta da solo le versioni gia eseguite).
        if ($s -and $s.stato -eq 'iniziato') {
            if ($p.Tipo -eq 'ciclo' -or (Ultima-Campagna) -ne $s.prima) { $h['Riprendi'] = $true }
        } else {
            Scrivi-Stato "$($p.Nome);iniziato;$(Ultima-Campagna)"
        }
        Write-Host ''
        Write-Host "== $($p.Titolo) ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
        Write-Host "   $(Testo-Comando $p $h)"
        $cronoPasso = [Diagnostics.Stopwatch]::StartNew()
        try {
            if ($p.Tipo -eq 'ciclo') { & $ciclo @h } else { & $e2e 'campagna' @h }
            Scrivi-Stato "$($p.Nome);fatto;"
            $esiti += "$($p.Nome): fatto in $([int]$cronoPasso.Elapsed.TotalMinutes) min"
        } catch {
            Write-Host "!! $($p.Nome): errore, passo non concluso: $($_.Exception.Message)" -ForegroundColor Yellow
            $esiti += "$($p.Nome): ERRORE ($($_.Exception.Message)); si riprende con -Riprendi"
        }
    }

    # Riepilogo: solo le campagne create da questo lancio (il nome e l'ora UTC del contenitore: si lascia un margine di 2 minuti per gli orologi)
    Write-Host ''
    Write-Host '== Riepilogo delle finestre sulle campagne di questo lancio =='
    $soglia = [DateTime]::ParseExact($stato.inizio, $formato, $cultura).AddMinutes(-2).ToString($formato, $cultura)
    $nomi = @(Get-ChildItem -LiteralPath $Risultati -Directory -Filter 'replay-*' | Where-Object { $_.Name -match '^replay-(\d{8}-\d{6})$' -and [string]::CompareOrdinal($Matches[1], $soglia) -ge 0 } | Sort-Object Name | ForEach-Object { $_.Name })
    if ($nomi.Count -eq 0) {
        Write-Host 'Nessuna campagna creata da questo lancio: niente da riassumere.'
    } else {
        Write-Host "$($nomi.Count) campagne: $($nomi -join ', ')"
        & $e2e 'finestre' -Campagna $nomi -NonAprire
    }
} finally {
    $cronoTotale.Stop()
    Write-Host ''
    Write-Host "== Esiti ($([int]$cronoTotale.Elapsed.TotalMinutes) minuti in questa sessione) =="
    $esiti | ForEach-Object { Write-Host "  $_" }
    Write-Host 'Dopo: leggere il riepilogo, poi confronta con i dati del 14 novembre (vedi l''intestazione di questo script) e controllare i fallimenti in fallimenti.csv.'
    if ($trascrizione) { try { Stop-Transcript | Out-Null } catch { } }
}
