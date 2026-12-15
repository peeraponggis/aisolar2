# Create Desktop shortcut for PeeXlorer (safe to re-run on both machines).
# The shortcut runs PeeXlorer-launch.ps1 hidden (no console window left behind):
# single-instance - re-running focuses the existing window; closing the window stops the server.
# Usage: powershell -ExecutionPolicy Bypass -File make_PeeXlorer_shortcut.ps1
$ErrorActionPreference = 'Stop'
$dir     = Split-Path -Parent $MyInvocation.MyCommand.Path
$html    = Join-Path $dir 'PeeXlorer.html'
$launch  = Join-Path $dir 'PeeXlorer-launch.ps1'
$bat     = Join-Path $dir 'PeeXlorer.bat'
$ico     = Join-Path $dir 'PeeXlorer.ico'
if (-not (Test-Path $html))   { throw "Missing program file: $html" }
if (-not (Test-Path $launch)) { throw "Missing launcher: $launch" }
if (-not (Test-Path $bat))    { throw "Missing launcher bat: $bat" }

$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'PeeXlorer.lnk'

$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path $psExe)) { $psExe = 'powershell.exe' }

$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($lnkPath)
$sc.TargetPath       = $psExe
$sc.Arguments        = '-WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $launch + '"'
$sc.WorkingDirectory = $dir
$sc.Description      = 'PeeXlorer v1.5.3 - file manager (single maximized app window, auto close)'
if (Test-Path $ico) { $sc.IconLocation = "$ico,0" }
$sc.Save()

Write-Host "Shortcut created: $lnkPath -> $psExe (hidden) $launch"
