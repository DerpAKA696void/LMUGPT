$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot 'Uninstall.Core.psm1') -Force
$sandbox=Join-Path ([IO.Path]::GetTempPath()) ('LMUGPT-Uninstall-Tests-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $sandbox|Out-Null
$script:passed=0
function Assert($value,$message){if(-not $value){throw $message};$script:passed++;Write-Output ('PASS '+$message)}
function Save($file,$value){[IO.File]::WriteAllText($file,($value|ConvertTo-Json -Depth 20))}
function Fixture($name){
  $base=Join-Path $sandbox $name;$local=Join-Path $base 'local';$programs=Join-Path $local 'Programs';$plugins=Join-Path $base 'plugins';$menu=Join-Path $base 'menu';$models=Join-Path $base 'models'
  $c=@{local=$local;programs=$programs;installRoot=(Join-Path $programs 'AntigravityGptBridge');state=(Join-Path $local 'AntigravityGptBridge');plugins=$plugins;plugin=(Join-Path $plugins 'lmugpt');menu=$menu;shortcut=(Join-Path $menu 'Let me use GPT.lnk');modelsParent=$models;modelsFile=(Join-Path $models 'custom_models.json')}
  $app=Join-Path $c.installRoot 'test-version'
  foreach($dir in @($app,$c.state,$c.plugin,$menu,$models,(Join-Path $plugins 'other-plugin'))){New-Item -ItemType Directory -Path $dir -Force|Out-Null}
  Save (Join-Path $app 'package.json') @{name='antigravity-gpt-subscription-bridge'}
  Save (Join-Path $c.state 'installation.json') @{app=$app;version='test'}
  Save (Join-Path $c.plugin 'plugin.json') @{name='lmugpt'}
  Save $c.modelsFile @{models=@(@{name='models/chatgpt-plan-test';idleTimeout=60000},@{name='models/other';idleTimeout=12345});otherSetting='retain'}
  [IO.File]::WriteAllText($c.shortcut,'fixture');[IO.File]::WriteAllText((Join-Path $c.state 'oauth.dpapi'),'dummy fixture only')
  return $c
}
function Throws($action,$message){$threw=$false;try{& $action}catch{$threw=$true};Assert $threw $message}
try{
  $c=Fixture 'keep';$plan=Get-LmugptPlan $c
  Assert ($plan.modelCount -eq 1 -and $plan.shared) 'Shared integration detected'
  Remove-LmugptFiles $plan
  Assert (-not(Test-Path $c.installRoot) -and -not(Test-Path $c.plugin) -and -not(Test-Path $c.shortcut)) 'Owned application, panel and shortcut removed'
  Assert (Test-Path (Join-Path $c.state 'oauth.dpapi')) 'Default retains local authorization'
  Assert (-not(Test-Path (Join-Path $c.state 'installation.json'))) 'Stale installation record removed'
  $models=Get-Content $c.modelsFile -Raw|ConvertFrom-Json
  Assert ($models.models.Count -eq 1 -and $models.models[0].idleTimeout -eq 12345 -and $models.otherSetting -eq 'retain') 'Other models, routing and root settings retained'
  Assert (Test-Path (Join-Path $c.plugins 'other-plugin')) 'Other plugin retained'
  $c=Fixture 'purge';Remove-LmugptFiles (Get-LmugptPlan $c) -DeleteData
  Assert (-not(Test-Path $c.state)) 'Explicit purge removes local state'
  $c=Fixture 'no-models';Remove-Item -LiteralPath $c.modelsFile;Remove-LmugptFiles (Get-LmugptPlan $c)
  Assert (-not(Test-Path $c.modelsFile)) 'Absent model config stays absent'
  $c=Fixture 'empty';Save $c.modelsFile @{models=@()};$plan=Get-LmugptPlan $c
  Assert ($plan.modelCount -eq 0 -and $plan.otherModels -eq 0) 'Empty model list supported'
  $c=Fixture 'malformed';Save $c.modelsFile @{models='invalid'}
  Throws {Get-LmugptPlan $c} 'Malformed model config rejected'
  Assert (Test-Path $c.plugin) 'Validation failure leaves plugin intact'
  $c=Fixture 'escape';Save (Join-Path $c.state 'installation.json') @{app=($c.installRoot+'-outside');version='test'}
  Throws {Get-LmugptPlan $c} 'Sibling prefix path escape rejected'
  $c=Fixture 'ownership';Save (Join-Path $c.plugin 'plugin.json') @{name='somebody-else'}
  Throws {Get-LmugptPlan $c} 'Plugin ownership mismatch rejected'
  $c=Fixture 'junction';$outside=Join-Path $sandbox 'untouched';New-Item -ItemType Directory -Path $outside|Out-Null
  $link=Join-Path $c.installRoot 'linked';New-Item -ItemType Junction -Path $link -Target $outside|Out-Null
  Throws {Get-LmugptPlan $c} 'Nested junction rejected without traversing target'
  # Remove only the junction itself, never recurse through it.
  [IO.Directory]::Delete($link)
  Assert (Test-Path $outside) 'Junction destination preserved'
  Write-Output ('UNINSTALL_TESTS_OK: '+$script:passed)
}finally{
  $safe=Assert-LmugptPath ([IO.Path]::GetTempPath()) $sandbox -Tree
  Remove-Item -LiteralPath $safe -Recurse -Force
}
