param([switch]$CheckOnly,[switch]$DeleteData,[switch]$RestoreIntegration)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
Import-Module (Join-Path $PSScriptRoot 'Uninstall.Core.psm1') -Force
try {
  $local=$env:LOCALAPPDATA;$programs=Join-Path $local 'Programs';$plugins=Join-Path $env:USERPROFILE '.gemini/config/plugins';$modelsParent=Join-Path $env:USERPROFILE '.gemini/antigravity';$menu=[Environment]::GetFolderPath('Programs')
  $ctx=@{local=$local;programs=$programs;installRoot=(Join-Path $programs 'AntigravityGptBridge');state=(Join-Path $local 'AntigravityGptBridge');plugins=$plugins;plugin=(Join-Path $plugins 'lmugpt');menu=$menu;shortcut=(Join-Path $menu 'Let me use GPT.lnk');modelsParent=$modelsParent;modelsFile=(Join-Path $modelsParent 'custom_models.json')}
  $plan=Get-LmugptPlan $ctx
  Write-Output ('LMUGPT '+$plan.version+'; models to remove: '+$plan.modelCount)
  if($plan.shared){Write-Output 'Shared native integration detected. It will be retained to protect other models/plugins.'}
  if($CheckOnly){Write-Output 'UNINSTALL_CHECK_OK: no files or settings changed.';exit 0}
  $exe=Join-Path $programs 'antigravity/Antigravity.exe'
  if(@(Get-Process Antigravity -ErrorAction SilentlyContinue|Where-Object {$_.Path -eq $exe}).Count){throw 'Save your work and fully exit Antigravity, then retry. No files were removed.'}
  $health=$null;try{$health=Invoke-RestMethod 'http://127.0.0.1:57334/health' -TimeoutSec 2}catch{}
  if($health -and $health.service -eq 'antigravity-gpt-subscription-bridge' -and $health.activeRequests -gt 0){throw 'A GPT request is running. Wait for completion before uninstalling.'}
  if($RestoreIntegration -and -not $plan.shared){
    if(Test-Path -LiteralPath $exe){
      & (Join-Path $plan.app 'runtime/node.exe') (Join-Path $plan.app 'vendor/antigravity-add-model/scripts/deploy.mjs') --resources (Join-Path (Split-Path $exe) 'resources') --restore
      if($LASTEXITCODE -ne 0){throw 'Native restore refused or failed. No LMUGPT files were removed. Review the error, or uncheck restore to remove only LMUGPT.'}
    }else{Write-Output 'Antigravity is absent; native restore is unnecessary.'}
  }elseif(-not $RestoreIntegration){Write-Output 'Native integration retained by selection.'}
  # Never stop processes by name alone: match executable AND the installed server entry point.
  foreach($proc in Get-CimInstance Win32_Process -Filter "Name='node.exe'"){
    if(-not $proc.ExecutablePath -or -not $proc.CommandLine){continue}
    if($proc.ExecutablePath.StartsWith($ctx.installRoot+'\',[StringComparison]::OrdinalIgnoreCase) -and $proc.CommandLine.Contains((Join-Path (Split-Path (Split-Path $proc.ExecutablePath)) 'server.mjs'))){Stop-Process -Id $proc.ProcessId -ErrorAction Stop}
  }
  Remove-LmugptFiles $plan -DeleteData:$DeleteData
  $reg='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LMUGPT'
  if(Test-Path $reg){Remove-Item -LiteralPath $reg -Recurse -Force}
  Write-Output 'UNINSTALL_OK'
  if(-not $DeleteData){Write-Output 'Local sign-in, preferences and history retained under %LOCALAPPDATA%\AntigravityGptBridge.'}
  if($plan.shared -or -not $RestoreIntegration){Write-Output 'Shared native integration remains installed; LMUGPT models, panel and runtime have been removed.'}
  exit 0
}catch{Write-Output ('ERROR: '+$_.Exception.Message);exit 1}
