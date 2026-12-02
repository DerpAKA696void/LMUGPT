param([Parameter(Mandatory=$true)][string]$SourceExe)
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'Programs/AntigravityGptBridge'
$record=Join-Path $env:LOCALAPPDATA 'AntigravityGptBridge/installation.json'
$installed=Get-Content -LiteralPath $record -Raw|ConvertFrom-Json
Import-Module (Join-Path $PSScriptRoot 'Uninstall.Core.psm1') -Force
$null=Assert-LmugptPath (Join-Path $env:LOCALAPPDATA 'Programs') $root -Tree
$null=Assert-LmugptPath $root $installed.app
$target=Join-Path $root 'Uninstall.exe'
Copy-Item -LiteralPath $SourceExe -Destination $target -Force
$key='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LMUGPT'
New-Item -Path $key -Force|Out-Null
$values=@{DisplayName='Let me use GPT (LMUGPT)';DisplayVersion=$installed.version;Publisher='DerpAKA696void';InstallLocation=$root;DisplayIcon=$target;UninstallString=('"'+$target+'"');URLInfoAbout='https://github.com/DerpAKA696void/LMUGPT';HelpLink='https://github.com/DerpAKA696void/LMUGPT/issues'}
foreach($name in $values.Keys){New-ItemProperty -Path $key -Name $name -Value $values[$name] -PropertyType String -Force|Out-Null}
foreach($name in @('NoModify','NoRepair')){New-ItemProperty -Path $key -Name $name -Value 1 -PropertyType DWord -Force|Out-Null}
Write-Output 'Registered Let me use GPT in Windows Installed apps.'
