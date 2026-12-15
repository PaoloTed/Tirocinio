<#
Ciclo sulle versioni di un'applicazione che parte con un file Docker Compose del suo repository (1.1.1).

Per ogni commit lungo la linea first-parent, dal commit del dataset indietro:
  1. checkout del commit nel clone sul PC (risultati\ricette\_cloni\<owner__repo>, lo stesso di Prova-Ricetta.ps1);
  2. docker compose up --build --force-recreate del servizio indicato (lo ricrea da zero);
  3. attesa che la porta risponda;
  4. E2EReplay esegui su quel solo commit (-Versioni 0), con la rete del contenitore del servizio (-Rete container:<id>):
     i test vedono il backend su localhost, come nella CI del progetto;
  5. salva il log del servizio e spegne tutto (down -v).
Una campagna per versione. La storia dichiarata va in risultati\cicli\<owner__repo>.json: "finestre -Campagna tutte" unisce le campagne
in un'unica storia (una riga per applicazione, ordine = posizione nella storia). Le versioni che non partono restano lacune dichiarate.

Perche il Compose gira sul PC e non nel contenitore dello strumento: molti compose di sviluppo montano il codice del repository
(per esempio flipt: ".:/server" e poi "mage go:run"), e quel percorso esiste solo sul PC.

Prima volta: serve il clone con il compose (Prova-Ricetta.ps1 lo crea). Esempio (flipt, 10 versioni storiche piu la baseline):
  .\strumenti\Ciclo-Compose.ps1 -Repo flipt-io/flipt -Commit 7578c102814de2d47cebb3184fd4456f36107884 -Servizio server -Porta 8080 -Versioni 10 -Tocca ui -Ambiente FLIPT_AUTHENTICATION_METHODS_TOKEN_ENABLED=true
Riprendere dopo un'interruzione (salta le versioni gia eseguite):  aggiungere -Riprendi.
Poi:  .\E2EReplay.cmd finestre -Campagna tutte

