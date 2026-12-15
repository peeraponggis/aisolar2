$ErrorActionPreference = 'Stop'
$proj = 'F:\LocalAI\aiSolar\tablet-launcher'
$sdk  = 'C:\Users\Lenovo\AppData\Local\Android\Sdk'
$bt   = "$sdk\build-tools\35.0.0"
$aj   = "$sdk\platforms\android-35\android.jar"
$ks   = "$env:USERPROFILE\.android\debug.keystore"

Set-Location $proj
Remove-Item -Recurse -Force classes, dex -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force classes, dex | Out-Null

Write-Host '== javac =='
& javac --release 11 -cp $aj -d classes src\com\lungpee\duo\MainActivity.java
if ($LASTEXITCODE -ne 0) { throw "javac failed $LASTEXITCODE" }

Write-Host '== d8 =='
& "$bt\d8.bat" --release --lib $aj --output dex (Get-ChildItem -Recurse classes -Filter *.class | ForEach-Object FullName)
if ($LASTEXITCODE -ne 0) { throw "d8 failed $LASTEXITCODE" }

Write-Host '== aapt2 compile/link =='
& "$bt\aapt2.exe" compile --dir res -o res.zip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed $LASTEXITCODE" }
& "$bt\aapt2.exe" link -o lungpee-duo-unsigned.apk -I $aj --manifest AndroidManifest.xml res.zip --min-sdk-version 26 --target-sdk-version 27
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed $LASTEXITCODE" }

Write-Host '== add dex =='
Push-Location dex
& "$bt\aapt.exe" add "$proj\lungpee-duo-unsigned.apk" classes.dex
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "aapt add failed $LASTEXITCODE" }
Pop-Location

Write-Host '== zipalign + sign =='
& "$bt\zipalign.exe" -f 4 lungpee-duo-unsigned.apk lungpee-duo-aligned.apk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed $LASTEXITCODE" }
& "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out lungpee-duo.apk lungpee-duo-aligned.apk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed $LASTEXITCODE" }
& "$bt\apksigner.bat" verify lungpee-duo.apk
if ($LASTEXITCODE -ne 0) { throw "verify failed $LASTEXITCODE" }

Get-Item lungpee-duo.apk | Select-Object FullName, @{n='KB';e={[math]::Round($_.Length/1KB,1)}}
Write-Host 'BUILD OK'
