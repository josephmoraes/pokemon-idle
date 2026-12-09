param(
    [string] $OutputPath = "release/PokemonIdleLauncher.exe"
)

$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$output = [System.IO.Path]::GetFullPath(
    (Join-Path $root $OutputPath)
)

$compiler = Join-Path $env:WINDIR `
    'Microsoft.NET/Framework64/v4.0.30319/csc.exe'

$source = Join-Path $PSScriptRoot 'updater/Updater.cs'
$icon = Join-Path $root 'desktop/assets/pokeball.ico'

if (!(Test-Path $compiler)) {
    throw 'Compilador .NET Framework nao encontrado.'
}

[System.IO.Directory]::CreateDirectory(
    [System.IO.Path]::GetDirectoryName($output)
) | Out-Null

& $compiler `
    /nologo `
    /target:winexe `
    /platform:x64 `
    /optimize+ `
    /codepage:65001 `
    /reference:System.Windows.Forms.dll `
    /reference:System.Drawing.dll `
    /reference:System.IO.Compression.dll `
    /reference:System.IO.Compression.FileSystem.dll `
    /reference:System.Web.Extensions.dll `
    "/win32icon:$icon" `
    "/out:$output" `
    $source

if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Get-Item $output