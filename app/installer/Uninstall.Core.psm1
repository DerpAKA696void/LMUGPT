Set-StrictMode -Version Latest
function Assert-LmugptPath($Parent,$Target,[switch]$Tree) {
  $base=[IO.Path]::GetFullPath($Parent).TrimEnd('\')+'\'
  $full=[IO.Path]::GetFullPath($Target)
  if(-not $full.StartsWith($base,[StringComparison]::OrdinalIgnoreCase)){throw 'Uninstall path escaped its expected directory.'}
  $cursor=$full
  while($cursor -and $cursor.Length -ge $base.TrimEnd('\').Length){
    if((Test-Path -LiteralPath $cursor) -and ((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Uninstall refuses symbolic links or junctions.'}
    $cursor=Split-Path $cursor -Parent
  }
  if($Tree -and (Test-Path -LiteralPath $full -PathType Container)){
    $queue=New-Object 'System.Collections.Generic.Queue[string]';$queue.Enqueue($full)
    while($queue.Count){foreach($entry in Get-ChildItem -LiteralPath $queue.Dequeue() -Force){
      if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Uninstall refuses linked files or directories.'}
      if($entry.PSIsContainer){$queue.Enqueue($entry.FullName)}
    }}
  }
  return $full
}
function Get-LmugptPlan($Context) {
  $c=$Context
  $null=Assert-LmugptPath $c.programs $c.installRoot -Tree
  $null=Assert-LmugptPath $c.local $c.state -Tree
  $null=Assert-LmugptPath $c.plugins $c.plugin -Tree
  $null=Assert-LmugptPath $c.menu $c.shortcut
  $null=Assert-LmugptPath $c.modelsParent $c.modelsFile
  $file=Join-Path $c.state 'installation.json'
  if(-not(Test-Path -LiteralPath $file)){throw 'LMUGPT installation record is missing. No files were removed.'}
  $install=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json
  $app=Assert-LmugptPath $c.installRoot $install.app -Tree
  if(-not(Test-Path -LiteralPath (Join-Path $app 'package.json'))){throw 'Installed application is missing.'}
  $package=Get-Content -LiteralPath (Join-Path $app 'package.json') -Raw|ConvertFrom-Json
  if($package.name -ne 'antigravity-gpt-subscription-bridge'){throw 'Application ownership could not be verified.'}
  if(Test-Path -LiteralPath $c.plugin){$manifest=Get-Content -LiteralPath (Join-Path $c.plugin 'plugin.json') -Raw|ConvertFrom-Json;if($manifest.name -ne 'lmugpt'){throw 'Plugin ownership mismatch.'}}
  $models=$null;$owned=@();$others=@()
  if(Test-Path -LiteralPath $c.modelsFile){
    $models=Get-Content -LiteralPath $c.modelsFile -Raw|ConvertFrom-Json
    if($null -eq $models.models -or $models.models -isnot [Array]){throw 'Invalid custom model configuration.'}
    $owned=@($models.models|Where-Object {$_.name -like 'models/chatgpt-plan-*'})
    $others=@($models.models|Where-Object {$_.name -notlike 'models/chatgpt-plan-*'})
  }
  $otherPlugins=@(Get-ChildItem -LiteralPath $c.plugins -Directory -ErrorAction SilentlyContinue|Where-Object {$_.Name -ne 'lmugpt' -and $_.Name -notlike 'lmugpt.stage-*'})
  return @{app=$app;version=$install.version;modelCount=$owned.Count;otherModels=$others.Count;otherPlugins=$otherPlugins.Count;shared=($others.Count -gt 0 -or $otherPlugins.Count -gt 0);models=$models;remaining=$others;context=$c}
}
function Remove-LmugptFiles($Plan,[switch]$DeleteData) {
  $c=$Plan.context
  # Recheck the complete plan immediately before any mutation.
  $fresh=Get-LmugptPlan $c
  if($fresh.models){
    $fresh.models.models=@($fresh.remaining)
    $tmp=$c.modelsFile+'.lmugpt-uninstall-tmp'
    $null=Assert-LmugptPath $c.modelsParent $tmp
    [IO.File]::WriteAllText($tmp,($fresh.models|ConvertTo-Json -Depth 100),(New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $c.modelsFile -Force
  }
  foreach($pair in @(@($c.plugins,$c.plugin),@($c.menu,$c.shortcut),@($c.programs,$c.installRoot))){
    $target=Assert-LmugptPath $pair[0] $pair[1] -Tree
    if(Test-Path -LiteralPath $target){Remove-Item -LiteralPath $target -Recurse -Force}
  }
  if($DeleteData){$target=Assert-LmugptPath $c.local $c.state -Tree;Remove-Item -LiteralPath $target -Recurse -Force}
  else {
    $record=Join-Path $c.state 'installation.json'
    Remove-Item -LiteralPath $record -Force
    [IO.File]::WriteAllText((Join-Path $c.state 'uninstalled.txt'),'LMUGPT removed. Local sign-in, preferences and history retained. Reinstall to reuse them.')
  }
}
Export-ModuleMember -Function Assert-LmugptPath,Get-LmugptPlan,Remove-LmugptFiles
