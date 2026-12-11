[CmdletBinding()]
param(
    [string]$OutputPath = (Join-Path (Split-Path $PSScriptRoot -Parent) 'SVLS-source.zip')
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$outputFullPath = [IO.Path]::GetFullPath($OutputPath)
$outputDirectory = Split-Path -Parent $outputFullPath
if (-not (Test-Path -LiteralPath $outputDirectory)) {
    New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
}
if (Test-Path -LiteralPath $outputFullPath) {
    throw "Output already exists. Choose a new path so no existing file is overwritten: $outputFullPath"
}

if ([IO.Path]::GetExtension($outputFullPath) -ne '.zip') {
    throw 'Choose an output file with a .zip extension.'
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$excludedDirectories = @(
    '.git', 'node_modules', 'dist', 'build', '.venv', 'venv',
    '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache'
)
$createdOutput = $false
$fileStream = $null
$archive = $null
try {
    $fileStream = [IO.File]::Open(
        $outputFullPath,
        [IO.FileMode]::CreateNew,
        [IO.FileAccess]::ReadWrite,
        [IO.FileShare]::None
    )
    $createdOutput = $true
    $archive = [IO.Compression.ZipArchive]::new(
        $fileStream,
        [IO.Compression.ZipArchiveMode]::Create,
        $false
    )

    $includedCount = 0
    $files = Get-ChildItem -LiteralPath $projectRoot -File -Recurse -Force
    foreach ($file in $files) {
        $relativePath = $file.FullName.Substring($projectRoot.Length).TrimStart('\', '/')
        $segments = $relativePath -split '[\\/]'
        if ($segments | Where-Object { $excludedDirectories -contains $_ }) { continue }

        $name = $file.Name
        $isExampleEnv = $name -eq '.env.example'
        $isSecretEnv = ($name -eq '.env' -or $name -match '^\.env\.') -and -not $isExampleEnv
        if ($isSecretEnv -or $name.EndsWith('.zip', [StringComparison]::OrdinalIgnoreCase)) { continue }
        if ($file.FullName -eq $outputFullPath) { continue }

        $entryName = $relativePath.Replace('\', '/')
        $entry = $archive.CreateEntry($entryName, [IO.Compression.CompressionLevel]::Optimal)
        $entryStream = $entry.Open()
        try {
            $inputStream = [IO.File]::OpenRead($file.FullName)
            try { $inputStream.CopyTo($entryStream) }
            finally { $inputStream.Dispose() }
        }
        finally { $entryStream.Dispose() }
        $includedCount++
    }

    if ($includedCount -eq 0) { throw 'No source files were included in the archive.' }
    $archive.Dispose()
    $archive = $null
    $fileStream.Dispose()
    $fileStream = $null

    $check = [IO.Compression.ZipFile]::OpenRead($outputFullPath)
    try {
        $unsafeEntries = @($check.Entries | Where-Object {
            $entryName = $_.FullName
            $leaf = [IO.Path]::GetFileName($entryName)
            ($leaf -eq '.env' -or ($leaf -match '^\.env\.' -and $leaf -ne '.env.example')) -or
            ($entryName -split '/') -contains 'node_modules' -or
            ($entryName -split '/') -contains '.git' -or
            ($entryName -split '/') -contains 'dist' -or
            ($entryName -split '/') -contains 'build' -or
            ($entryName -split '/') -contains '.venv' -or
            ($entryName -split '/') -contains 'venv' -or
            ($entryName -split '/') -contains '__pycache__' -or
            ($entryName -split '/') -contains '.pytest_cache'
        })
        if ($unsafeEntries.Count -gt 0) {
            throw "Packaging verification failed; excluded files were found: $($unsafeEntries.FullName -join ', ')"
        }
    }
    finally { $check.Dispose() }

    Write-Output "Created $outputFullPath with $includedCount source files; environment secrets and generated dependencies were excluded."
}
catch {
    if ($archive) { $archive.Dispose() }
    if ($fileStream) { $fileStream.Dispose() }
    if ($createdOutput -and (Test-Path -LiteralPath $outputFullPath)) {
        Remove-Item -LiteralPath $outputFullPath -Force
    }
    throw
}
