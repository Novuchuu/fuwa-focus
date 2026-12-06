# Signs the Windows installer for the in-app updater and writes release\<version>\latest.json.
# Reads TAURI_SIGNING_PRIVATE_KEY (and TAURI_SIGNING_PRIVATE_KEY_PASSWORD when the key has one).
# Does not print the key, and does not upload anything. See RELEASING.md.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  Write-Host 'TAURI_SIGNING_PRIVATE_KEY is not set. Nothing was signed. See RELEASING.md.'
  exit 1
}
if (-not $env:TAURI_SIGNING_PUBLIC_KEY) {
  Write-Host 'TAURI_SIGNING_PUBLIC_KEY is not set. Signing can still run, but a build made without that variable cannot verify the file.'
}

$ver = & node -p "require(process.argv[1]).version" (Join-Path $Root 'app\package.json')
if ($LASTEXITCODE -ne 0 -or -not $ver) {
  Write-Host 'Could not read the version from app\package.json.'
  exit 1
}
$ver = $ver.Trim()
$setupName = "fuwa-focus-$ver-setup.exe"
$setup = Join-Path $Root "release\$ver\$setupName"
if (-not (Test-Path -LiteralPath $setup)) {
  Write-Host "Missing $setup. Build the installer first."
  exit 1
}

$notes = "Fuwa Focus $ver"
$logPath = Join-Path $Root 'CHANGELOG.md'
if (Test-Path -LiteralPath $logPath) {
  $log = Get-Content -LiteralPath $logPath -Raw
  $pattern = "(?s)## \[$([regex]::Escape($ver))\][^\r\n]*\r?\n(.*?)(\r?\n## |\z)"
  if ($log -match $pattern) {
    $chunk = $Matches[1].Trim()
    if ($chunk.Length -gt 1200) { $chunk = $chunk.Substring(0, 1200).Trim() }
    if ($chunk) { $notes = $chunk }
  }
}

Push-Location (Join-Path $Root 'app')
try {
  & npm run tauri -- signer sign --app-version $ver $setup
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'Signing failed. This needs Tauri CLI 2.12 or newer, for --app-version. Nothing was written.'
    exit 1
  }
} finally {
  Pop-Location
}

$sigPath = "$setup.sig"
if (-not (Test-Path -LiteralPath $sigPath)) {
  Write-Host "The signature file was not written next to the installer."
  exit 1
}
$signature = (Get-Content -LiteralPath $sigPath -Raw).Trim()
$url = "https://github.com/Novuchuu/fuwa-focus/releases/download/v$ver/$setupName"
$entry = @{ signature = $signature; url = $url }
$manifest = [ordered]@{
  version  = $ver
  notes    = $notes
  pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  platforms = [ordered]@{
    'windows-x86_64'      = $entry
    'windows-x86_64-nsis' = @{ signature = $signature; url = $url }
  }
}
$json = $manifest | ConvertTo-Json -Depth 5
$out = Join-Path $Root "release\$ver\latest.json"
$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($out, $json + "`n", $utf8)
Write-Host "Wrote release\$ver\latest.json"
exit 0
