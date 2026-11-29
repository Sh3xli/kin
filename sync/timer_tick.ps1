# One tick of the on-time timer: ask GitHub to run the Kin sync now.
# Windows Task Scheduler starts this at :00 and :30 (set up by install_timer.ps1).
# It uses the GitHub CLI's own sign-in, so no key is stored anywhere.

$repo = 'Sh3xli/kin'
$gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
$logDir = Join-Path $env:LOCALAPPDATA 'Kin'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'timer.log'

$code = 1
foreach ($try in 1..3) {
    $out = (& $gh workflow run kin.yml --repo $repo --ref main 2>&1 | Out-String).Trim()
    $code = $LASTEXITCODE
    Add-Content $log ('{0}  try {1}  exit {2}  {3}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $try, $code, $out)
    if ($code -eq 0) { break }
    Start-Sleep -Seconds 20   # waking from sleep or a network blip: give it a moment
}

# keep the log short
$lines = @(Get-Content $log)
if ($lines.Count -gt 600) { $lines | Select-Object -Last 300 | Set-Content $log }
exit $code
