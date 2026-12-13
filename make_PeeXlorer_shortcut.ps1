# สร้าง Desktop shortcut สำหรับ PeeXlorer (รันซ้ำได้ทั้ง 2 เครื่อง)
# ใช้: powershell -ExecutionPolicy Bypass -File make_PeeXlorer_shortcut.ps1
$ErrorActionPreference = 'Stop'
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$html = Join-Path $dir 'PeeXlorer.html'
$ico  = Join-Path $dir 'PeeXlorer.ico'
if (-not (Test-Path $html)) { throw "ไม่พบไฟล์โปรแกรม: $html" }

$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'PeeXlorer.lnk'

$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($lnkPath)
$sc.TargetPath       = $html
$sc.WorkingDirectory = $dir
$sc.Description      = 'PeeXlorer v1.0.1 — โปรแกรมจัดการไฟล์ (2 บาน แท็บหลายแท็บ ธีมสี)'
if (Test-Path $ico) { $sc.IconLocation = "$ico,0" }
$sc.Save()

Write-Host "สร้าง shortcut แล้ว: $lnkPath -> $html"
