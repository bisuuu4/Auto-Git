<#
.SYNOPSIS
    Global Windows Installer for AutoGit.
.DESCRIPTION
    Verifies Git and Node.js, installs AutoGit dependencies once inside the
    AutoGit directory, creates autogit.cmd, and adds AutoGit to User PATH.
#>

$ErrorActionPreference = "Stop"

$InstallDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$AutoGitScript = Join-Path $InstallDir "autogit.ps1"
$EntryJs = Join-Path $InstallDir "bin\autogit.js"
$CmdShimPath = Join-Path $InstallDir "autogit.cmd"

Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "       AutoGit Global Installer           " -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " Install directory: $InstallDir" -ForegroundColor DarkGray
Write-Host ""

# 1. Verify autogit.ps1 & bin/autogit.js exist
if (-not (Test-Path $AutoGitScript) -or -not (Test-Path $EntryJs)) {
    Write-Host "[x] Could not find autogit.ps1 or bin\autogit.js in $InstallDir" -ForegroundColor Red
    exit 1
}
Write-Host "[+] Found AutoGit CLI files" -ForegroundColor Green

# 2. Check Node.js availability
try {
    $nodeVersion = (& node -v 2>&1)
    if ($LASTEXITCODE -ne 0) { throw "node not found" }
    Write-Host "[+] Found Node.js ($nodeVersion)" -ForegroundColor Green
} catch {
    Write-Host "[x] Node.js (v18+) is required but was not found in PATH." -ForegroundColor Red
    Write-Host "    Install Node.js from https://nodejs.org/ and re-run install.ps1." -ForegroundColor Yellow
    exit 1
}

# 3. Check Git availability
try {
    $gitVersion = (& git --version 2>&1)
    if ($LASTEXITCODE -ne 0) { throw "git not found" }
    Write-Host "[+] Found $gitVersion" -ForegroundColor Green
} catch {
    Write-Host "[x] Git is required but was not found in PATH." -ForegroundColor Red
    Write-Host "    Install Git from https://git-scm.com/ and re-run install.ps1." -ForegroundColor Yellow
    exit 1
}

# 4. Install npm dependencies once inside InstallDir if missing
$nodeModulesPath = Join-Path $InstallDir "node_modules"
if (-not (Test-Path $nodeModulesPath)) {
    Write-Host "[*] Installing AutoGit Node dependencies..." -ForegroundColor Cyan
    Push-Location $InstallDir
    try {
        & npm install --omit=dev --no-fund --no-audit --quiet
        if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
        Write-Host "[+] Dependencies installed." -ForegroundColor Green
    } finally {
        Pop-Location
    }
} else {
    Write-Host "[=] Node dependencies already installed." -ForegroundColor DarkCyan
}

# 5. Create autogit.cmd shim (ASCII encoding so cmd.exe never sees a UTF-8 BOM)
$shimContent = "@echo off`r`npowershell -NoProfile -ExecutionPolicy Bypass -File `"%~dp0autogit.ps1`" %*`r`n"
[System.IO.File]::WriteAllText($CmdShimPath, $shimContent, [System.Text.Encoding]::ASCII)
Write-Host "[+] Created global shim: $CmdShimPath" -ForegroundColor Green

# 6. Safely add InstallDir to Windows User PATH (preserving existing entries, avoiding duplicates)
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$normalizedTarget = $InstallDir.TrimEnd('\', '/')

$existingEntries = @()
if (-not [string]::IsNullOrWhiteSpace($userPath)) {
    $existingEntries = $userPath -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
}

$alreadyInPath = $false
foreach ($entry in $existingEntries) {
    if ($entry.Trim().TrimEnd('\', '/') -ieq $normalizedTarget) {
        $alreadyInPath = $true
        break
    }
}

if ($alreadyInPath) {
    Write-Host "[=] AutoGit directory is already in your User PATH." -ForegroundColor DarkCyan
} else {
    $updatedEntries = @($existingEntries) + @($normalizedTarget)
    $newUserPath = $updatedEntries -join ';'
    [Environment]::SetEnvironmentVariable("Path", $newUserPath, "User")
    Write-Host "[+] Added AutoGit directory to Windows User PATH." -ForegroundColor Green
}

# Also update current PowerShell session PATH so it works immediately here
$sessionEntries = ($env:Path -split ';') | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
$inSessionPath = $false
foreach ($entry in $sessionEntries) {
    if ($entry.Trim().TrimEnd('\', '/') -ieq $normalizedTarget) {
        $inSessionPath = $true
        break
    }
}
if (-not $inSessionPath) {
    $env:Path = "$env:Path;$normalizedTarget"
}

Write-Host ""
Write-Host "==========================================" -ForegroundColor Green
Write-Host "       AutoGit Installed Globally!        " -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Verify installation:" -ForegroundColor White
Write-Host "  1. Run in this terminal:  " -NoNewline -ForegroundColor Gray
Write-Host "autogit -Help" -ForegroundColor Cyan
Write-Host "  2. Open a NEW PowerShell, CMD, Windows Terminal, or VS Code terminal" -ForegroundColor Gray
Write-Host "     inside any Git repository and run:" -ForegroundColor Gray
Write-Host "     " -NoNewline
Write-Host "autogit" -ForegroundColor Cyan
Write-Host ""
