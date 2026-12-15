adb shell uiautomator dump /sdcard/ui.xml 2>$null | Out-Null
adb pull /sdcard/ui.xml "C:\Users\Lenovo\AppData\Local\Temp\opencode\ui.xml" 2>$null | Out-Null
try {
  [xml]$x = Get-Content "C:\Users\Lenovo\AppData\Local\Temp\opencode\ui.xml" -Encoding UTF8
  $x.SelectNodes("//*[@text!='' or @clickable='true']") | ForEach-Object {
    "text='$($_.text)' clickable=$($_.clickable) bounds=$($_.bounds) id=$($_.'resource-id')"
  } | Select-Object -First 40
} catch { "UI parse failed: $($_.Exception.Message)" }
