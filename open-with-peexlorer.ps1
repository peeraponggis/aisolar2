# Open a file/folder location with PeeXlorer (Lungpee's file manager).
# Rule (13 Dec 2026): use this instead of explorer.exe /select for "open file location".
# Usage:
#   powershell -ExecutionPolicy Bypass -File open-with-peexlorer.ps1 -Path "F:\path\to\file.txt"
#   powershell -ExecutionPolicy Bypass -File open-with-peexlorer.ps1 -Path "F:\some\folder" -Side R
# Behavior:
#   - Folder path  -> PeeXlorer opens that folder
#   - File path    -> PeeXlorer opens its parent folder and selects the file
#   - Reuses the running local server if found (ports 18765-18785), otherwise starts PeeXlorer.bat
param(
  [Parameter(Mandatory = $true)][string]$Path,
  [ValidateSet('L', 'R')][string]$Side = 'L'
)
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bat = Join-Path $dir 'PeeXlorer.bat'
if (-not (Test-Path $bat)) { throw "Missing launcher: $bat" }

# Resolve to absolute path (relative paths are relative to the caller's cwd)
if (-not [System.IO.Path]::IsPathRooted($Path)) { $Path = Join-Path (Get-Location) $Path }
$Path = [System.IO.Path]::GetFullPath($Path)
if (-not (Test-Path -LiteralPath $Path)) { throw "Path not found: $Path" }

function Find-PeeXlorerServer {
  foreach ($port in 18765..18785) {
    try {
      $r = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/roots" -TimeoutSec 1 -ErrorAction Stop
      if ($r.app -eq 'PeeXlorer') { return $port }
    } catch { }
  }
  return $null
}

$port = Find-PeeXlorerServer
if (-not $port) {
  # Start server via bat; it passes the path through and opens the app window itself
  Start-Process $bat -ArgumentList "`"$Path`""
  Write-Host "Started PeeXlorer local server and opening: $Path"
  return
}

$enc = [uri]::EscapeDataString($Path)
$url = "http://127.0.0.1:$port/?app=1&path=$enc&side=$Side"

$base = $env:LOCALAPPDATA
if (-not $base) { $base = $env:TEMP }
$candidates = @(
  @{ Exe = Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'; Profile = 'edge-profile' },
  @{ Exe = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'; Profile = 'edge-profile' },
  @{ Exe = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'; Profile = 'chrome-profile' },
  @{ Exe = Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'; Profile = 'chrome-profile' }
)
foreach ($c in $candidates) {
  if (Test-Path $c.Exe) {
    $profile = Join-Path $base "PeeXlorer\$($c.Profile)"
    New-Item -ItemType Directory -Force $profile | Out-Null
    Start-Process $c.Exe -ArgumentList "`"--app=$url`"", '--window-size=1320,840', "`"--user-data-dir=$profile`""
    Write-Host "Opened with PeeXlorer (app window): $Path"
    return
  }
}
Start-Process $url
Write-Host "Opened with PeeXlorer (browser tab fallback): $Path"
