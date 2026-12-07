param([string] $OutputPath = (Join-Path $PSScriptRoot '../Iniciar Pokemon Idle.exe'))

$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'O compilador do .NET Framework x64 não está disponível.'
}

$output = [System.IO.Path]::GetFullPath($OutputPath)
$source = Join-Path $PSScriptRoot 'launcher/Launcher.cs'
$icon = Join-Path $PSScriptRoot '../desktop/assets/pokeball.ico'
& $compiler '/nologo' '/target:winexe' '/platform:x64' '/optimize+' '/codepage:65001' '/reference:System.Windows.Forms.dll' '/reference:System.Drawing.dll' "/win32icon:$icon" "/out:$output" $source
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
