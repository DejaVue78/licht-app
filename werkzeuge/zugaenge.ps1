# Erzeugt je Person einen eigenen App-Schlüssel, hängt ihn an APP_SCHLUESSEL in worker/.dev.vars an
# und ergänzt worker/einrichtung-links.txt (nicht im Repo). Vorhandene Schlüssel bleiben erhalten.
# Danach hochladen: cd worker; npx -y wrangler@4 secret bulk .dev.vars
# Aufruf: .\zugaenge.ps1 -Personen "Name 1","Name 2"
param([Parameter(Mandatory = $true)][string[]]$Personen)

$basis = Split-Path -Parent $PSScriptRoot
$vars = Join-Path $basis "worker\.dev.vars"
$links = Join-Path $basis "worker\einrichtung-links.txt"
$app = "https://dejavue78.github.io/licht-app/app/"
$worker = "https://led-app.aras78-ta.workers.dev"
$utf8 = New-Object System.Text.UTF8Encoding $false

function Neuer-Schluessel {
    $b = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    -join ($b | ForEach-Object { $_.ToString("x2") })
}

$text = [IO.File]::ReadAllText($vars)
# @() erzwingt eine Liste: bei nur einem Schlüssel wäre es sonst eine Zeichenkette und [0] ihr erstes Zeichen
$alt = @(([regex]::Match($text, '(?m)^APP_SCHLUESSEL=(.*)$').Groups[1].Value).Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_.Length -ge 32 })
if ($alt.Count -lt 1) { throw "Kein gültiger vorhandener App-Schlüssel in .dev.vars" }

$neu = @()
foreach ($p in $Personen) { $neu += @{ Name = $p; Schluessel = (Neuer-Schluessel) } }

$alle = (@($alt) + @($neu | ForEach-Object { $_.Schluessel })) -join ","
$text = [regex]::Replace($text, '(?m)^APP_SCHLUESSEL=.*$', "APP_SCHLUESSEL=$alle")
[IO.File]::WriteAllText($vars, $text, $utf8)

$zeilen = @()
foreach ($e in $neu) { $zeilen += "$($e.Name):"; $zeilen += "$app#w=$worker&k=$($e.Schluessel)"; $zeilen += "" }
[IO.File]::AppendAllText($links, ($zeilen -join "`r`n") + "`r`n", $utf8)
"Schlüssel gesamt: $($alt.Count + $neu.Count), neu: " + (($neu | ForEach-Object { $_.Name }) -join ", ")
