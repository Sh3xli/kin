# Sets up the on-time timer on this computer: Windows Task Scheduler runs
# timer_tick.ps1 at :00 and :30, which asks GitHub to run the Kin sync.
#
#   powershell -ExecutionPolicy Bypass -File sync\install_timer.ps1          # set up (or update)
#   powershell -ExecutionPolicy Bypass -File sync\install_timer.ps1 -Remove  # take it away
#
# It runs while you're signed in to Windows and the computer is awake. When it's
# off or asleep, GitHub's own schedule in .github/workflows/kin.yml takes over.

param([switch]$Remove)

$name = 'Kin sync timer'
if ($Remove) {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
    Write-Host "Removed '$name'."
    return
}

$tick = Join-Path $PSScriptRoot 'timer_tick.ps1'
# conhost --headless keeps a console window from flashing up every half hour
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
    -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$tick`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 30)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
    -Principal $principal -Force `
    -Description 'Asks GitHub to sync both Garmin bands into Kin at :00 and :30. Log: %LOCALAPPDATA%\Kin\timer.log' | Out-Null

$next = (Get-ScheduledTaskInfo -TaskName $name).NextRunTime
Write-Host "Set up '$name'. Next run: $next"
