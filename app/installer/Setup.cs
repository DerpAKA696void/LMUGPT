using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Globalization;

static class InstallerLanguage {
  public static string Resolve(string value) {
    string tag=(value??"").Replace('_','-').ToLowerInvariant();
    if(tag!="zh"&&!tag.StartsWith("zh-"))return "en";
    if(tag.Contains("-hant"))return "zh-TW";
    if(tag.Contains("-hans"))return "zh-CN";
    foreach(string part in tag.Split('-'))if(part=="tw"||part=="hk"||part=="mo")return "zh-TW";
    return "zh-CN";
  }
  public static string Text(string key,string language) {
    bool tw=language=="zh-TW",cn=language=="zh-CN";
    switch(key) {
      case "title":return tw?"Let me use GPT 安裝程式":cn?"Let me use GPT 安装程序":"Let me use GPT Setup";
      case "preparing":return tw?"正在準備安裝 · 請先儲存 Antigravity 中的工作":cn?"正在准备安装 · 请先保存 Antigravity 中的工作":"Preparing setup · Save your work in Antigravity first";
      case "done":return tw?"完成":cn?"完成":"Done";
      case "extracting":return tw?"正在解壓縮內建執行環境…":cn?"正在解压内置运行环境…":"Extracting the bundled runtime…";
      case "failedCode":return tw?"安裝未完成（結束碼 {0}），請依上方訊息處理後重新執行。":cn?"安装未完成（退出代码 {0}），请根据上方提示处理后重试。":"Setup did not finish (exit code {0}). Resolve the issue above and try again.";
      case "checked":return tw?"相容性檢查通過":cn?"兼容性检查通过":"Compatibility check passed";
      case "installed":return tw?"安裝完成 · 右上角 ⋯ → Plugins → LMUGPT":cn?"安装完成 · 右上角 ⋯ → Plugins → LMUGPT":"Installed · Top-right menu → Plugins → LMUGPT";
      case "failed":return tw?"安裝未完成 · 詳細原因見下方訊息":cn?"安装未完成 · 详细原因见下方提示":"Setup did not finish · See the details below";
      case "logError":return tw?"無法保存安裝紀錄：":cn?"无法保存安装记录：":"Could not save the setup log: ";
      default:throw new ArgumentException("Unknown installer text key", "key");
    }
  }
}

static class InstallerProcess {
  public static ProcessStartInfo PowerShell(string script, params string[] switches) {
    // Scope execution policy to this child process. Group Policy still takes precedence.
    // Initialize UTF-8 before loading the file so even script-load errors are readable.
    string command="$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false);$OutputEncoding=[Console]::OutputEncoding;$global:LASTEXITCODE=0;try { & '"+Path.GetFullPath(script).Replace("'","''")+"'";
    foreach(string option in switches) {
      if(String.IsNullOrEmpty(option))continue;
      if(option!="-CheckOnly"&&option!="-DeleteData"&&option!="-RestoreIntegration")throw new ArgumentException("Unsupported installer switch");
      command+=" "+option;
    }
    command+="; $ok=$?; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; if (-not $ok) { exit 1 }; exit 0 } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }";
    string executable=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"WindowsPowerShell","v1.0","powershell.exe");
    var info=new ProcessStartInfo(executable,"-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -OutputFormat Text -EncodedCommand "+Convert.ToBase64String(Encoding.Unicode.GetBytes(command)));
    info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
    info.StandardOutputEncoding=Encoding.UTF8;info.StandardErrorEncoding=Encoding.UTF8;info.WorkingDirectory=Path.GetDirectoryName(Path.GetFullPath(script));
    // Let Windows PowerShell build its own module paths; a PowerShell 7 parent may export incompatible ones.
    info.EnvironmentVariables.Remove("PSModulePath");
    return info;
  }
  public static int Run(ProcessStartInfo info, Action<string> writeLine) {
    using(Process p=new Process()) {
      int outputEnded=0,errorEnded=0;
      p.StartInfo=info;
      p.OutputDataReceived+=(s,e)=>{if(e.Data==null)Interlocked.Exchange(ref outputEnded,1);else writeLine(e.Data);};
      p.ErrorDataReceived+=(s,e)=>{if(e.Data==null)Interlocked.Exchange(ref errorEnded,1);else writeLine(e.Data);};
      p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
      // The parameterless overload also waits indefinitely for redirected EOF.
      // Desktop children may inherit those pipe handles after the installer exits.
      while(!p.WaitForExit(250)){}
      int exitCode=p.ExitCode;
      Stopwatch drain=Stopwatch.StartNew();
      while(drain.ElapsedMilliseconds<1200 &&
        (Interlocked.CompareExchange(ref outputEnded,0,0)==0 || Interlocked.CompareExchange(ref errorEnded,0,0)==0))Thread.Sleep(25);
      try{p.CancelOutputRead();}catch(InvalidOperationException){}
      try{p.CancelErrorRead();}catch(InvalidOperationException){}
      return exitCode;
    }
  }
}

