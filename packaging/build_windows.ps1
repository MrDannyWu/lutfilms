<#
.SYNOPSIS
  One-click Windows standalone desktop builder for LUTFILMS · 潜影台 v2.1.

.DESCRIPTION
  1. Compiles TypeScript & Vite production static UI into `backend/static/`
  2. Generates multi-DPI optical icons (`desktop/icons/lutfilms.ico`, `icon.png`)
  3. Freezes standalone Windows desktop app via PyInstaller -> `dist/LUTFILMS/LUTFILMS.exe`
  4. Runs hermetic frozen binary self-test (`dist/LUTFILMS/LUTFILMS.exe --self-test`)
  5. Optional `-WithTauri`: builds single-file sidecar and runs `cargo tauri build` for `.msi` / NSIS installer
#>

param(
    [switch]$SkipFrontend,
    [switch]$CleanCache,
    [switch]$BuildInstaller,
    [switch]$WithTauri
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$PythonExe = Join-Path $RepoRoot "backend\.venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    throw "Python virtual environment not found at $PythonExe. Run 启动.bat or initialize backend\.venv first."
}

$AppVer = (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
Write-Host "================================================================"
Write-Host "  LUTFILMS v$AppVer - Windows Standalone Desktop Packaging (AGPL-3.0)"
Write-Host "================================================================"

if (-not $SkipFrontend) {
    Write-Host "[1/4] Building WebGL2 production frontend bundle..."
    npm run build --prefix (Join-Path $RepoRoot "frontend")
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
} else {
    Write-Host "[1/4] Reusing prebuilt backend/static frontend bundle."
}

Write-Host "[2/4] Generating multi-DPI optical application icons..."
& $PythonExe (Join-Path $RepoRoot "packaging\generate_icons.py")
if ($LASTEXITCODE -ne 0) { throw "Icon generation failed." }

Write-Host "[3/4] Compiling standalone LUTFILMS.exe desktop bundle via PyInstaller..."
$RunningProc = Get-Process -Name "LUTFILMS" -ErrorAction SilentlyContinue
if ($RunningProc) {
    Write-Host "  -> Closing active LUTFILMS.exe process before replacing dist bundle..."
    $RunningProc | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
}
$env:PYINSTALLER_CONFIG_DIR = Join-Path $RepoRoot "build\pyi_cache"
Push-Location $RepoRoot
try {
    $PyiArgs = @("-m", "PyInstaller", "--noconfirm")
    if ($CleanCache) { $PyiArgs += "--clean" }
    $PyiArgs += (Join-Path $RepoRoot "packaging\LUTFILMS.spec")
    & $PythonExe @PyiArgs
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller packaging failed." }
} finally {
    Pop-Location
}

$OutExe = Join-Path $RepoRoot "dist\LUTFILMS\LUTFILMS.exe"
if (-not (Test-Path $OutExe)) {
    throw "Expected compiled binary missing: $OutExe"
}

Copy-Item -Force (Join-Path $RepoRoot "LICENSE") (Join-Path $RepoRoot "dist\LUTFILMS\LICENSE.txt")
Copy-Item -Force (Join-Path $RepoRoot "NOTICE") (Join-Path $RepoRoot "dist\LUTFILMS\NOTICE.txt")
Copy-Item -Force (Join-Path $RepoRoot "ASSETS_LICENSE.md") (Join-Path $RepoRoot "dist\LUTFILMS\ASSETS_LICENSE.md")
Copy-Item -Force (Join-Path $RepoRoot "THIRD_PARTY_NOTICES.md") (Join-Path $RepoRoot "dist\LUTFILMS\THIRD_PARTY_NOTICES.md")

Write-Host "[4/4] Running frozen executable self-test ($OutExe --self-test)..."
$SelfTestJson = & $OutExe --self-test | Out-String
if ($LASTEXITCODE -ne 0) {
    Write-Host $SelfTestJson
    throw "Frozen LUTFILMS.exe self-test failed."
}
Write-Host $SelfTestJson

$ArtifactForManifest = ""
if ($BuildInstaller) {
    $SetupOutExe = Join-Path $RepoRoot "dist\LUTFILMS_Setup_v${AppVer}_x64.exe"
    $IsccCandidates = @(
        (Get-Command ISCC.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe")
    ) | Where-Object { $_ -and (Test-Path $_) }

    if ($IsccCandidates.Count -gt 0) {
        $IsccExe = $IsccCandidates[0]
        Write-Host "[5/5] Compiling single-file Windows Setup installer via Inno Setup ($IsccExe)..."
        & $IsccExe "/DMyAppVersion=$AppVer" (Join-Path $RepoRoot "packaging\LUTFILMS_Setup.iss")
        if ($LASTEXITCODE -ne 0) { throw "Inno Setup installer build failed." }
        $ArtifactForManifest = $SetupOutExe
    } else {
        Write-Host "[5/5] Compiling native single-file Windows GUI Setup installer ($SetupOutExe)..."
        & $PythonExe (Join-Path $RepoRoot "packaging\build_native_win_installer.py") `
            --source-dir (Join-Path $RepoRoot "dist\LUTFILMS") `
            --output $SetupOutExe `
            --version $AppVer `
            --icon (Join-Path $RepoRoot "desktop\icons\lutfilms.ico")
        if ($LASTEXITCODE -ne 0) { throw "Native Windows Setup installer build failed." }
        $ArtifactForManifest = $SetupOutExe
    }
}

$ManifestArgs = @( (Join-Path $RepoRoot "packaging\generate_release_manifest.py") )
if ($ArtifactForManifest -and (Test-Path $ArtifactForManifest)) {
    $ManifestArgs += @("--artifact", $ArtifactForManifest)
}
& $PythonExe @ManifestArgs
if ($LASTEXITCODE -ne 0) { throw "Failed to generate dist/latest.json release manifest." }

if ($WithTauri) {
    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
        throw "Rust/Cargo is required for -WithTauri (.msi / NSIS installer). Install rustup + tauri-cli first."
    }
    Write-Host "[Tauri] Building one-file sidecar lutfilms-engine-x86_64-pc-windows-msvc.exe..."
    $SidecarDir = Join-Path $RepoRoot "desktop\src-tauri\binaries"
    & $PythonExe -m PyInstaller --noconfirm --clean --onefile --noconsole `
        --name "lutfilms-engine-x86_64-pc-windows-msvc" `
        --distpath $SidecarDir `
        --additional-hooks-dir (Join-Path $RepoRoot "packaging\pyi_hooks") `
        --add-data "$(Join-Path $RepoRoot 'VERSION');." `
        --add-data "$(Join-Path $RepoRoot 'backend\static');static" `
        --exclude-module scipy --exclude-module torch --exclude-module matplotlib --exclude-module PySide6 --exclude-module pandas `
        (Join-Path $RepoRoot "backend\desktop_app.py")
    if ($LASTEXITCODE -ne 0) { throw "Sidecar onefile build failed." }

    Push-Location (Join-Path $RepoRoot "desktop\src-tauri")
    try {
        cargo tauri build
        if ($LASTEXITCODE -ne 0) { throw "Tauri installer build failed." }
    } finally {
        Pop-Location
    }
}

Write-Host "================================================================"
Write-Host "  SUCCESS: Standalone desktop build ready at:"
Write-Host "  $OutExe"
Write-Host "================================================================"
