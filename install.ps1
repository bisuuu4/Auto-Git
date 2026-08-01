# AutoGit Project-Local Installer for Windows PowerShell
# Usage: Run inside your target project directory:
#   iwr -useb https://raw.githubusercontent.com/bisuuu4/AutoGit/master/install.ps1 | iex

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "       AutoGit Project Installer          " -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " Setting up AutoGit locally in: $PWD" -ForegroundColor DarkGray
Write-Host ""

# 1. Check Node.js requirement
try {
    $nodeVersion = node -v
    Write-Host "[+] Found Node.js ($nodeVersion)" -ForegroundColor Green
} catch {
    Write-Host "[x] Node.js is required but not installed or not in PATH." -ForegroundColor Red
    Write-Host "    Please install Node.js (v18+) from https://nodejs.org/" -ForegroundColor Yellow
    exit 1
}

# 2. Check Git requirement
try {
    $gitVersion = git --version
    Write-Host "[+] Found Git ($gitVersion)" -ForegroundColor Green
} catch {
    Write-Host "[x] Git is required but not installed or not in PATH." -ForegroundColor Red
    Write-Host "    Please install Git from https://git-scm.com/" -ForegroundColor Yellow
    exit 1
}

# Repository configuration
$repoUrl = "https://github.com/bisuuu4/AutoGit.git"
$targetDir = Join-Path $PWD ".autogit"

# 3. Clone or update AutoGit inside ./.autogit
Write-Host "`n[*] Setting up isolated AutoGit directory (.autogit)..." -ForegroundColor Cyan

if (Test-Path $targetDir) {
    Write-Host "    .autogit directory exists. Updating code..." -ForegroundColor Yellow
    Push-Location $targetDir
    try {
        git pull origin master --quiet
    } catch {
        Write-Host "    Could not pull latest changes, proceeding with existing files." -ForegroundColor DarkGray
    }
    Pop-Location
} else {
    Write-Host "    Cloning AutoGit into ./.autogit..." -ForegroundColor DarkGray
    $cloneSuccess = $false
    try {
        git clone --depth 1 $repoUrl $targetDir --quiet
        $cloneSuccess = $true
    } catch {
        $cloneSuccess = $false
    }

    # Local fallback copy if remote repo is unreachable
    if (-not $cloneSuccess -or -not (Test-Path $targetDir)) {
        Write-Host "    Remote repo unreachable, performing local fallback copy..." -ForegroundColor Yellow
        New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
        Copy-Item -Path "$PWD\package.json" -Destination $targetDir -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "$PWD\bin" -Destination $targetDir -Recurse -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "$PWD\src" -Destination $targetDir -Recurse -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "$PWD\README.md" -Destination $targetDir -Force -ErrorAction SilentlyContinue
    }
}

# 4. Install standalone dependencies inside ./.autogit
Write-Host "`n[*] Installing standalone Node dependencies inside ./.autogit..." -ForegroundColor Cyan
Push-Location $targetDir
try {
    npm install --omit=dev --no-fund --no-audit --quiet
    Write-Host "[+] Node dependencies installed locally." -ForegroundColor Green
} catch {
    Write-Host "[x] Failed to install npm dependencies in ./.autogit." -ForegroundColor Red
    Pop-Location
    exit 1
}
Pop-Location

# 5. Create local PowerShell launcher script (.\autogit.ps1)
$psContent = "# AutoGit Project Launcher`nSet-Location -Path `$PSScriptRoot`nnode ./.autogit/bin/autogit.js `$args"
Set-Content -Path "autogit.ps1" -Value $psContent -Encoding UTF8
Write-Host "[+] Created project launcher script: .\autogit.ps1" -ForegroundColor Green

# 6. Exclude AutoGit local files in project's .gitignore
$gitignorePath = Join-Path $PWD ".gitignore"
$ignoreEntries = @(".autogit/", "autogit.ps1", "autogit")

if (Test-Path $gitignorePath) {
    $existingContent = Get-Content $gitignorePath -Raw
    $toAppend = @()
    foreach ($entry in $ignoreEntries) {
        if ($existingContent -notmatch [regex]::Escape($entry)) {
            $toAppend += $entry
        }
    }
    if ($toAppend.Count -gt 0) {
        Add-Content -Path $gitignorePath -Value "`n# AutoGit Local Tools`n$($toAppend -join "`n")"
        Write-Host "[+] Added .autogit items to project .gitignore" -ForegroundColor Green
    }
} else {
    $gitignoreContent = "# AutoGit Local Tools`n" + ($ignoreEntries -join "`n") + "`n"
    Set-Content -Path $gitignorePath -Value $gitignoreContent -Encoding UTF8
    Write-Host "[+] Created .gitignore with AutoGit entries." -ForegroundColor Green
}

# 7. Add npm script to package.json if present
$packageJsonPath = Join-Path $PWD "package.json"
if (Test-Path $packageJsonPath) {
    try {
        $jsonContent = Get-Content $packageJsonPath -Raw
        if ($jsonContent -notmatch "autogit") {
            $json = $jsonContent | ConvertFrom-Json
            if (-not $json.scripts) {
                $json | Add-Member -MemberType NoteProperty -Name "scripts" -Value ([PSCustomObject]@{})
            }
            $json.scripts | Add-Member -MemberType NoteProperty -Name "autogit" -Value "node ./.autogit/bin/autogit.js" -ErrorAction SilentlyContinue
            $json | ConvertTo-Json -Depth 10 | Set-Content $packageJsonPath -Encoding UTF8
            Write-Host "[+] Added autogit script to package.json" -ForegroundColor Green
        }
    } catch {
        # Skip gracefully if JSON formatting is custom
    }
}

Write-Host "`n==========================================" -ForegroundColor Green
Write-Host "       AutoGit Setup Complete!            " -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host " Run the tool anytime inside this project:" -ForegroundColor White
Write-Host "   .\autogit" -ForegroundColor Cyan
Write-Host ""
