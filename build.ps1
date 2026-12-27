[CmdletBinding()]
param(
    [ValidateSet('firefox', 'chrome', 'all')]
    [string]$Target = 'firefox'
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Dist = Join-Path $Root 'dist'
$CommonItems = @('background', 'content', 'options', 'popup', 'icons', 'utils')

function New-ExtensionArchive {
    param(
        [Parameter(Mandatory)] [string]$SourceDirectory,
        [Parameter(Mandatory)] [string]$Destination
    )

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path -LiteralPath $Destination) {
        Remove-Item -LiteralPath $Destination -Force
    }

    $archive = [System.IO.Compression.ZipFile]::Open(
        $Destination,
        [System.IO.Compression.ZipArchiveMode]::Create
    )
    try {
        Get-ChildItem -LiteralPath $SourceDirectory -Recurse -File |
            Sort-Object FullName |
            ForEach-Object {
                $relativePath = $_.FullName.Substring($SourceDirectory.Length + 1).Replace('\', '/')
                [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $archive,
                    $_.FullName,
                    $relativePath,
                    [System.IO.Compression.CompressionLevel]::Optimal
                ) | Out-Null
            }
    }
    finally {
        $archive.Dispose()
    }
}

function Build-Extension {
    param([Parameter(Mandatory)] [ValidateSet('firefox', 'chrome')] [string]$Browser)

    $manifestSource = if ($Browser -eq 'firefox') { 'manifest_firefox.json' } else { 'manifest_chrome.json' }
    $packageName = if ($Browser -eq 'firefox') { 'translate_plugin_firefox.xpi' } else { 'translate_plugin_chrome.zip' }
    $manifest = Get-Content -LiteralPath (Join-Path $Root $manifestSource) -Raw -Encoding UTF8 | ConvertFrom-Json
    $outputDirectory = Join-Path $Dist $Browser
    $packagePath = Join-Path $Dist $packageName

    Write-Host "Building Paragraph Translator $($manifest.version) for $Browser..."
    if (-not (Test-Path -LiteralPath $Dist)) {
        New-Item -ItemType Directory -Path $Dist -Force | Out-Null
    }
    if (Test-Path -LiteralPath $outputDirectory) {
        Remove-Item -LiteralPath $outputDirectory -Recurse -Force
    }
    New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null

    foreach ($item in $CommonItems) {
        Copy-Item -LiteralPath (Join-Path $Root $item) -Destination $outputDirectory -Recurse
    }
    Copy-Item -LiteralPath (Join-Path $Root $manifestSource) -Destination (Join-Path $outputDirectory 'manifest.json')
    Copy-Item -LiteralPath (Join-Path $Root 'README.md') -Destination $outputDirectory

    New-ExtensionArchive -SourceDirectory $outputDirectory -Destination $packagePath

    Write-Host "  Extension directory: $outputDirectory"
    Write-Host "  Package: $packagePath"
}

Write-Host "Paragraph Translator build - target: $Target"
if ($Target -eq 'firefox' -or $Target -eq 'all') {
    Build-Extension -Browser 'firefox'
}
if ($Target -eq 'chrome' -or $Target -eq 'all') {
    Build-Extension -Browser 'chrome'
}
Write-Host 'Build complete.'
