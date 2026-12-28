[CmdletBinding()]
param(
    [string]$SourceRoot = 'E:\Atlas\Atlas_codebase',
    [Parameter(Mandatory=$true)][string]$Destination,
    [switch]$SourceStopped,
    [string]$DbUser = 'atlas',
    [string]$DbName = 'atlas'
)
$ErrorActionPreference = 'Stop'
if (-not $SourceStopped) { throw 'Stop the application and all writers before exporting; pass -SourceStopped after doing so. Keep PostgreSQL running.' }
if ($DbUser -notmatch '^[A-Za-z0-9_]+$' -or $DbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Invalid database name/user.' }
$root = (Resolve-Path -LiteralPath $SourceRoot).Path
if (!(Test-Path -LiteralPath (Join-Path $root 'storage') -PathType Container)) { throw 'Source storage missing.' }
$dest = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $dest) { throw 'Choose a new backup directory to prevent overwriting.' }
[IO.Directory]::CreateDirectory($dest) | Out-Null
$remote = '/tmp/atlas-transfer-' + [guid]::NewGuid().ToString('N') + '.dump'
function Assert-Exit([string]$Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed ($LASTEXITCODE)." } }
Push-Location -LiteralPath $root
try {
    docker compose -f compose.yaml exec -T postgres pg_dump -U $DbUser -d $DbName -Fc -f $remote
    Assert-Exit 'Database export'
    docker compose -f compose.yaml exec -T postgres pg_restore --list $remote | Out-Null
    Assert-Exit 'Dump validation'
    docker compose -f compose.yaml cp "postgres:$remote" (Join-Path $dest 'atlas.dump')
    Assert-Exit 'Copy dump'
    # Do NOT use shell redirection to create a binary PostgreSQL dump in PowerShell.
    tar.exe -czf (Join-Path $dest 'storage.tar.gz') -C (Join-Path $root 'storage') .
    Assert-Exit 'Storage export'
    tar.exe -tzf (Join-Path $dest 'storage.tar.gz') | Out-Null
    Assert-Exit 'Storage archive validation'
    $utf8 = [Text.UTF8Encoding]::new($false)
    [IO.File]::WriteAllText((Join-Path $dest 'image.txt'),"hpds-atlas:1.4.0-production.1" + [char]10,$utf8)
    $lines = foreach ($name in @('atlas.dump','storage.tar.gz','image.txt')) {
        $hash = (Get-FileHash -LiteralPath (Join-Path $dest $name) -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $name"
    }
    [IO.File]::WriteAllText((Join-Path $dest 'SHA256SUMS'),($lines -join [char]10) + [char]10,$utf8)
    Write-Output "Export completed: $dest"
} finally {
    # Only the unique dump created by this invocation is removed.
    docker compose -f compose.yaml exec -T postgres rm -f -- $remote | Out-Null
    Pop-Location
}
