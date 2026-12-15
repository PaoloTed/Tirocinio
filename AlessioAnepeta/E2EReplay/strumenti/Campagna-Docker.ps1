<#
Campagna Docker (1.2.3, aggiornata nella 1.2.5): i candidati con un Dockerfile o un Docker Compose, avviati con quel file e portati fino a "valida come le altre applicazioni".

Tre fasi, in un solo comando:
  1. Prova a gruppo con i test (Prova-Gruppo.ps1 -ConTest): per ogni candidato avvia la ricetta Docker del progetto e, se risponde, lancia la suite di
     quel solo commit contro l'applicazione avviata. Nessuna scelta a mano. "Utilizzabile" = almeno un test passato.
  2. Ciclo delle versioni (Ciclo-Compose.ps1): per ogni candidato con Compose la cui suite ha almeno un test passato, la baseline piu le versioni
     storiche (20), ricostruendo il servizio a ogni versione. Servizio, porta e file Compose sono quelli trovati nella fase 1.
  3. Riepilogo: tabella con una riga per candidato e il giudizio, e il riepilogo delle finestre calcolato SOLO sulle campagne dei cicli di questo lancio.

Valida come le altre = almeno un test passato nella baseline e almeno una versione storica completa (e la definizione usata per le 19 applicazioni).

Esempi (da PowerShell, dalla cartella dello strumento):
  .\strumenti\Campagna-Docker.ps1 -SoloMostra          stampa i comandi senza eseguire nulla
  .\strumenti\Campagna-Docker.ps1                      i candidati di priorita 1, 2 e 3 (65), anche con la ricetta in sottocartella: molte ore
  .\strumenti\Campagna-Docker.ps1 -Priorita 0,1,2,3    tutti gli 86 (la priorita 0 sono i gia provati: flipt, documenso, podkrepi...)
  .\strumenti\Campagna-Docker.ps1 -Solo kong/insomnia,bigcapitalhq/bigcapital      solo questi
  .\strumenti\Campagna-Docker.ps1 -SenzaCicli          solo la fase 1 (come Prova-Gruppo -ConTest)
  .\strumenti\Campagna-Docker.ps1 -Riprendi            dopo un'interruzione: continua la prova e salta i cicli finiti
  .\strumenti\Campagna-Docker.ps1 -Nuovo               butta lo stato di un lancio non concluso e ricomincia
  .\strumenti\Campagna-Docker.ps1 -MinLiberoGB 8       spazio libero minimo sul disco prima di ogni candidato (predefinito 12; 0 = nessun controllo)
  .\strumenti\Campagna-Docker.ps1 -SoloRadice          solo la ricetta alla radice del repository (niente sottocartelle)
  .\strumenti\Campagna-Docker.ps1 -Solo proprietario/progetto -ArgomentiBuild NOME=VALORE
                                                       argomenti di build scelti a mano (1.2.9), per la prova e per i cicli: si dichiarano nel riepilogo

