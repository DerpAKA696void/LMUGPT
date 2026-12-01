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

static class InstallerProcess {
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
  TextBox log = new TextBox(); Label status = new Label(); Button close = new Button(); bool finished; static bool checkOnly; StringBuilder transcript = new StringBuilder();
  public SetupForm() {
    Text = "Let me use GPT 安裝程式"; ClientSize = new Size(660,430); StartPosition = FormStartPosition.CenterScreen;
    BackColor = Color.FromArgb(16,17,21); ForeColor = Color.FromArgb(235,237,244); Font = new Font("Microsoft JhengHei UI",10);
    Label title = new Label {Text="Let me use GPT",Font=new Font("Segoe UI",24,FontStyle.Bold),Location=new Point(28,22),AutoSize=true};
    status.SetBounds(30,78,600,44); status.Text="正在準備安裝 · 請先儲存 Antigravity 中的工作";
    log.SetBounds(30,132,600,224); log.Multiline=true; log.ReadOnly=true; log.ScrollBars=ScrollBars.Vertical; log.BackColor=Color.FromArgb(26,28,35); log.ForeColor=ForeColor; log.BorderStyle=BorderStyle.None;
    close.Text="完成";close.SetBounds(510,374,120,36);close.Enabled=false;close.FlatStyle=FlatStyle.Flat;close.Click+=(s,e)=>Close();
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
      Directory.CreateDirectory(folder); Line("正在解壓縮內建執行環境…");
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
      ProcessStartInfo info=new ProcessStartInfo("powershell.exe","-NoProfile -NonInteractive -File \""+Path.Combine(folder,"Install.ps1")+"\""+(checkOnly?" -CheckOnly":""));
      info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;info.StandardOutputEncoding=Encoding.UTF8;info.StandardErrorEncoding=Encoding.UTF8;info.WorkingDirectory=folder;
      int exitCode=InstallerProcess.Run(info,Line);
      if(exitCode!=0)throw new Exception("安裝未完成（結束碼 "+exitCode+"），請依上方訊息處理後重新執行。");
      Line(checkOnly?"CHECK_OK":"INSTALL_OK");
      Ui(()=>{status.Text=checkOnly?"相容性檢查通過":"安裝完成 · 右上角 ⋯ → Plugins → Let me use GPT";status.ForeColor=Color.FromArgb(143,223,197);});
    }catch(Exception ex){Line(ex.Message);Ui(()=>{status.Text="安裝未完成 · 詳細原因見下方訊息";status.ForeColor=Color.FromArgb(255,159,159);});}
    finally{
      try{string snapshot;lock(transcript){snapshot=transcript.ToString();}File.WriteAllText(Path.Combine(folder,"setup.log"),snapshot);}catch(Exception ex){Line("無法保存安裝紀錄："+ex.Message);}
      Ui(()=>{finished=true;close.Enabled=true;if(checkOnly)Close();});
    }
  }
  [STAThread] static void Main(string[] args){checkOnly=Array.IndexOf(args,"--check-only")>=0;Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new SetupForm());}
}
