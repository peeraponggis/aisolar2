# Create Desktop shortcut for PeeXlorer (safe to re-run on both machines).
# The shortcut points to PeeXlorer.bat: starts the local server + opens the browser.
# Usage: powershell -ExecutionPolicy Bypass -File make_PeeXlorer_shortcut.ps1
$ErrorActionPreference = 'Stop'
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$html = Join-Path $dir 'PeeXlorer.html'
$bat  = Join-Path $dir 'PeeXlorer.bat'
$ico  = Join-Path $dir 'PeeXlorer.ico'
if (-not (Test-Path $html)) { throw "Missing program file: $html" }
if (-not (Test-Path $bat))  { throw "Missing launcher: $bat" }

$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'PeeXlorer.lnk'

$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($lnkPath)
$sc.TargetPath       = $bat
$sc.WorkingDirectory = $dir
$sc.Description      = 'PeeXlorer v1.4.1 - file manager (standalone app window, local server)'
if (Test-Path $ico) { $sc.IconLocation = "$ico,0" }
$sc.Save()

Write-Host "Shortcut created: $lnkPath -> $bat"
