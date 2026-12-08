$ErrorActionPreference = "Stop"

$takvimKlasoru = Split-Path -Parent $MyInvocation.MyCommand.Path
$electron = Join-Path $takvimKlasoru "node_modules\electron\dist\electron.exe"
$baslatMenusu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$kisayolYolu = Join-Path $baslatMenusu "Takvim.lnk"
$ikon = Join-Path $takvimKlasoru "ikon.ico"

if (-not (Test-Path -LiteralPath $electron -PathType Leaf)) {
  throw "Electron bulunamadı: $electron"
}

$kabuk = New-Object -ComObject WScript.Shell
$kisayol = $kabuk.CreateShortcut($kisayolYolu)
$kisayol.TargetPath = $electron
$kisayol.Arguments = '"' + $takvimKlasoru + '"'
$kisayol.WorkingDirectory = $takvimKlasoru
$kisayol.Description = "Video yayın takvimi"
if (Test-Path -LiteralPath $ikon -PathType Leaf) {
  $kisayol.IconLocation = $ikon
}
$kisayol.Save()

Write-Host "Başlat menüsü kısayolu hazır: $kisayolYolu"