Non lanciarlo insieme a Campagna-Finale.ps1 o a Prova-Gruppo.ps1: usano le stesse porte e lo stesso Docker (prima uno, poi l'altro).
Tempi: limiti, non previsioni. La fase 1 ha un budget di 14 ore (-OreProva) e un solo tentativo per candidato; i cicli 12 ore in tutto (-OreCicli),
con la suite di ogni versione al limite dello strumento (30 minuti, -SuiteMin). Un candidato il cui ciclo si ferma dopo 3 versioni di fila senza avvio resta
come "storia non completata". Il primo ciclo reale (flipt, 11 versioni) e durato circa 55 minuti.
Stato, log e riepilogo: risultati\campagna-docker-stato.txt, risultati\campagna-docker-<data>.log, risultati\campagna-docker-<data>.md.

Dopo: per avere questi candidati nello stesso riepilogo della campagna finale, passare a "finestre -Campagna" le campagne di Campagna-Finale piu quelle elencate
in risultati\campagna-docker-<data>-campagne.txt. Il giudizio finale e quello del riepilogo delle finestre; la tabella di questo script e un'anteprima.
Il ciclo non usa -Tocca ne -Ambiente: sceglie i commit con la regola predefinita (commit che modificano piu che documentazione e CI). Se la storia scelta cosi copre
pochi giorni o non cambia mai i test, il candidato risulta valido ma poco informativo: lo dice il riepilogo delle finestre (un solo file di test per test).
#>
param(
    [int[]]$Priorita = @(1, 2, 3),
    [string[]]$Solo = @(),
    [switch]$SoloRadice,
    [int]$VersioniCiclo = 20,
    [double]$OreProva = 14,
    [double]$OreCicli = 12,
    [int]$SuiteMin = 0,
    [double]$MinLiberoGB = 12,
    [string[]]$ArgomentiBuild = @(),
    [switch]$SenzaCicli,
    [switch]$Riprendi,
    [switch]$Nuovo,
    [switch]$SoloMostra
)
$ErrorActionPreference = 'Continue'
$Solo = @($Solo | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$ArgomentiBuild = @($ArgomentiBuild | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$radice = Split-Path $PSScriptRoot -Parent
$prova = Join-Path $PSScriptRoot 'Prova-Gruppo.ps1'
$ciclo = Join-Path $PSScriptRoot 'Ciclo-Compose.ps1'
$e2e = Join-Path $radice 'E2EReplay.ps1'
$elenco = Join-Path $radice 'docs\candidati_docker.csv'
$Risultati = Join-Path $radice 'risultati'
$dirGruppi = Join-Path $Risultati 'ricette-gruppo'
$dirCicli = Join-Path $Risultati 'cicli'
$fileStato = Join-Path $Risultati 'campagna-docker-stato.txt'
$versione = (Get-Content -LiteralPath (Join-Path $radice 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$formato = 'yyyyMMdd-HHmmss'
$cultura = [Globalization.CultureInfo]::InvariantCulture

function Parametri-Prova([bool]$riprendi) {
    $h = @{ Priorita = $Priorita; ConTest = $true; OreMax = $OreProva; MinLiberoGB = $MinLiberoGB }
    if (-not $SoloRadice) { $h['Annidati'] = $true }
    if ($Solo.Count) { $h['Solo'] = $Solo }
    if ($SuiteMin -gt 0) { $h['SuiteMin'] = $SuiteMin }
    if ($ArgomentiBuild.Count) { $h['ArgomentiBuild'] = $ArgomentiBuild }
    if ($riprendi) { $h['Riprendi'] = $true }
    return $h
}

# Il ciclo di un candidato: i valori vengono dalla riga di riepilogo.csv (progetto, commit, servizio, file; la porta e nel comando suggerito)
function Parametri-Ciclo($x, [bool]$riprendi) {
    $porta = 0
    if ("$($x.ciclo_suggerito)" -match '-Porta (\d+)') { $porta = [int]$Matches[1] }
    $h = @{ Repo = $x.progetto; Commit = $x.commit; Servizio = $x.servizio; Porta = $porta; Versioni = $VersioniCiclo }
    if ($x.file -and $x.file -ne 'docker-compose.yml') { $h['FileCompose'] = $x.file }
    if ("$($x.ciclo_suggerito)" -match '-PortaInterna') { $h['PortaInterna'] = $true }
    if ($ArgomentiBuild.Count) { $h['ArgomentiBuild'] = $ArgomentiBuild }
    if ($riprendi) { $h['Riprendi'] = $true }
    return $h
}

function Testo-Comando([string]$script, $h) {
    $parti = @()
    foreach ($k in ($h.Keys | Sort-Object)) {
        $v = $h[$k]
        if ($v -is [bool]) { if ($v) { $parti += "-$k" } }
        elseif ($v -is [array]) { $parti += "-$k " + ($v -join ',') }
        else { $parti += "-$k $v" }
    }
    return "$script $($parti -join ' ')"
}

function Ultima-Cartella-Gruppo {
    $d = Get-ChildItem -LiteralPath $dirGruppi -Directory -Filter 'gruppo-*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if ($d) { return $d.Name } else { return '' }
}

function Slug([string]$progetto) { return ($progetto -replace '[^\w.-]+', '__') }

# Stato in testo semplice, una riga per evento (ConvertFrom-Json di PowerShell 7 trasforma in date le stringhe che sembrano date):
#   inizio;<yyyyMMdd-HHmmss UTC>;<versione>   prova;iniziata;<ultima cartella prima>   prova;fatta;<cartella>   ciclo;<slug>;iniziato|fatto   concluso;<utc>;
function Leggi-Stato {
    $s = @{ inizio = ''; prova = ''; provaPrima = ''; provaCartella = ''; cicli = @{}; concluso = $false }
    if (-not (Test-Path -LiteralPath $fileStato)) { return $s }
    foreach ($riga in (Get-Content -LiteralPath $fileStato)) {
        $p = $riga -split ';', 3
        if ($p.Count -lt 2) { continue }
        if ($p[0] -eq 'inizio') { $s.inizio = $p[1] }
        elseif ($p[0] -eq 'concluso') { $s.concluso = $true }
        elseif ($p[0] -eq 'prova') {
            $s.prova = $p[1]
            if ($p[1] -eq 'iniziata' -and $p.Count -ge 3) { $s.provaPrima = $p[2] }
            if ($p[1] -eq 'fatta' -and $p.Count -ge 3) { $s.provaCartella = $p[2] }
        }
        elseif ($p[0] -eq 'ciclo' -and $p.Count -ge 3) { $s.cicli[$p[1]] = $p[2] }
    }
    return $s
}
function Scrivi-Stato([string]$riga) { Add-Content -LiteralPath $fileStato -Value $riga -Encoding ASCII }

# Candidati attesi dalla fase 1 (stessa regola di Prova-Gruppo.ps1) e righe gia nel riepilogo
function Candidati-Attesi {
    if (-not (Test-Path -LiteralPath $elenco)) { return @() }
    $tutti = @(Import-Csv -LiteralPath $elenco)
    if ($Solo.Count) { return @($tutti | Where-Object { $Solo -contains $_.progetto }) }
    return @($tutti | Where-Object { $Priorita -contains [int]$_.priorita })
}

# Versioni complete di un ciclo (baseline compresa) e nomi delle campagne, dal file di esecuzione di Ciclo-Compose.ps1: "<sha>;<esito>;<nota con replay-...>"
function Leggi-Ciclo([string]$slug) {
    $f = Join-Path $dirCicli "$slug-esecuzione.csv"
    $r = @{ complete = 0; campagne = @() }
    if (-not (Test-Path -LiteralPath $f)) { return $r }
    foreach ($riga in (Get-Content -LiteralPath $f)) {
        $p = $riga -split ';', 3
        if ($p.Count -lt 2) { continue }
        if ($p[1] -eq 'ok') { $r.complete++ }
        if ($p.Count -ge 3) { $r.campagne += @([regex]::Matches($p[2], 'replay-\d{8}-\d{6}') | ForEach-Object { $_.Value }) }
    }
    return $r
}

# --- Solo mostra -----------------------------------------------------------------------------------------------------------------------
if ($SoloMostra) {
    Write-Host "Campagna Docker con E2EReplay ${versione}: comandi che verrebbero eseguiti, in ordine."
    $attesi = @(Candidati-Attesi)
    Write-Host "  1. Prova con i test su $($attesi.Count) candidati:"
    Write-Host "      $(Testo-Comando '.\strumenti\Prova-Gruppo.ps1' (Parametri-Prova $false))"
    if ($SenzaCicli) {
        Write-Host '  2. (saltati: -SenzaCicli)'
    } else {
        Write-Host '  2. Per ogni candidato con Compose e almeno un test passato, il ciclo delle versioni:'
        $esempio = @{ Repo = 'owner/repo'; Commit = '<commit del dataset>'; Servizio = '<servizio scelto>'; Porta = '<porta>'; Versioni = $VersioniCiclo }
        Write-Host "      $(Testo-Comando '.\strumenti\Ciclo-Compose.ps1' $esempio)"
    }
    Write-Host '  3. Riepilogo delle finestre sulle sole campagne dei cicli di questo lancio:  .\E2EReplay.ps1 finestre -Campagna <elenco> -NonAprire'
    return
}

New-Item -ItemType Directory -Force -Path $Risultati, $dirGruppi | Out-Null
$stato = Leggi-Stato
if ($Riprendi) {
    if ($stato.inizio -eq '') { throw 'Non c''e un lancio da riprendere (manca risultati\campagna-docker-stato.txt): lancia senza -Riprendi.' }
    if ($stato.concluso) { Write-Host "Il lancio del $($stato.inizio) (UTC) era concluso: rigenero solo il riepilogo." }
    else { Write-Host "Riprendo il lancio iniziato il $($stato.inizio) (UTC)." }
} else {
    if ($stato.inizio -ne '' -and -not $stato.concluso -and -not $Nuovo) { throw "C'e un lancio non concluso (iniziato il $($stato.inizio) UTC). -Riprendi lo continua; -Nuovo lo butta e ricomincia (le sue campagne non entreranno nel riepilogo)." }
    $stato = @{ inizio = [DateTime]::UtcNow.ToString($formato, $cultura); prova = ''; provaPrima = ''; provaCartella = ''; cicli = @{}; concluso = $false }
    Set-Content -LiteralPath $fileStato -Value "inizio;$($stato.inizio);$versione" -Encoding ASCII
}

$trascrizione = $false
try { Start-Transcript -LiteralPath (Join-Path $Risultati "campagna-docker-$(Get-Date -Format $formato).log") -Append | Out-Null; $trascrizione = $true } catch { }
$cronoTotale = [Diagnostics.Stopwatch]::StartNew()
$esiti = @()
$cartellaProva = $stato.provaCartella
try {
    Write-Host "Campagna Docker con E2EReplay $versione. Inizio (UTC): $($stato.inizio). Previsione: molte ore, PC acceso e collegato."

    # --- Fase 1: prova con i test -----------------------------------------------------------------------------------------------------
    if ($stato.concluso) {
        $esiti += 'prova: gia fatta'
    } elseif ($stato.prova -eq 'fatta') {
        Write-Host '== Prova con i test: gia fatta'
        $esiti += 'prova: gia fatta'
    } else {
        $h = Parametri-Prova $false
        if ($stato.prova -eq 'iniziata' -and (Ultima-Cartella-Gruppo) -ne $stato.provaPrima) { $h = Parametri-Prova $true }
        elseif ($stato.prova -ne 'iniziata') {
            $stato.provaPrima = Ultima-Cartella-Gruppo
            Scrivi-Stato "prova;iniziata;$($stato.provaPrima)"
            $stato.prova = 'iniziata'
        }
        Write-Host ''
        Write-Host "== Prova con i test ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
        Write-Host "   $(Testo-Comando '.\strumenti\Prova-Gruppo.ps1' $h)"
        $cronoPasso = [Diagnostics.Stopwatch]::StartNew()
        try {
            & $prova @h
            $dopo = Ultima-Cartella-Gruppo
            if ($dopo -and $dopo -ne $stato.provaPrima) {
                $cartellaProva = $dopo
                $attesi = @(Candidati-Attesi)
                $fatti = @()
                $riepProva = Join-Path $dirGruppi "$dopo\riepilogo.csv"
                if (Test-Path -LiteralPath $riepProva) { $fatti = @(Import-Csv -LiteralPath $riepProva | ForEach-Object { $_.progetto.ToLower() } | Select-Object -Unique) }
                if ($attesi.Count -gt 0 -and $fatti.Count -lt $attesi.Count) {
                    Write-Host "!! Prova incompleta: $($fatti.Count) candidati su $($attesi.Count) (limite di tempo o interruzione). Si prosegue con quelli utilizzabili; poi -Riprendi." -ForegroundColor Yellow
                    $esiti += "prova: incompleta ($($fatti.Count) su $($attesi.Count)); si riprende con -Riprendi"
                } else {
                    Scrivi-Stato "prova;fatta;$dopo"
                    $stato.prova = 'fatta'
                    $esiti += "prova: fatta in $([int]$cronoPasso.Elapsed.TotalMinutes) min ($($fatti.Count) candidati)"
                }
            } else {
                Write-Host '!! La prova non ha scritto nessun riepilogo.' -ForegroundColor Yellow
                $esiti += 'prova: nessun riepilogo; si riprende con -Riprendi'
            }
        } catch {
            Write-Host "!! prova: errore, non conclusa: $($_.Exception.Message)" -ForegroundColor Yellow
            $esiti += "prova: ERRORE ($($_.Exception.Message)); si riprende con -Riprendi"
        }
    }
    if (-not $cartellaProva) { $cartellaProva = $stato.provaCartella }
    if (-not $cartellaProva) { $cartellaProva = Ultima-Cartella-Gruppo }

    # --- Fase 2: cicli delle versioni ---------------------------------------------------------------------------------------------------
    $righe = @()
    $fileRiep = ''
    if ($cartellaProva) { $fileRiep = Join-Path $dirGruppi "$cartellaProva\riepilogo.csv" }
    if ($fileRiep -and (Test-Path -LiteralPath $fileRiep)) { $righe = @(Import-Csv -LiteralPath $fileRiep) }
    $conCiclo = @($righe | Where-Object { $_.utilizzabile -eq 'si' -and $_.ciclo_suggerito })
    if ($SenzaCicli) {
        Write-Host '== Cicli: saltati (-SenzaCicli)'
        $esiti += 'cicli: saltati'
    } elseif ($conCiclo.Count -eq 0) {
        Write-Host '== Cicli: nessun candidato con Compose e almeno un test passato'
        $esiti += 'cicli: nessun candidato'
    } else {
        $inizioCicli = Get-Date
        foreach ($x in $conCiclo) {
            $slug = Slug $x.progetto
            if ($stato.cicli[$slug] -eq 'fatto') { Write-Host "== Gia fatto: ciclo di $($x.progetto)"; $esiti += "ciclo $($x.progetto): gia fatto"; continue }
            if ((Get-Date) -gt $inizioCicli.AddHours($OreCicli)) { Write-Host "Limite di $OreCicli ore per i cicli raggiunto: mi fermo. Per continuare: -Riprendi."; $esiti += "ciclo $($x.progetto): non iniziato (limite di tempo)"; continue }
            $h = Parametri-Ciclo $x ($stato.cicli[$slug] -eq 'iniziato')
            if ($stato.cicli[$slug] -ne 'iniziato') { Scrivi-Stato "ciclo;$slug;iniziato"; $stato.cicli[$slug] = 'iniziato' }
            Write-Host ''
            Write-Host "== Ciclo di $($x.progetto) ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
            Write-Host "   $(Testo-Comando '.\strumenti\Ciclo-Compose.ps1' $h)"
            $cronoPasso = [Diagnostics.Stopwatch]::StartNew()
            try {
                & $ciclo @h
                Scrivi-Stato "ciclo;$slug;fatto"
                $stato.cicli[$slug] = 'fatto'
                $esiti += "ciclo $($x.progetto): fatto in $([int]$cronoPasso.Elapsed.TotalMinutes) min"
            } catch {
                Write-Host "!! ciclo di $($x.progetto): errore, non concluso: $($_.Exception.Message)" -ForegroundColor Yellow
                $esiti += "ciclo $($x.progetto): ERRORE ($($_.Exception.Message)); si riprende con -Riprendi"
            }
        }
    }

    # --- Fase 3: riepilogo --------------------------------------------------------------------------------------------------------------
    Write-Host ''
    Write-Host '== Riepilogo =='
    $soglia = [DateTime]::ParseExact($stato.inizio, $formato, $cultura).AddMinutes(-2).ToString($formato, $cultura)
    $nomi = @()
    $tabella = @()
    $nValide = 0
    $nSoloBaseline = 0
    foreach ($x in $righe) {
        $slug = Slug $x.progetto
        $complete = ''
        $giudizio = ''
        if ($stato.cicli.ContainsKey($slug)) {
            $c = Leggi-Ciclo $slug
            $complete = "$($c.complete)"
            $nomi += @($c.campagne | Where-Object { $_ -match '^replay-(\d{8}-\d{6})$' -and [string]::CompareOrdinal($Matches[1], $soglia) -ge 0 -and (Test-Path -LiteralPath (Join-Path $Risultati $_)) })
            if ($c.complete -ge 2) { $giudizio = 'valida come le altre'; $nValide++ }
            else { $giudizio = 'baseline utilizzabile, storia non completata'; $nSoloBaseline++ }
        } elseif ($x.utilizzabile -eq 'si') {
            $giudizio = $(if ($x.ciclo_suggerito) { 'baseline utilizzabile, ciclo non eseguito' } else { 'baseline utilizzabile (modalita Dockerfile: ciclo da fare a mano)' })
        } elseif ($x.suite -eq 'suite_non_partita') {
            $giudizio = 'avviata, ma la suite non parte (nessuna risposta sulla porta dei test)'
        } elseif ($x.suite -match 'passati') {
            $giudizio = 'suite eseguita, nessun test passa'
        } elseif ($x.suite) {
            $giudizio = 'avviata, suite non eseguita: ' + $x.suite
        } elseif ($x.esito -eq 'in_esecuzione_senza_risposta') {
            $giudizio = 'in esecuzione, ma nessuna porta applicativa risponde ne e in ascolto (database e code esclusi)'
        } else {
            $giudizio = 'non parte: ' + $x.esito
        }
        $tabella += "| $($x.progetto) | $($x.modalita) | $($x.esito) | $($x.suite) | $complete | $giudizio |"
    }
    $nomi = @($nomi | Select-Object -Unique | Sort-Object)
    $marca = $stato.inizio
    $md = @('# Campagna Docker: candidati avviati con il loro Dockerfile o Compose e provati con i test', '',
        "Strumento E2EReplay $versione. Inizio (UTC): $marca. Candidati nel riepilogo della prova: $($righe.Count).", '',
        $(if ($ArgomentiBuild.Count) { "Argomenti di build scelti a mano, validi per tutti i candidati di questo lancio: $($ArgomentiBuild -join ' ')." } else { '' }), '',
        "Valide come le altre (almeno un test passato e almeno una versione storica completa): **$nValide**. Baseline utilizzabile ma storia non completata: $nSoloBaseline.", '',
        'Il giudizio finale e quello del riepilogo delle finestre; questa tabella e un''anteprima. "Versioni complete" conta anche la baseline.', '',
        '| Repository | Modalita | Avvio | Suite | Versioni complete del ciclo | Giudizio |', '| --- | --- | --- | --- | ---: | --- |') + $tabella
    $fileMd = Join-Path $Risultati "campagna-docker-$marca.md"
    $md | Set-Content -LiteralPath $fileMd -Encoding UTF8
    Write-Host "Tabella: $fileMd"
    Write-Host "Candidati: $($righe.Count); valide come le altre: $nValide; baseline utilizzabile ma storia non completata: $nSoloBaseline."
    if ($nomi.Count -eq 0) {
        Write-Host 'Nessuna campagna di ciclo creata da questo lancio: niente riepilogo delle finestre.'
    } else {
        $fileNomi = Join-Path $Risultati "campagna-docker-$marca-campagne.txt"
        $nomi | Set-Content -LiteralPath $fileNomi -Encoding ASCII
        Write-Host "$($nomi.Count) campagne dei cicli (elenco in $fileNomi)"
        & $e2e 'finestre' -Campagna $nomi -NonAprire
    }
    # Lancio concluso: prova finita e, se previsti, tutti i cicli finiti (altrimenti -Riprendi continua)
    $ciciliMancanti = @($conCiclo | Where-Object { $stato.cicli[(Slug $_.progetto)] -ne 'fatto' })
    if ($stato.prova -eq 'fatta' -and ($SenzaCicli -or $ciciliMancanti.Count -eq 0) -and -not $stato.concluso) { Scrivi-Stato 'concluso;'; $stato.concluso = $true }
    elseif (-not $stato.concluso) { Write-Host 'Il lancio non e concluso (prova o cicli da finire): per continuare, -Riprendi.' }
} finally {
    $cronoTotale.Stop()
    Write-Host ''
    Write-Host "== Esiti ($([int]$cronoTotale.Elapsed.TotalMinutes) minuti in questa sessione) =="
    $esiti | ForEach-Object { Write-Host "  $_" }
    if ($trascrizione) { try { Stop-Transcript | Out-Null } catch { } }
}
