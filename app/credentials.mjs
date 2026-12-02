import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
export function credentialStore(state,account,{platform=process.platform,run=execFileSync,helper=path.join(root,'runtime/lmugpt-keychain')}={}){
  const options={encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:1024*1024,stdio:['pipe','pipe','pipe']};
  if(platform==='darwin')return {
    load(){try{return JSON.parse(run(helper,['get',account],options));}catch(e){if(e.status===3)return null;throw new Error('macOS Keychain is unavailable. Unlock the login keychain and reopen LMUGPT.');}},
    save(data){try{run(helper,['set',account],{...options,input:JSON.stringify(data)});}catch{throw new Error('Unable to save authorization in macOS Keychain.');}},
    remove(){try{run(helper,['delete',account],options);}catch(e){if(e.status!==3)throw new Error('Unable to remove LMUGPT authorization from Keychain.');}}
  };
  if(platform!=='win32')throw new Error('Unsupported credential platform');
  const file=path.join(state,'oauth.dpapi');
  function protect(value,decode=false){
    const cmd="Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); "+(decode?"$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Text.Encoding]::UTF8.GetString($b))":"$b=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($s),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($b))");
    return run('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{...options,input:value});
  }
  return {load(){return fs.existsSync(file)?JSON.parse(protect(fs.readFileSync(file,'utf8'),true)):null;},save(data){fs.writeFileSync(file+'.tmp',protect(JSON.stringify(data)),{mode:0o600});fs.renameSync(file+'.tmp',file);},remove(){fs.rmSync(file,{force:true});}};
}
