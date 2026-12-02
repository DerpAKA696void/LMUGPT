using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.Threading.Tasks;
using System.Windows.Forms;

class UninstallForm : Form {
  readonly TextBox log=new TextBox(); readonly CheckBox deleteData=new CheckBox(); readonly CheckBox restore=new CheckBox(); readonly Button action=new Button(); readonly Button close=new Button();
  bool running; readonly string folder;
  static readonly string lang=InstallerLanguage.Resolve(CultureInfo.CurrentUICulture.Name);
  static string L(string tw,string cn,string en){return lang=="zh-TW"?tw:lang=="zh-CN"?cn:en;}
  public UninstallForm(string temp){
    folder=temp;Text="Let me use GPT · "+L("解除安裝","卸载","Uninstall");ClientSize=new Size(690,465);StartPosition=FormStartPosition.CenterScreen;Font=new Font("Microsoft JhengHei UI",10);BackColor=Color.FromArgb(16,17,21);ForeColor=Color.FromArgb(235,237,244);
    Label title=new Label{Text=L("移除 Let me use GPT","卸载 Let me use GPT","Remove Let me use GPT"),Font=new Font("Segoe UI",22,FontStyle.Bold),Location=new Point(24,22),AutoSize=true};
    Label hint=new Label{Text=L("請先儲存工作並完全退出 Antigravity。其他插件會保留。","请先保存工作并完全退出 Antigravity。其他插件会保留。","Save your work and fully exit Antigravity first. Other plugins are preserved."),Location=new Point(26,76),Size=new Size(636,48)};
    deleteData.Text=L("同時刪除本機登入授權、設定與請求歷史（無法復原）","同时删除本机登录授权、设置与请求历史（无法恢复）","Also delete local sign-in, settings and history (cannot be undone)");deleteData.SetBounds(26,126,638,34);
    restore.Text=L("相容且無其他共用插件時，還原原生模型整合","兼容且没有其他共用插件时，还原原生模型集成","Restore native integration when compatible and not shared");restore.SetBounds(26,164,638,34);restore.Checked=true;
    log.SetBounds(26,210,638,175);log.Multiline=true;log.ReadOnly=true;log.ScrollBars=ScrollBars.Vertical;log.BackColor=Color.FromArgb(26,28,35);log.ForeColor=ForeColor;
    action.Text=L("解除安裝","卸载","Uninstall");action.SetBounds(400,405,130,36);close.Text=L("取消","取消","Cancel");close.SetBounds(544,405,120,36);
    close.Click+=(s,e)=>Close();action.Click+=async(s,e)=>{bool purge=deleteData.Checked,undo=restore.Checked;running=true;action.Enabled=false;deleteData.Enabled=false;restore.Enabled=false;close.Enabled=false;int code=await Task.Run(()=>Run(folder,false,purge,undo,Line));running=false;close.Enabled=true;close.Text=L("關閉","关闭","Close");action.Enabled=code!=0;deleteData.Enabled=code!=0;restore.Enabled=code!=0;if(code==0)action.Text=L("已移除","已移除","Removed");};
    FormClosing+=(s,e)=>{if(running)e.Cancel=true;};Controls.AddRange(new Control[]{title,hint,deleteData,restore,log,action,close});
    Shown+=async(s,e)=>{action.Enabled=false;int code=await Task.Run(()=>Run(folder,true,false,false,Line));if(!IsDisposed)action.Enabled=code==0;};
  }
  void Line(string value){if(value==null||IsDisposed)return;try{BeginInvoke((Action)(()=>{if(!IsDisposed)log.AppendText(value+Environment.NewLine);}));}catch(InvalidOperationException){}}
  static int Run(string folder,bool check,bool purge,bool restore,Action<string> write){try{
    var info=new ProcessStartInfo("powershell.exe","-NoProfile -NonInteractive -File \""+Path.Combine(folder,"Uninstall.ps1")+"\""+(check?" -CheckOnly":"")+(purge?" -DeleteData":"")+(restore?" -RestoreIntegration":""));info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;return InstallerProcess.Run(info,write);
  }catch(Exception e){write(e.Message);return 1;}}
  [STAThread] static int Main(string[] args){
    bool worker=Array.IndexOf(args,"--worker")>=0,check=Array.IndexOf(args,"--check-only")>=0;
    string folder=Path.Combine(Path.GetTempPath(),"LMUGPT-Uninstall",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);
    // Run outside the installation directory so the installed EXE can be removed safely.
    if(!worker&&!check){string copy=Path.Combine(folder,"Uninstall.exe");File.Copy(Assembly.GetExecutingAssembly().Location,copy);Process.Start(new ProcessStartInfo(copy,"--worker"){UseShellExecute=false});return 0;}
    foreach(string name in new[]{"Uninstall.ps1","Uninstall.Core.psm1"})using(Stream input=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))using(Stream output=File.Create(Path.Combine(folder,name))){input.CopyTo(output);}
    if(check)return Run(folder,true,false,false,Console.WriteLine);
    Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new UninstallForm(folder));return 0;
  }
}
