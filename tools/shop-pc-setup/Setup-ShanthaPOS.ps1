# Shantha Traders POS - shop computer setup (Windows)
# - checks that the device-lock version of the system is live
# - creates a dedicated Chrome profile for the POS (the device key lives in this profile)
# - creates a desktop shortcut "Shantha Traders POS" (direct printing, same profile every time)
# - optionally starts the POS when Windows starts
# - opens the login page so pos12345 can be registered to this computer

$ErrorActionPreference = 'Stop'
$AppUrl     = 'https://goviraju.lk/shantha_frontend/'
$NonceUrl   = 'https://goviraju.lk/shantha_backend/public/api/login/nonce'
$ProfileDir = 'C:\ShanthaPOS\ChromeProfile'
$ShortcutName = 'Shantha Traders POS'

function Say($text, $color = 'White') { Write-Host $text -ForegroundColor $color }

Say ''
Say '=== Shantha Traders POS - shop computer setup ===' 'Cyan'
Say ''

# 1. Chrome
$chrome = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) {
    Say 'Google Chrome was not found. Install Chrome and run this setup again.' 'Red'
    Read-Host 'Press Enter to close'; exit 1
}
Say "[OK] Chrome found: $chrome" 'Green'

# 2. Is the new version live?
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $r = Invoke-RestMethod -Uri $NonceUrl -Method Get -TimeoutSec 20
    if (-not $r.nonce) { throw 'no nonce' }
    Say '[OK] The device-lock version is live on the server.' 'Green'
} catch {
    Say '[!!] The server does not have the device-lock version yet (or there is no internet).' 'Yellow'
    Say '     Wait a few minutes after the push for the deploy, then run this setup again.' 'Yellow'
    Read-Host 'Press Enter to close'; exit 1
}

# 3. Dedicated Chrome profile
New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null
Say "[OK] POS Chrome profile: $ProfileDir" 'Green'

# 4. Desktop shortcut (same profile + direct printing every time)
$arguments = "--user-data-dir=`"$ProfileDir`" --kiosk-printing --start-maximized --no-first-run --no-default-browser-check `"$AppUrl`""
$shell = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop "$ShortcutName.lnk"
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = $chrome
$lnk.Arguments = $arguments
$lnk.WorkingDirectory = Split-Path $chrome
$lnk.IconLocation = "$chrome,0"
$lnk.Description = 'Shantha Traders POS (registered device profile)'
$lnk.Save()
Say "[OK] Desktop shortcut created: $ShortcutName" 'Green'

# 5. Optional: start with Windows
$answer = Read-Host 'Start the POS automatically when Windows starts? (y/n)'
if ($answer -match '^[Yy]') {
    $startup = [Environment]::GetFolderPath('Startup')
    Copy-Item $lnkPath (Join-Path $startup "$ShortcutName.lnk") -Force
    Say '[OK] Added to Windows startup.' 'Green'
}

# 6. Open the login page
Say ''
Say 'Opening the POS login page...' 'Cyan'
Start-Process -FilePath $chrome -ArgumentList $arguments
Say ''
Say '=== LAST STEP (in the window that just opened) ===' 'Cyan'
Say '  Log in with the pos12345 username and both passwords.'
Say '  That first login registers THIS computer. pos12345 will then only work here.'
Say ''
Say 'From now on ALWAYS open the POS with the "Shantha Traders POS" desktop shortcut.' 'Yellow'
Say 'Do not clear site data in that window, and do not use another browser for pos12345.' 'Yellow'
Say ''
Read-Host 'Press Enter to close this window'
