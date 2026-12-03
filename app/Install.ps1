param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$root=$PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw|ConvertFrom-Json).version
$runtime=Join-Path $root 'runtime/node.exe'
$exe=Join-Path $env:LOCALAPPDATA 'Programs/antigravity/Antigravity.exe'
$resources=Join-Path (Split-Path $exe) 'resources'
$state=Join-Path $env:LOCALAPPDATA 'AntigravityGptBridge'
$pluginRoot=Join-Path $env:USERPROFILE '.gemini/config/plugins'
$plugin=Join-Path $pluginRoot 'lmugpt'
function SaveJson($value,$file){[IO.File]::WriteAllText($file,($value|ConvertTo-Json -Depth 30),(New-Object Text.UTF8Encoding($false)))}
function RunPatch([string[]]$options){
  & $runtime (Join-Path $root 'vendor/antigravity-add-model/scripts/deploy.mjs') --resources $resources @options
  if($LASTEXITCODE -ne 0){throw 'Antigravity compatibility check or integration failed. No unsupported patch will be applied.'}
}
function SafeChild($parent,$child){
  $parentFull=[IO.Path]::GetFullPath($parent).TrimEnd('\')+'\'
  $childFull=[IO.Path]::GetFullPath($child)
  if(-not $childFull.StartsWith($parentFull,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe installation path.'}
  if((Test-Path -LiteralPath $childFull) -and ((Get-Item -LiteralPath $childFull).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Installation target must not be a junction or symlink.'}
}
try {
  Write-Output 'Checking Antigravity and runtime...'
  if(-not (Test-Path -LiteralPath $exe)){throw 'Install the standalone Antigravity desktop app before installing Let me use GPT.'}
  if(-not (Test-Path -LiteralPath $runtime)){throw 'Bundled Node.js runtime is missing. Please download the complete installer.'}
  if(-not (Test-Path (Join-Path $env:USERPROFILE '.gemini/config/node_modules/sidecar_sdk'))){throw 'Open Antigravity once to initialize its plugin SDK, then run this installer again.'}
  RunPatch @('--check')
  $health=$null
  try{$health=Invoke-RestMethod 'http://127.0.0.1:57334/health' -TimeoutSec 2}catch{}
  if($health -and $health.service -ne 'antigravity-gpt-subscription-bridge'){throw 'Port 57334 is in use by another application.'}
  if($health.activeRequests -gt 0){throw 'A GPT request is still running. Wait for it to finish and run the installer again.'}
  if($CheckOnly){Write-Output 'Preflight passed. No files changed.';exit 0}
  New-Item -ItemType Directory -Force -Path $state,$pluginRoot | Out-Null
  $stamp=Get-Date -Format 'yyyyMMdd-HHmmss-fff'
  $installParent=Join-Path $env:LOCALAPPDATA 'Programs/AntigravityGptBridge'
  $app=Join-Path $installParent ($version+'-'+$stamp)
  SafeChild $installParent $app
  Write-Output 'Installing bundled application...'
  New-Item -ItemType Directory -Force -Path $app | Out-Null
  Copy-Item -Path (Join-Path $root '*') -Destination $app -Recurse -Force
  Write-Output 'Closing Antigravity gracefully for integration...'
  $windows=Get-Process Antigravity -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe -and $_.MainWindowHandle -ne 0}
  foreach($window in $windows){$null=$window.CloseMainWindow()}
  for($i=0;$i -lt 40;$i++){
    $running=@(Get-Process Antigravity -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe})
    if($running.Count -eq 0){break}
    Start-Sleep -Milliseconds 250
  }
  if($running.Count -gt 0){throw 'Antigravity is still running. Save your work, exit it fully, and run the installer again.'}
  Write-Output 'Applying backed-up model integration...'
  RunPatch @()
  Write-Output 'Installing top-right Let me use GPT panel...'
  $staged=Join-Path $pluginRoot ('lmugpt.stage-'+$stamp)
  SafeChild $pluginRoot $staged
  Copy-Item -LiteralPath (Join-Path $app 'plugin') -Destination $staged -Recurse
  $manifestFile=Join-Path $staged 'sidecars/panel/sidecar.json'
  $manifest=Get-Content -LiteralPath $manifestFile -Raw|ConvertFrom-Json
  $manifest.command=Join-Path $app 'runtime/node.exe'
  SaveJson $manifest $manifestFile
  SaveJson @{node=(Join-Path $app 'runtime/node.exe');app=$app} (Join-Path $staged 'sidecars/panel/runtime.json')
  $backup=Join-Path $state ('plugin-backup-'+$stamp)
  SafeChild $pluginRoot $plugin
  SafeChild $state $backup
  if(Test-Path -LiteralPath $plugin){Move-Item -LiteralPath $plugin -Destination $backup}
  try{Move-Item -LiteralPath $staged -Destination $plugin}catch{if(Test-Path -LiteralPath $backup){Move-Item -LiteralPath $backup -Destination $plugin};throw}
  $legacy=Join-Path $pluginRoot 'gpt-bridge'
  SafeChild $pluginRoot $legacy
  if(Test-Path -LiteralPath $legacy){$legacyBackup=Join-Path $state ('legacy-plugin-'+$stamp);SafeChild $state $legacyBackup;Move-Item -LiteralPath $legacy -Destination $legacyBackup}
  Write-Output 'Starting the bridge...'
  if($health){
    $nodeProcesses=Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
    foreach($proc in $nodeProcesses){
      if(($health.pid -and $proc.ProcessId -eq $health.pid -and $proc.CommandLine -match 'server\.mjs') -or
        (-not $health.pid -and $proc.CommandLine -match 'antigravity-gpt-bridge[\\/]server\.mjs')){Stop-Process -Id $proc.ProcessId -ErrorAction Stop}
    }
  }
  $node=Join-Path $app 'runtime/node.exe'
  Start-Process -FilePath $node -ArgumentList ('"'+(Join-Path $app 'server.mjs')+'"') -WorkingDirectory $app -WindowStyle Hidden -RedirectStandardOutput (Join-Path $state 'service.log') -RedirectStandardError (Join-Path $state 'service-error.log') | Out-Null
  $ready=$false
  for($i=0;$i -lt 40;$i++){Start-Sleep -Milliseconds 250;try{$status=Invoke-RestMethod 'http://127.0.0.1:57334/health' -TimeoutSec 2;if($status.version -eq $version){$ready=$true;break}}catch{}}
  if(-not $ready){throw 'The bridge did not start. See the local service-error.log under AntigravityGptBridge.'}
  SaveJson @{version=$version;app=$app;installedAt=[DateTime]::UtcNow.ToString('o')} (Join-Path $state 'installation.json')
  $shell=New-Object -ComObject WScript.Shell
  $shortcut=$shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Let me use GPT.lnk'))
  $shortcut.TargetPath=$node
  $shortcut.Arguments='"'+(Join-Path $app 'launch.mjs')+'"'
  $shortcut.WorkingDirectory=$app
  $shortcut.WindowStyle=7
  $shortcut.Save()
  Write-Output 'Registering Windows uninstall entry...'
  & (Join-Path $app 'installer/Register-Uninstall.ps1') -SourceExe (Join-Path $app 'LMUGPT-Uninstall.exe')
  Start-Process -FilePath $exe -WindowStyle Normal -RedirectStandardOutput (Join-Path $state 'app-launch.log') -RedirectStandardError (Join-Path $state 'app-launch-error.log') | Out-Null
  Start-Process 'http://127.0.0.1:57334/' | Out-Null
  Write-Output 'Installed. Open Antigravity > top-right menu > Plugins > Let me use GPT.'
  exit 0
} catch {
  Write-Output ('ERROR: '+$_.Exception.Message)
  exit 1
}
