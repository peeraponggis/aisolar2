# PeeXlorer supervisor (runs hidden). Keeps the local server alive while a PeeXlorer window is open.
# - Server exits on purpose (all windows closed) and no window remains -> supervisor ends.
# - Server dies/drops while the window is still open -> restart it in the background (PEE_NO_OPEN=1, reuse window).
# - Restart keeps failing -> kill the program (window + node processes) and open a fresh instance.
param([string]$Path = '')
$ErrorActionPreference = 'SilentlyContinue'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverJs = Join-Path $dir 'PeeXlorer-server.js'
if ($Path) { $env:PEE_OPEN_PATH = $Path }

function Get-PeeWindows { @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*PeeXlorer*' -and $_.CommandLine -like '*--app=http://127.0.0.1:*' }) }
function Stop-PeeAll {
  Get-PeeWindows | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*PeeXlorer*edge-profile*' -or $_.CommandLine -like '*PeeXlorer*chrome-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*PeeXlorer-server*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}

$fails = 0
$first = $true
while ($true) {
  $started = Get-Date
  if (-not $first) { $env:PEE_NO_OPEN = '1' }
  $p = Start-Process node -ArgumentList "`"$serverJs`"" -WorkingDirectory $dir -WindowStyle Hidden -PassThru
  $first = $false
  $p.WaitForExit()
  Start-Sleep -Seconds 3
  if ((Get-PeeWindows).Count -eq 0) { break }          # window closed on purpose -> done
  if (((Get-Date) - $started).TotalSeconds -lt 15) { $fails++ } else { $fails = 0 }
  if ($fails -ge 3) {
    # cannot keep the server up: close everything of this program and open it fresh
    Stop-PeeAll
    Start-Sleep -Seconds 2
    Remove-Item Env:PEE_NO_OPEN -ErrorAction SilentlyContinue
    $first = $true
    $fails = 0
  }
}