class SetupForm : Form {
  static readonly string language=InstallerLanguage.Resolve(CultureInfo.CurrentUICulture.Name);
  static string T(string key){return InstallerLanguage.Text(key,language);}
  TextBox log = new TextBox(); Label status = new Label(); Button close = new Button(); bool finished; static bool checkOnly; static int resultCode=1; StringBuilder transcript = new StringBuilder();
  public SetupForm() {
    Text = T("title"); ClientSize = new Size(660,430); StartPosition = FormStartPosition.CenterScreen;
    BackColor = Color.FromArgb(16,17,21); ForeColor = Color.FromArgb(235,237,244); Font = new Font("Microsoft JhengHei UI",10);
    Label title = new Label {Text="Let me use GPT",Font=new Font("Segoe UI",24,FontStyle.Bold),Location=new Point(28,22),AutoSize=true};
    status.SetBounds(30,78,600,44); status.Text=T("preparing");
    log.SetBounds(30,132,600,224); log.Multiline=true; log.ReadOnly=true; log.ScrollBars=ScrollBars.Vertical; log.BackColor=Color.FromArgb(26,28,35); log.ForeColor=ForeColor; log.BorderStyle=BorderStyle.None;
    close.Text=T("done");close.SetBounds(510,374,120,36);close.Enabled=false;close.FlatStyle=FlatStyle.Flat;close.Click+=(s,e)=>Close();
    Controls.AddRange(new Control[]{title,status,log,close});
    Shown+=async(s,e)=>{await Task.Run((Action)Install);};
    FormClosing+=(s,e)=>{if(!finished)e.Cancel=true;};
  }
  void Ui(Action action){
    if(IsDisposed||Disposing||!IsHandleCreated)return;
    try{BeginInvoke((Action)(()=>{if(!IsDisposed&&!Disposing)action();}));}catch(InvalidOperationException){}
  }
  void Line(string s){if(s==null)return;lock(transcript){transcript.AppendLine(s);}Ui(()=>{log.AppendText(s+Environment.NewLine);});}
  void Install(){
    string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AntigravityGptBridge","setup",Guid.NewGuid().ToString("N").Substring(0,8));
    try {
      Directory.CreateDirectory(folder); Line(T("extracting"));
      using(Stream input=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
      using(ZipArchive zip=new ZipArchive(input,ZipArchiveMode.Read)) {
        string prefix=Path.GetFullPath(folder)+Path.DirectorySeparatorChar;
        foreach(ZipArchiveEntry entry in zip.Entries){
          string target=Path.GetFullPath(Path.Combine(folder,entry.FullName));
          if(!target.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new IOException("Unsafe archive path.");
          if(String.IsNullOrEmpty(entry.Name)){Directory.CreateDirectory(target);continue;}
          Directory.CreateDirectory(Path.GetDirectoryName(target));
          using(Stream source=entry.Open())using(FileStream dest=File.Create(target)){source.CopyTo(dest);}
        }
      }
      ProcessStartInfo info=InstallerProcess.PowerShell(Path.Combine(folder,"Install.ps1"),checkOnly?"-CheckOnly":"");
      int exitCode=InstallerProcess.Run(info,Line);
      if(exitCode!=0)throw new Exception(String.Format(T("failedCode"),exitCode));
      resultCode=0;
      Line(checkOnly?"CHECK_OK":"INSTALL_OK");
      Ui(()=>{status.Text=checkOnly?T("checked"):T("installed");status.ForeColor=Color.FromArgb(143,223,197);});
    }catch(Exception ex){Line(ex.Message);Ui(()=>{status.Text=T("failed");status.ForeColor=Color.FromArgb(255,159,159);});}
    finally{
      try{string snapshot;lock(transcript){snapshot=transcript.ToString();}File.WriteAllText(Path.Combine(folder,"setup.log"),snapshot);}catch(Exception ex){Line(T("logError")+ex.Message);}
      Ui(()=>{finished=true;close.Enabled=true;if(checkOnly)Close();});
    }
  }
  [STAThread] static int Main(string[] args){checkOnly=Array.IndexOf(args,"--check-only")>=0;Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new SetupForm());return resultCode;}
}
