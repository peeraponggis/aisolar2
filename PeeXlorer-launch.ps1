# PeeXlorer launcher - single instance.
# - If the local server is already running: focus the existing app window (and navigate it to -Path if given). No new window, no new server, no console left behind.
# - If not running: start the server hidden in the background; the server opens the single app window.
#   The server shuts itself down when every PeeXlorer window is closed (heartbeat), so there is nothing to close manually.
# Usage: powershell -ExecutionPolicy Bypass -File PeeXlorer-launch.ps1 [-Path "<file-or-folder>"] [-Side L|R]
param(
  [string]$Path = '',
  [ValidateSet('L', 'R')][string]$Side = 'L'
)
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverJs = Join-Path $dir 'PeeXlorer-server.js'
if (-not (Test-Path $serverJs)) { throw "Missing server file: $serverJs" }

function Test-LocalPort($port) {
  $c = New-Object System.Net.Sockets.TcpClient
  try {
    $ar = $c.BeginConnect('127.0.0.1', $port, $null, $null)
    if ($ar.AsyncWaitHandle.WaitOne(300)) { $c.EndConnect($ar); return $true }
    return $false
  } catch { return $false } finally { $c.Close() }
}
function Invoke-PeeJson($port, $route, $bodyObj) {
  # Direct request bypassing any system proxy (proxy makes closed-port checks hang ~1s each)
  $req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$port$route")
  $req.Proxy = $null
  $req.Timeout = 2000
  if ($bodyObj) {
    $req.Method = 'POST'
    $req.ContentType = 'application/json'
    $bytes = [System.Text.Encoding]::UTF8.GetBytes(($bodyObj | ConvertTo-Json -Compress))
    $req.ContentLength = $bytes.Length
    $stream = $req.GetRequestStream()
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Close()
  }
  $resp = $req.GetResponse()
  $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
  $text = $reader.ReadToEnd()
  $reader.Close()
  $resp.Close()
  return ($text | ConvertFrom-Json)
}
function Find-PeeXlorerServer {
  foreach ($port in 18765..18785) {
    if (-not (Test-LocalPort $port)) { continue }
    try {
      $r = Invoke-PeeJson $port '/api/roots' $null
      if ($r.app -eq 'PeeXlorer') { return $port }
    } catch { }
  }
  return $null
}

$port = Find-PeeXlorerServer
if ($port) {
  $resp = $null
  for ($try_i = 0; $try_i -lt 4 -and -not ($resp -and $resp.clients -gt 0); $try_i++) {
    try { $resp = Invoke-PeeJson $port '/api/request-focus' @{ path = $Path; side = $Side } } catch { $resp = $null }
    if (-not ($resp -and $resp.clients -gt 0)) { Start-Sleep -Seconds 1 }
  }
  if ($resp -and $resp.clients -gt 0) { exit 0 }
  # Server is up but no window is open -> open the (single) app window ourselves
  $enc = ''
  if ($Path) { $enc = '&path=' + [uri]::EscapeDataString($Path) + "&side=$Side" }
  $url = "http://127.0.0.1:$port/?app=1$enc"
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
      Start-Process $c.Exe -ArgumentList "`"--app=$url`"", '--start-maximized', "`"--user-data-dir=$profile`""
      exit 0
    }
  }
  Start-Process $url
  exit 0
}

# No server running: start it hidden; on listen it opens the single app window itself.
if ($Path) {
  if (-not [System.IO.Path]::IsPathRooted($Path)) { $Path = Join-Path (Get-Location) $Path }
  $env:PEE_OPEN_PATH = [System.IO.Path]::GetFullPath($Path)
}
$supJs = Join-Path $dir 'PeeXlorer-supervisor.ps1'
Start-Process powershell -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$supJs`"" -WorkingDirectory $dir -WindowStyle Hidden
# ขอให้หน้าต่างเดิม (ถ้า reconnect กลับมา) โฟกัสตัวเองและพาไป path ที่ขอ — เซิร์ฟเวอร์จะไม่เปิดหน้าต่างใหม่ซ้ำถ้ามีหน้าต่าง reconnect ทัน
if ($Path) {
  for ($try_i = 0; $try_i -lt 10; $try_i++) {
    Start-Sleep -Milliseconds 500
    $p2 = Find-PeeXlorerServer
    if ($p2) {
      try { $null = Invoke-PeeJson $p2 '/api/request-focus' @{ path = $Path; side = $Side } } catch { }
      break
    }
  }
}
exit 0
