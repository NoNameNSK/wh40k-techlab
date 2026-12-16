[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Install','Remove','Start','Stop')][string]$Action,
  [Parameter(Mandatory)][string]$DataDirectory,
  [string]$Account,
  [string]$TaskName='NadvalCyberFly-Training'
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$data=[IO.Path]::GetFullPath($DataDirectory)
if (-not [IO.Path]::IsPathRooted($DataDirectory) -or $data.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Use an absolute data directory outside the project'
}
$stop=Join-Path $data 'stop'
$existing=Get-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction SilentlyContinue
$tag='NadvalCyberFly training / '+$data
if ($existing -and $existing.Description -ne $tag) {throw 'Task name is in use'}
if ($Action -in 'Stop','Remove'){
  if ($existing) {
    Disable-ScheduledTask -InputObject $existing | Out-Null
    New-Item -ItemType File -Path $stop -Force | Out-Null
    for ($n=0;$n -lt 60;$n++) {
      if ((Get-ScheduledTask -TaskName $TaskName -TaskPath '\').State -ne 'Running') {break}
      Start-Sleep -Seconds 1
    }
    if ($Action -eq 'Remove') {Unregister-ScheduledTask -InputObject $existing -Confirm:$false}
  }
  return
}
if ($Action -eq 'Install'){
  if (-not $Account) {throw 'Specify a dedicated local training account'}
  $user=Get-LocalUser -Name $Account
  if (-not $user.Enabled -or $user.SID -eq [Security.Principal.WindowsIdentity]::GetCurrent().User) {throw 'Use a separate enabled account'}
  if ((Get-LocalGroupMember -SID 'S-1-5-32-544').SID -contains $user.SID) {throw 'Use a non-administrator account'}
  if (-not (Test-Path -LiteralPath (Join-Path $root 'release\training-web\index.html'))) {throw 'Build the dashboard first'}
  if (-not (Test-Path -LiteralPath $data -PathType Container)) {throw 'Prepare the protected directory first'}
  $node=(Get-Command node.exe).Source
  $arguments='--disable-warning=ExperimentalWarning "scripts\training\run.ts" "'+$data.TrimEnd('\')+'"'
  $run=New-ScheduledTaskAction -Execute $node -Argument $arguments -WorkingDirectory $root
  $trigger=New-ScheduledTaskTrigger -AtStartup
  $settings=New-ScheduledTaskSettingsSet -Priority 7 -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -RestartInterval (New-TimeSpan -Minutes 2) -RestartCount 5
  $principal=New-ScheduledTaskPrincipal -UserId $user.SID.Value -LogonType S4U -RunLevel Limited
  Register-ScheduledTask -TaskName $TaskName -TaskPath '\' -Action $run -Trigger $trigger -Principal $principal -Settings $settings -Description $tag -Force | Out-Null
}
if (Test-Path -LiteralPath $stop -PathType Leaf) {Remove-Item -LiteralPath $stop}
Enable-ScheduledTask -TaskName $TaskName -TaskPath '\' | Out-Null
Start-ScheduledTask -TaskName $TaskName -TaskPath '\'
