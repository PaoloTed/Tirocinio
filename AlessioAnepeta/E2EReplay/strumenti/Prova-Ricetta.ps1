<#
Prova una ricetta Docker Compose gia presente in un repository, al commit del dataset.
Risponde a una sola domanda: "docker compose up --build costruisce e avvia i servizi, e le porte rispondono?"
NON esegue i test Playwright e non dimostra che la suite funzioni contro questa istanza: quello e il passo dopo.

Strumento per chi scrive le ricette (non serve per usare E2EReplay). Esempi (da PowerShell, nella cartella strumenti):
  .\Prova-Ricetta.ps1 -Repo flipt-io/flipt -Commit 7578c102814de2d47cebb3184fd4456f36107884 -Servizi server,ui -Porte 8080,5173 -AttesaMin 25
  .\Prova-Ricetta.ps1 -Repo podkrepi-bg/frontend -Commit cd17003402e7f893e29c48719980fcdfe4525016 -Porte 3040 -Copia '.env.local.example=.env.local'

Scrive in <Cartella>\ricette\<repo>-<data>\ (predefinita: la cartella risultati dello strumento): esito.txt, build.log, ps.txt, logs.txt. Alla fine ferma e cancella i contenitori (usare -Lascia per tenerli).
#>
param(
    [Parameter(Mandatory = $true)][string]$Repo,
    [Parameter(Mandatory = $true)][string]$Commit,
    [string]$FileCompose = 'docker-compose.yml',
    [string[]]$Servizi = @(),
    [string[]]$Porte = @(),
    [string]$Percorso = '/',
    [double]$BuildMin = 30,
    [double]$AttesaMin = 15,
    [string[]]$Copia = @(),
    [switch]$Lascia,
    [string]$Cartella = (Join-Path (Split-Path $PSScriptRoot -Parent) 'risultati')
)
$ErrorActionPreference = 'Continue'
# Accetta sia  -Porte 8080,5173  sia  -Porte '8080,5173'  (idem per -Servizi e -Copia)
$Servizi = @($Servizi | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$Copia = @($Copia | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$Porte = @($Porte | ForEach-Object { $_ -split ',' } | Where-Object { $_ } | ForEach-Object { [int]$_ })
$slug = $Repo -replace '[^\w.-]+', '__'
$progetto = 'e2ereplay-' + ($slug.ToLower() -replace '[^a-z0-9_-]', '-')
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$clone = Join-Path $Cartella "ricette\_cloni\$slug"
$out = Join-Path $Cartella "ricette\$slug-$stamp"
New-Item -ItemType Directory -Force -Path $clone, $out | Out-Null

$os = docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $os -ne 'linux') { throw 'Avvia Docker Desktop con il motore Linux.' }

# 1. Checkout del commit del dataset
if (-not (Test-Path -LiteralPath (Join-Path $clone '.git'))) {
    git init -q $clone
    git -C $clone remote add origin "https://github.com/$Repo.git"
}
git -C $clone fetch -q --depth=1 origin $Commit
if ($LASTEXITCODE -ne 0) { throw "Commit non raggiungibile: $Repo $Commit" }
git -C $clone checkout -q -f --detach $Commit
if ($LASTEXITCODE -ne 0) { throw 'Checkout non riuscito.' }
if (-not (Test-Path -LiteralPath (Join-Path $clone $FileCompose))) { throw "File Compose non trovato al commit: $FileCompose" }

# 2. File di prova da creare una tantum (es. .env.local dal suo esempio). Va dichiarato: e preparazione manuale.
foreach ($c in $Copia) {
    $parti = $c -split '=', 2
    Copy-Item -LiteralPath (Join-Path $clone $parti[0]) -Destination (Join-Path $clone $parti[1]) -Force
}

# 3. Build e avvio, con limite di tempo
$cronoBuild = [Diagnostics.Stopwatch]::StartNew()
$argomenti = @('compose', '-f', $FileCompose, '-p', $progetto, 'up', '-d', '--build') + $Servizi
$p = Start-Process -FilePath 'docker' -ArgumentList $argomenti -WorkingDirectory $clone -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $out 'build.log') -RedirectStandardError (Join-Path $out 'build-errori.log')
$scaduto = -not $p.WaitForExit([int]($BuildMin * 60000))
if ($scaduto) { try { $p.Kill() } catch {} }
$codiceBuild = if ($scaduto) { 'timeout' } else { $p.ExitCode }
$cronoBuild.Stop()

# 4. Le porte rispondono? (qualunque risposta HTTP conta come "risponde", anche 404/500: si registra il codice)
function Prova-Porta([int]$porta) {
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$porta$Percorso" -UseBasicParsing -TimeoutSec 5
        return [int]$r.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return $null
    }
}
$risposte = @{}
if ($codiceBuild -eq 0 -and $Porte.Count -gt 0) {
    $fine = (Get-Date).AddMinutes($AttesaMin)
    $cronoAttesa = [Diagnostics.Stopwatch]::StartNew()
    while ((Get-Date) -lt $fine -and $risposte.Count -lt $Porte.Count) {
        foreach ($porta in $Porte) {
            if ($risposte.ContainsKey($porta)) { continue }
            $codice = Prova-Porta $porta
            if ($null -ne $codice) { $risposte[$porta] = "HTTP $codice dopo $([int]$cronoAttesa.Elapsed.TotalSeconds) s" }
        }
        if ($risposte.Count -lt $Porte.Count) { Start-Sleep -Seconds 5 }
    }
}

# 5. Stato e log dei contenitori, poi pulizia
docker compose -f (Join-Path $clone $FileCompose) -p $progetto ps -a *> (Join-Path $out 'ps.txt')
docker compose -f (Join-Path $clone $FileCompose) -p $progetto logs --no-color --tail 80 *> (Join-Path $out 'logs.txt')
if (-not $Lascia) { docker compose -f (Join-Path $clone $FileCompose) -p $progetto down -v --remove-orphans *> (Join-Path $out 'down.log') }

# 6. Esito
if ($codiceBuild -ne 0) { $verdetto = "BUILD O AVVIO NON RIUSCITI (codice $codiceBuild): leggere build-errori.log" }
elseif ($Porte.Count -eq 0) { $verdetto = 'AVVIATA (nessuna porta da controllare indicata): leggere ps.txt' }
elseif ($risposte.Count -eq $Porte.Count) { $verdetto = 'AVVIO RIUSCITO: tutte le porte rispondono' }
else { $verdetto = 'CONTENITORI AVVIATI MA ALCUNE PORTE NON RISPONDONO: leggere ps.txt e logs.txt' }
$righe = @("Repository: $Repo", "Commit: $Commit", "File Compose: $FileCompose", "Servizi: $($Servizi -join ', ')",
    "File copiati a mano (preparazione una tantum): $($Copia -join '; ')", "Docker: $(docker --version)",
    "Build e avvio: codice $codiceBuild in $([int]$cronoBuild.Elapsed.TotalSeconds) s (limite $BuildMin min)")
foreach ($porta in $Porte) { $righe += "Porta ${porta}: $(if ($risposte.ContainsKey($porta)) { $risposte[$porta] } else { 'nessuna risposta' })" }
$righe += "VERDETTO: $verdetto"
$righe | Set-Content -LiteralPath (Join-Path $out 'esito.txt') -Encoding UTF8
$righe | ForEach-Object { Write-Host $_ }
Write-Host "File in $out"
