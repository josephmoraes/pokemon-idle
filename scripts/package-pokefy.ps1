param([Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$audio = Join-Path $PSScriptRoot '../frontend/public/assets/audio'
New-Item -ItemType Directory -Force $OutputPath | Out-Null
foreach ($gen in 2..8) {
    $folder = Join-Path $audio "gen$gen"
    $catalog = Join-Path $folder 'catalog.json'
    if (!(Test-Path $catalog)) { continue }
    $tracks = Get-Content -Raw -Encoding UTF8 $catalog | ConvertFrom-Json
    $path = Join-Path $OutputPath "Pokefy-Gen$gen.zip"
    $zip = [IO.Compression.ZipFile]::Open($path, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($track in $tracks) {
            if ($track.audioSrc -cnotmatch "^/assets/audio/gen$gen/([a-z0-9-]+\.mp3)$") { throw 'Invalid track path' }
            $name = $Matches[1]
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, (Join-Path $folder $name), "Pokefy/gen$gen/$name",
                [IO.Compression.CompressionLevel]::NoCompression) | Out-Null
        }
    } finally { $zip.Dispose() }
    if ((Get-Item $path).Length -ge 2GB) { throw "Release asset too large: $path" }
    Write-Output "$path ($($tracks.Count) tracks)"
}
