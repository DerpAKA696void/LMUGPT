using System;

class LocaleTests {
  static int Main() {
    string[,] cases={{"zh-TW","zh-TW"},{"zh-HK","zh-TW"},{"zh-MO","zh-TW"},{"zh-Hant-CN","zh-TW"},{"ZH_hans_TW","zh-CN"},{"zh-CN","zh-CN"},{"zh-SG","zh-CN"},{"zh","zh-CN"},{"en-GB","en"},{"ja-JP","en"},{"","en"}};
    for(int i=0;i<cases.GetLength(0);i++)if(InstallerLanguage.Resolve(cases[i,0])!=cases[i,1])throw new Exception("Unexpected locale for "+cases[i,0]);
    string[] keys={"title","preparing","done","extracting","failedCode","checked","installed","failed","logError"};
    foreach(string locale in new[]{"en","zh-TW","zh-CN"})foreach(string key in keys)if(String.IsNullOrWhiteSpace(InstallerLanguage.Text(key,locale)))throw new Exception("Missing text: "+locale+"/"+key);
    if(!InstallerLanguage.Text("failedCode","en").Contains("{0}")||!InstallerLanguage.Text("failedCode","zh-CN").Contains("{0}")||!InstallerLanguage.Text("failedCode","zh-TW").Contains("{0}"))throw new Exception("Missing exit-code placeholder");
    Console.WriteLine("Installer locale resolution and text coverage passed (11 locale cases, 3 complete dictionaries).");
    return 0;
  }
}
