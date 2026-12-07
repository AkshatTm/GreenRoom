param(
    [switch]$SkipCargoBuild
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$repoRoot = Split-Path -Parent $PSScriptRoot
& (Join-Path $PSScriptRoot "fetch-sidecars.ps1")

if (-not $SkipCargoBuild) {
    Push-Location $repoRoot
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
        cargo build --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml
        if ($LASTEXITCODE -ne 0) { throw "Rust release build failed" }
    } finally {
        Pop-Location
    }
}

$makensis = Join-Path $env:LOCALAPPDATA "tauri\NSIS-3.13\makensis.exe"
if (-not (Test-Path $makensis)) {
    $cmd = Get-Command makensis.exe -ErrorAction SilentlyContinue
    if ($cmd) {
        $makensis = $cmd.Source
    }
}
if (-not (Test-Path $makensis)) {
    $nsisDir = Join-Path $env:LOCALAPPDATA "tauri\NSIS-3.13"
    New-Item -ItemType Directory -Force -Path $nsisDir | Out-Null
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("nsis-dl-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    try {
        $zip = Join-Path $tmp "nsis-3.13.zip"
        Invoke-WebRequest -Uri "https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.13/nsis-3.13.zip" -OutFile $zip -UseBasicParsing
        Expand-Archive -Path $zip -DestinationPath $tmp -Force
        $inner = Get-ChildItem -Path $tmp -Directory | Where-Object { $_.Name -like "nsis*" } | Select-Object -First 1
        Copy-Item -Path "$($inner.FullName)\*" -Destination $nsisDir -Recurse -Force
    } finally {
        Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    }
}

$outDir = Join-Path $repoRoot "dist\release"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$installerPath = Join-Path $outDir "SpeakMirror_2.0.0_x64-setup.exe"
$nsiScript = Join-Path $repoRoot "src-tauri\installer.nsi"

& $makensis "/DOUT_FILE=$installerPath" $nsiScript
if ($LASTEXITCODE -ne 0) {
    throw "makensis failed with exit code $LASTEXITCODE"
}

$hash = (Get-FileHash -Path $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
$shaFile = Join-Path $outDir "SHA256SUMS.txt"
"$hash  SpeakMirror_2.0.0_x64-setup.exe" | Set-Content -Path $shaFile -Encoding Ascii

Write-Host "Built installer: $installerPath"
Write-Host "SHA-256: $hash"
Get-Item $installerPath, $shaFile | Select-Object Name, Length
