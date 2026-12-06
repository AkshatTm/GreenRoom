param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$repoRoot = Split-Path -Parent $PSScriptRoot
$binDir = Join-Path $repoRoot "src-tauri\binaries"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("speakmirror-sidecars-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null

function Assert-Sha256 {
    param(
        [string]$FilePath,
        [string]$ExpectedHash
    )
    $actual = (Get-FileHash -Path $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $ExpectedHash.ToLowerInvariant()) {
        throw "SHA-256 mismatch for $FilePath. Expected $ExpectedHash, got $actual."
    }
}

function Install-SidecarFromZip {
    param(
        [string]$Name,
        [string]$Url,
        [string]$ZipSha256,
        [string]$ExecutableName,
        [string]$TargetPath
    )
    if ((Test-Path $TargetPath) -and (-not $Force)) {
        Write-Host "$Name already present at $TargetPath"
        return
    }
    $zipPath = Join-Path $tempDir "$Name.zip"
    $extractDir = Join-Path $tempDir $Name
    Write-Host "Downloading $Name from $Url"
    Invoke-WebRequest -Uri $Url -OutFile $zipPath -UseBasicParsing
    Write-Host "Verifying SHA-256 for $Name"
    Assert-Sha256 -FilePath $zipPath -ExpectedHash $ZipSha256
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    $found = Get-ChildItem -Path $extractDir -Filter $ExecutableName -Recurse -File | Select-Object -First 1
    if (-not $found) {
        throw "Could not locate $ExecutableName inside $Name archive."
    }
    Copy-Item -Path $found.FullName -Destination $TargetPath -Force
    Write-Host "Installed $Name to $TargetPath"
}

try {
    Install-SidecarFromZip `
        -Name "uv-0.12.7" `
        -Url "https://github.com/astral-sh/uv/releases/download/0.12.7/uv-x86_64-pc-windows-msvc.zip" `
        -ZipSha256 "bf1518af459a3915511a11fdc6e2f43ef9a2afa138b9d498eeb9642fe9d85218" `
        -ExecutableName "uv.exe" `
        -TargetPath (Join-Path $binDir "uv-x86_64-pc-windows-msvc.exe")

    Install-SidecarFromZip `
        -Name "ffmpeg-9.1-essentials" `
        -Url "https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip" `
        -ZipSha256 "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd" `
        -ExecutableName "ffmpeg.exe" `
        -TargetPath (Join-Path $binDir "ffmpeg-x86_64-pc-windows-msvc.exe")
} finally {
    if (Test-Path $tempDir) {
        Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