Quali commit: i primi N prima di quello del dataset che modificano qualcosa oltre a documentazione e CI (-Escludi; predefinito '*.md','.github','docs').
Con -Tocca si tengono solo i commit che modificano quei percorsi (per esempio "ui": il codice che i test della UI esercitano): una storia di soli
commit sulla documentazione o sulle dipendenze non mette alla prova nessun test.
-Ambiente KEY=VALUE aggiunge variabili d'ambiente al servizio con un file di override del Compose (nessun file del progetto viene modificato):
serve quando la CI del progetto avvia il servizio con una configurazione che il compose di sviluppo non ha (per flipt, i token di autenticazione).
-PortaInterna (1.2.8): la porta e quella su cui il servizio ascolta dentro il contenitore e la ricetta non la pubblica sul PC (come joplin e tldraw);
l'attesa non guarda localhost ma le porte in ascolto del contenitore (docker exec ... cat /proc/net/tcp), e i test la raggiungono lo stesso con la rete del contenitore.
-ArgomentiBuild NOME=VALORE (1.2.9): argomenti di build scelti a mano (per esempio un argomento che salta i test dentro la build); per ogni versione si fa "compose build --build-arg ..." e poi "up -d --force-recreate".
Le build di Compose si fanno con --progress plain: i log di build contengono l'output del passo che fallisce.
Si ferma dopo 3 versioni di fila che non partono (-MaxFalliti): una notte intera su commit rotti non serve.
Un nuovo ciclo (senza -Riprendi) non unisce le campagne dei cicli precedenti: il momento di inizio e salvato in risultati\cicli\<owner__repo>.json.
#>
param(
    [Parameter(Mandatory = $true)][string]$Repo,
    [Parameter(Mandatory = $true)][string]$Commit,
    [Parameter(Mandatory = $true)][string]$Servizio,
    [Parameter(Mandatory = $true)][int]$Porta,
    [switch]$PortaInterna,
    [string[]]$ArgomentiBuild = @(),
    [string]$FileCompose = 'docker-compose.yml',
    [int]$Versioni = 10,
    [string]$Percorso = '/',
    [string[]]$Escludi = @('*.md', '.github', 'docs'),
    [string[]]$Tocca = @(),
    [string[]]$Ambiente = @(),
    [double]$AttesaMin = 10,
    [double]$BuildMin = 30,
    [int]$MaxFalliti = 3,
    [switch]$Riprendi,
    [string]$Cartella = (Join-Path (Split-Path $PSScriptRoot -Parent) 'risultati')
)
$ErrorActionPreference = 'Continue'
$Escludi = @($Escludi | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$Tocca = @($Tocca | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$Ambiente = @($Ambiente | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$ArgomentiBuild = @($ArgomentiBuild | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
foreach ($a in $ArgomentiBuild) { if ($a -notmatch '^[A-Za-z_][A-Za-z0-9_]*=') { throw "-ArgomentiBuild vuole NOME=VALORE, trovato: $a" } }
$opzArgs = @()
foreach ($a in $ArgomentiBuild) { $opzArgs += @('--build-arg', $a) }
foreach ($a in $Ambiente) { if ($a -notmatch '^[A-Za-z_][A-Za-z0-9_]*=') { throw "-Ambiente vuole NOME=VALORE, trovato: $a" } }
$radice = Split-Path $PSScriptRoot -Parent
$slug = $Repo -replace '[^\w.-]+', '__'
$progetto = 'e2ereplay-' + ($slug.ToLower() -replace '[^a-z0-9_-]', '-')
$clone = Join-Path $Cartella "ricette\_cloni\$slug"
$dirCicli = Join-Path $Cartella 'cicli'
$fileCiclo = Join-Path $dirCicli "$slug.json"
$fileLog = Join-Path $dirCicli "$slug-esecuzione.csv"
New-Item -ItemType Directory -Force -Path $clone, $dirCicli | Out-Null

function Scrivi-Utf8([string]$File, [string]$Testo) { [IO.File]::WriteAllText($File, $Testo, (New-Object Text.UTF8Encoding($false))) }

$os = docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $os -ne 'linux') { throw 'Avvia Docker Desktop con il motore Linux.' }

# 1. Clone e storia
if (-not (Test-Path -LiteralPath (Join-Path $clone '.git'))) {
    git init -q $clone
    git -C $clone remote add origin "https://github.com/$Repo.git"
}
$profondita = [Math]::Max(300, ($Versioni + 1) * 40)
git -C $clone fetch -q --depth=$profondita origin $Commit
if ($LASTEXITCODE -ne 0) { throw "Commit non raggiungibile: $Repo $Commit" }
git -C $clone checkout -q -f --detach $Commit
if ($LASTEXITCODE -ne 0) { throw 'Checkout non riuscito.' }
$inclusi = if ($Tocca.Count) { $Tocca } else { @('.') }
$specifica = @($inclusi) + @($Escludi | ForEach-Object { ":(exclude)$_" })
$precedenti = @(git -C $clone log --first-parent --format=%H -n $Versioni "$Commit^" -- @specifica 2>$null | ForEach-Object { "$_".Trim().ToLower() } | Where-Object { $_ })
$storia = @($Commit.ToLower()) + $precedenti
$perPercorsi = ''
if ($Tocca.Count) { $perPercorsi = ', solo commit che toccano ' + ($Tocca -join ' ') }
Write-Host "Storia: $($storia.Count) commit (baseline + $($precedenti.Count) precedenti) per $Repo$perPercorsi"
if ($precedenti.Count -lt $Versioni) { Write-Host "Attenzione: trovati $($precedenti.Count) commit precedenti su $Versioni richiesti (la storia scaricata arriva fin qui, profondita $profondita)." }

# Variabili d'ambiente del servizio: file di override del Compose accanto al compose (non versionato, il progetto non cambia)
$opzCompose = @('-f', $FileCompose)
if ($Ambiente.Count) {
    $override = 'e2ereplay-override.yml'
    $q = [string][char]39
    $righe = @('services:', "  ${Servizio}:", '    environment:') + @($Ambiente | ForEach-Object { "      - $q" + $_.Replace($q, "$q$q") + $q })
    Scrivi-Utf8 (Join-Path $clone $override) (($righe -join "`n") + "`n")
    $opzCompose += @('-f', $override)
}

# La storia dichiarata: serve a "finestre" per unire le campagne e per sapere quali versioni mancano.
# creatoUtc = inizio del ciclo: "finestre" non unisce le campagne di cicli precedenti (con -Riprendi resta quello del primo avvio).
$creatoUtc = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture)
if ($Riprendi -and (Test-Path -LiteralPath $fileCiclo)) {
    # Letto come testo: ConvertFrom-Json di PowerShell 7 trasforma le stringhe che sembrano date in DateTime
    $testoPrima = Get-Content -LiteralPath $fileCiclo -Raw
    if ($testoPrima -match '"creatoUtc"\s*:\s*"([^"]+)"') { $creatoUtc = $Matches[1] }
}
$json = [ordered]@{ progetto = $Repo; commit = $Commit.ToLower(); compose = $FileCompose; servizio = $Servizio; porta = $Porta; tocca = @($Tocca); ambiente = @($Ambiente); creato = (Get-Date).ToString('s'); creatoUtc = $creatoUtc; storia = @($storia) } | ConvertTo-Json -Depth 4
Scrivi-Utf8 $fileCiclo $json

# Versioni gia eseguite (con -Riprendi)
$fatti = @{}
if ($Riprendi -and (Test-Path -LiteralPath $fileLog)) {
    foreach ($riga in (Get-Content -LiteralPath $fileLog)) {
        $p = $riga -split ';', 3
        if ($p.Count -ge 2 -and $p[1] -eq 'ok') { $fatti[$p[0]] = $true }
    }
} else {
    Scrivi-Utf8 $fileLog ''
}

# "docker <argomenti>" con limite di tempo (-BuildMin): restituisce il codice di uscita come testo, oppure 'timeout'
function Esegui-Docker([string[]]$argomenti, [string]$logOut, [string]$logErr) {
    $p = Start-Process -FilePath 'docker' -ArgumentList $argomenti -WorkingDirectory $clone -NoNewWindow -PassThru -RedirectStandardOutput $logOut -RedirectStandardError $logErr
    $null = $p.Handle # senza questo ExitCode puo risultare vuoto con -NoNewWindow -PassThru
    if (-not $p.WaitForExit([int]($BuildMin * 60000))) { try { $p.Kill() } catch {}; return 'timeout' }
    return "$($p.ExitCode)"
}

function Prova-Porta([int]$porta) {
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$porta$Percorso" -UseBasicParsing -TimeoutSec 5
        return [int]$r.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return $null
    }
}

# Con -PortaInterna: il servizio ascolta sulla porta dentro il contenitore? (stessa lettura di /proc/net/tcp di Prova-Gruppo.ps1)
function Prova-Porta-Dentro([int]$porta) {
    $idc = ("$(docker compose @opzCompose -p $progetto ps -q $Servizio | Select-Object -First 1)").Trim()
    if (-not $idc) { return $null }
    foreach ($riga in @(docker exec $idc cat /proc/net/tcp /proc/net/tcp6 2>$null)) {
        $x = "$riga".Trim() -split '\s+'
        if ($x.Count -lt 4 -or $x[3] -ne '0A') { continue }
        $loc = $x[1] -split ':'
        if ($loc.Count -lt 2 -or $loc[0] -eq '0B00007F') { continue }
        try { if ([Convert]::ToInt32($loc[-1], 16) -eq $porta) { return 'in ascolto' } } catch { }
    }
    return $null
}

$riepilogo = @()
$fallitiDiSeguito = 0
$n = 0
foreach ($sha in $storia) {
    $n++
    $corto = $sha.Substring(0, 8)
    if ($fatti.ContainsKey($sha)) { Write-Host "[$n/$($storia.Count)] $corto gia eseguita, salto"; continue }
    Write-Host "=== [$n/$($storia.Count)] $corto $(Get-Date -Format HH:mm)"
    $esito = 'ok'
    $nota = ''
    $id = ''
    $log = Join-Path $dirCicli "$slug-$corto"
    Push-Location $clone
    try {
        git checkout -q -f --detach $sha 2>$null
        if ($LASTEXITCODE -ne 0) { $esito = 'checkout_fallito' }
        elseif (-not (Test-Path -LiteralPath (Join-Path $clone $FileCompose))) { $esito = 'compose_assente' }
        if ($esito -eq 'ok') {
            # Pulizia di un avvio precedente, poi build e avvio con limite di tempo
            docker compose @opzCompose -p $progetto down -v --remove-orphans *> $null
            $argomenti = @('compose', '--progress', 'plain') + $opzCompose + @('-p', $progetto, 'up', '-d', '--build', '--force-recreate', $Servizio)
            $cronoBuild = [Diagnostics.Stopwatch]::StartNew()
            $codicePre = '0'
            if ($opzArgs.Count) {
                # Con -ArgomentiBuild: prima la build con gli argomenti, poi l'avvio senza ricostruire
                $codicePre = Esegui-Docker (@('compose', '--progress', 'plain') + $opzCompose + @('-p', $progetto, 'build') + $opzArgs + @($Servizio)) "$log-prebuild.log" "$log-prebuild-errori.log"
                $argomenti = @('compose') + $opzCompose + @('-p', $progetto, 'up', '-d', '--force-recreate', $Servizio)
            }
            if ($codicePre -eq 'timeout') { $esito = 'build_timeout' }
            elseif ($codicePre -ne '0') { $esito = 'build_fallita' }
            else {
                $codiceUp = Esegui-Docker $argomenti "$log-build.log" "$log-build-errori.log"
                if ($codiceUp -eq 'timeout') { $esito = 'build_timeout' }
                elseif ($codiceUp -ne '0') { $esito = 'build_fallita' }
            }
            $nota = "build $([int]$cronoBuild.Elapsed.TotalSeconds) s"
        }
        if ($esito -eq 'ok') {
            # Il servizio risponde sulla porta?
            $fine = (Get-Date).AddMinutes($AttesaMin)
            $risposta = $null
            while ((Get-Date) -lt $fine -and $null -eq $risposta) {
                if ($PortaInterna) { $risposta = Prova-Porta-Dentro $Porta } else { $risposta = Prova-Porta $Porta }
                if ($null -eq $risposta) { Start-Sleep -Seconds 5 }
            }
            if ($null -eq $risposta) { $esito = 'porta_non_risponde' }
            elseif ($PortaInterna) { $nota += "; porta $Porta $risposta dentro il contenitore" }
            else { $nota += "; porta $Porta HTTP $risposta" }
        }
        if ($esito -eq 'ok') {
            $id = ("$(docker compose @opzCompose -p $progetto ps -q $Servizio | Select-Object -First 1)").Trim()
            if (-not $id) { $esito = 'servizio_non_trovato' }
        }
        if ($esito -eq 'ok') {
            # Lo strumento su questo solo commit: i test arrivano al backend del contenitore su localhost
            & (Join-Path $radice 'E2EReplay.cmd') esegui -Solo "$Repo@$sha" -Versioni 0 -Classi 'facile,da_provare,escluso' -Rete "container:$id" -NonAprire
            $camp = Get-ChildItem -LiteralPath $Cartella -Directory -Filter 'replay-*' | Sort-Object Name -Descending | Select-Object -First 1
            $fe = if ($camp) { Join-Path $camp.FullName "app\$slug\esito.json" } else { '' }
            if ($fe -and (Test-Path -LiteralPath $fe)) {
                $e = Get-Content -LiteralPath $fe -Raw | ConvertFrom-Json
                if ($e.commit -ne $sha) { $esito = 'esito_di_un_altro_commit' }
                elseif ($e.baseline -and $e.baseline.conteggi) { $nota += "; $($camp.Name): $($e.baseline.conteggi.passati) passati, $($e.baseline.conteggi.falliti) falliti" }
                else { $esito = 'senza_baseline'; $nota += "; $($camp.Name): la suite non e partita" }
            } else {
                $esito = 'nessun_esito'
            }
        }
        # Stato e log del servizio, poi pulizia (anche se qualcosa e andato storto)
        if (Test-Path -LiteralPath (Join-Path $clone $FileCompose)) {
            docker compose @opzCompose -p $progetto ps -a *> "$log-ps.txt"
            docker compose @opzCompose -p $progetto logs --no-color --tail 200 $Servizio *> "$log-server.log"
            docker compose @opzCompose -p $progetto down -v --remove-orphans *> $null
        }
    } finally {
        Pop-Location
    }
    Write-Host "    $esito $nota"
    [IO.File]::AppendAllText($fileLog, "$sha;$esito;$nota`r`n")
    $riepilogo += [pscustomobject]@{ N = $n; Commit = $corto; Esito = $esito; Nota = $nota }
    # Una versione senza la suite avviata non e un test fallito: ma commit di fila che non partono non valgono una notte
    if ($esito -in @('ok', 'senza_baseline', 'nessun_esito', 'esito_di_un_altro_commit')) { $fallitiDiSeguito = 0 } else { $fallitiDiSeguito++ }
    if ($fallitiDiSeguito -ge $MaxFalliti) { Write-Host "Mi fermo: $MaxFalliti versioni di fila senza avvio."; break }
}
git -C $clone checkout -q -f --detach $Commit 2>$null
Write-Host ''
$riepilogo | Format-Table -AutoSize | Out-String | Write-Host
Write-Host "Storia dichiarata: $fileCiclo"
Write-Host "Esiti per versione: $fileLog"
Write-Host 'Riepilogo delle finestre con la storia unita:  .\E2EReplay.cmd finestre -Campagna tutte'
