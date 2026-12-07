param(
    [Parameter(Mandatory = $true)][string] $PackagePath,
    [Parameter(Mandatory = $true)][string] $OutputPath
)

$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackagePath).Path
$output = [System.IO.Path]::GetFullPath($OutputPath)
$runtime = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$compiler = Join-Path $runtime 'csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'O compilador do .NET Framework x64 não está disponível.'
}

$source = Join-Path $PSScriptRoot 'installer/Setup.cs'
$icon = Join-Path $PSScriptRoot '../desktop/assets/pokeball.ico'
[System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($output)) | Out-Null
$compilerArgs = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/reference:System.IO.Compression.dll', '/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll', '/reference:Microsoft.CSharp.dll',
    "/win32icon:$icon", "/resource:$package,PokemonIdle.Package", "/out:$output", $source
)
& $compiler @compilerArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-Item -LiteralPath $output | Select-Object FullName, Length
