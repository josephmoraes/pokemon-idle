param(
    [string] $OutputPath = 'release/PokemonIdleLauncher.exe',
    [string] $ArchivePath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

function Resolve-BuildPath([string] $Path) {
    if ([IO.Path]::IsPathRooted($Path)) { return [IO.Path]::GetFullPath($Path) }
    return [IO.Path]::GetFullPath((Join-Path $root $Path))
}

$output = Resolve-BuildPath $OutputPath
$directory = Split-Path $output -Parent
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$source = Join-Path $PSScriptRoot 'updater/Updater.cs'
$window = Join-Path $PSScriptRoot 'updater/LauncherWindow.cs'
$icon = Join-Path $root 'desktop/assets/pokeball.ico'

if (!(Test-Path $compiler)) {
    throw '.NET Framework x64 compiler not found.'
}

$version = '1.0.4370.26'
$packageName = "microsoft.web.webview2.$version.nupkg"
$cache = Join-Path $root 'build/webview2'
$package = Join-Path $cache $packageName
$installerName = 'MicrosoftEdgeWebview2Setup.exe'
$installer = Join-Path $cache $installerName
New-Item -ItemType Directory -Force -Path $directory, $cache | Out-Null

if (!(Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing `
        -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$packageName" `
        -OutFile "$package.tmp"
    Move-Item -LiteralPath "$package.tmp" -Destination $package -Force
}
if (!(Test-Path -LiteralPath $installer)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $installer
}
$signature = Get-AuthenticodeSignature -LiteralPath $installer
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation,') {
    throw 'The WebView2 Runtime bootstrapper signature could not be verified.'
}

$dependencies = [ordered]@{
    'Microsoft.Web.WebView2.Core.dll' = 'lib/net462/Microsoft.Web.WebView2.Core.dll'
    'Microsoft.Web.WebView2.WinForms.dll' = 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
    'WebView2Loader.dll' = 'runtimes/win-x64/native/WebView2Loader.dll'
    'WebView2-LICENSE.txt' = 'LICENSE.txt'
    'WebView2-NOTICE.txt' = 'NOTICE.txt'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach ($name in $dependencies.Keys) {
        $entry = $zip.GetEntry($dependencies[$name])
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $directory $name), $true)
    }
}
finally { $zip.Dispose() }

Copy-Item -LiteralPath $installer -Destination $directory -Force
$ui = Join-Path $directory 'launcher-ui'
New-Item -ItemType Directory -Force -Path $ui | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot 'updater/ui/*') -Destination $ui -Recurse -Force

$core = Join-Path $directory 'Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $directory 'Microsoft.Web.WebView2.WinForms.dll'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
    /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
    /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll `
    /reference:System.Web.Extensions.dll "/reference:$core" "/reference:$forms" `
    "/win32icon:$icon" "/out:$output" $source $window
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($ArchivePath) {
    $archive = Resolve-BuildPath $ArchivePath
    New-Item -ItemType Directory -Force -Path (Split-Path $archive -Parent) | Out-Null
    $items = @((Split-Path $output -Leaf), $installerName, 'launcher-ui') + @($dependencies.Keys)
    $exclude = if ($env:POKEMON_IDLE_INCLUDE_MP3 -ne '1') { @('--exclude', '*.mp3') } else { @() }
    & tar.exe -a -cf $archive @exclude -C $directory @items
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Get-Item -LiteralPath $archive
}
else {
    Get-Item -LiteralPath $output
}
