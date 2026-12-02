using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;

class ProcessTests {
  static int passed;
  static void Check(bool ok,string name){if(!ok)throw new Exception(name);passed++;Console.WriteLine("PASS "+name);}
  static string[] Run(ProcessStartInfo info,out int code){var lines=new List<string>();code=InstallerProcess.Run(info,s=>{lock(lines)lines.Add(s);});return lines.ToArray();}
  static void Save(string file,string content){File.WriteAllText(file,content,new UTF8Encoding(true));}
  static int Main(){
    string folder=Path.Combine(Path.GetTempPath(),"LMUGPT test 中文 O'Brien & "+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);
    try {
      string file=Path.Combine(folder,"fixture.ps1");int code;
      Save(file,"Write-Output 'SCRIPT_RAN'");
      var old=new ProcessStartInfo("powershell.exe","-NoProfile -NonInteractive -ExecutionPolicy Restricted -File \""+file+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
      var lines=Run(old,out code);Check(code!=0&&!String.Join("\n",lines).Contains("SCRIPT_RAN"),"Old launch reproduces Restricted policy failure");
      Save(Path.Combine(folder,"helper.psm1"),"function Get-Fixture { 'MODULE_OK' }; Export-ModuleMember Get-Fixture");
      Save(file,"param([switch]$CheckOnly,[switch]$DeleteData,[switch]$RestoreIntegration)\nImport-Module (Join-Path $PSScriptRoot 'helper.psm1'); Get-Fixture; Write-Output '中文輸出 简体 English'; [Console]::Error.WriteLine('錯誤訊息 错误'); Write-Output ($CheckOnly -and $DeleteData -and $RestoreIntegration); Write-Output (Get-ExecutionPolicy -Scope Process); Write-Output $PSScriptRoot");
      var info=InstallerProcess.PowerShell(file,"-CheckOnly","-DeleteData","-RestoreIntegration");info.EnvironmentVariables["PSExecutionPolicyPreference"]="Restricted";
      lines=Run(info,out code);string text=String.Join("\n",lines);
      if(code!=0)Console.WriteLine("Child exit "+code+": "+text);
      Check(code==0&&text.Contains("MODULE_OK"),"New launch and module import work with inherited Restricted policy");
      Check(text.Contains("中文輸出 简体 English")&&text.Contains("錯誤訊息 错误"),"UTF-8 stdout and stderr round trip");
      Check(text.Contains(folder),"Unicode, apostrophe, space and ampersand path preserved");
      Check(text.Contains("True")&&text.Contains("Bypass"),"All supported switches and process-only policy applied");
      Save(file,"throw '中文錯誤 简体错误'");lines=Run(InstallerProcess.PowerShell(file),out code);
      Check(code==1&&String.Join("\n",lines).Contains("中文錯誤 简体错误"),"Script failure preserves readable error and nonzero exit");
      Save(file,"exit 7");Run(InstallerProcess.PowerShell(file),out code);Check(code==7,"Explicit failure exit code preserved");
      lines=Run(InstallerProcess.PowerShell(Path.Combine(folder,"missing.ps1")),out code);Check(code!=0&&lines.Length>0,"Missing script fails visibly");
      bool refused=false;try{InstallerProcess.PowerShell(file,"-CheckOnly; exit 0");}catch(ArgumentException){refused=true;}Check(refused,"Unexpected switches refused");
      Console.WriteLine("INSTALLER_PROCESS_TESTS_OK: "+passed);return 0;
    } catch(Exception e) {Console.WriteLine("TEST_ERROR "+e.GetType().FullName+": "+e.Message);return 1;} finally {
      // Only this test's known, newly created ordinary files are removed; no recursive deletion.
      foreach(string name in new[]{"fixture.ps1","helper.psm1"}){string p=Path.Combine(folder,name);if(File.Exists(p))File.Delete(p);}
      Directory.Delete(folder,false);
    }
  }
}
