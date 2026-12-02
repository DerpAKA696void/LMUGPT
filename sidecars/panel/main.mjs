import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {SidecarApp,Response} from 'sidecar_sdk';
const here=path.dirname(fileURLToPath(import.meta.url));
let config=null;
const stateRoot=process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support','AntigravityGptBridge'):path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'AntigravityGptBridge');
try{config=JSON.parse(fs.readFileSync(path.join(here,'runtime.json'),'utf8'));}catch{try{const install=JSON.parse(fs.readFileSync(path.join(stateRoot,'installation.json'),'utf8'));config={app:install.app,node:path.join(install.app,'runtime',process.platform==='win32'?'node.exe':'node')};}catch{}}
const base='http://127.0.0.1:57334';
const stateDir=stateRoot;
const strings={
  en:{install:'Install the bridge runtime for your operating system, then reopen Antigravity.',download:'Download the one-click installer',account:'Authorize with your own ChatGPT account after installation. The installer checks supported versions.',missing:'Install the bridge runtime from LMUGPT GitHub Releases first.',start:'The bridge could not start. Run the installer again.',failed:'The bridge is unavailable. Reopen the panel or run the installer again.'},
  'zh-TW':{install:'請先安裝 橋接執行環境，再重新開啟 Antigravity。',download:'下載一鍵安裝檔',account:'安裝後使用自己的 ChatGPT 帳號授權；支援版本由安裝程式檢查。',missing:'請先從 LMUGPT GitHub Releases 安裝 橋接執行環境。',start:'橋接服務無法啟動，請重新執行安裝程式。',failed:'無法連接橋接服務，請重新開啟面板或執行安裝程式。'},
  'zh-CN':{install:'请先安装 桥接运行环境，再重新打开 Antigravity。',download:'下载一键安装程序',account:'安装后使用自己的 ChatGPT 账号授权；支持版本由安装程序检查。',missing:'请先从 LMUGPT GitHub Releases 安装 桥接运行环境。',start:'桥接服务无法启动，请重新运行安装程序。',failed:'无法连接桥接服务，请重新打开面板或运行安装程序。'}
};
function localeFor(requested){
  try{const language=JSON.parse(fs.readFileSync(path.join(stateDir,'preferences.json'),'utf8')).language;if(['en','zh-TW','zh-CN'].includes(language))return language;}catch{}
  const input=typeof requested==='string'?requested:Intl.DateTimeFormat().resolvedOptions().locale;
  const parts=input.trim().replaceAll('_','-').toLowerCase().split('-');
  if(parts[0]==='zh')return parts.includes('hant')?'zh-TW':parts.includes('hans')?'zh-CN':parts.some(p=>['tw','hk','mo'].includes(p))?'zh-TW':'zh-CN';
  return 'en';
}
function bridgeError(code){const error=new Error(code);error.code=code;return error;}
function safeError(error,locale){const code=error?.code==='RUNTIME_MISSING'?'RUNTIME_MISSING':error?.code==='BRIDGE_START_FAILED'?'BRIDGE_START_FAILED':'BRIDGE_UNAVAILABLE';return {error:strings[locale][code==='RUNTIME_MISSING'?'missing':code==='BRIDGE_START_FAILED'?'start':'failed'],errorCode:code};}
async function healthy(){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(1500)});const b=await r.json();return b.service==='antigravity-gpt-subscription-bridge';}catch{return false;}}
let starting;
async function ensureBridge(){
  if(!config)throw bridgeError('RUNTIME_MISSING');
  if(await healthy())return;
  starting??=(async()=>{
    const env={...process.env};delete env.NODE_OPTIONS;
    const log=fs.openSync(path.join(stateDir,'service.log'),'a');
    try{const child=spawn(config.node,[path.join(config.app,'server.mjs')],{cwd:config.app,env,detached:true,windowsHide:true,stdio:['ignore',log,log]});child.on('error',()=>{});child.unref();}finally{fs.closeSync(log);}
    for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,250));if(await healthy())return;}
    throw bridgeError('BRIDGE_START_FAILED');
  })().finally(()=>{starting=null;});
  return starting;
}
const app=new SidecarApp();
if(!config){app.page('/',()=>{const locale=localeFor(),t=strings[locale];return new Response('<!doctype html><html lang="'+locale+'"><meta charset="utf-8"><title>Let me use GPT</title><body style="background:#101115;color:#e9ecf4;font:16px system-ui;padding:32px"><h1>Let me use GPT · LMUGPT</h1><p>'+t.install+'</p><p><a style="color:#a7b8ff" target="_blank" rel="noopener" href="https://github.com/DerpAKA696void/LMUGPT/releases/latest">'+t.download+'</a></p><p>'+t.account+'</p></body></html>',{contentType:'text/html; charset=utf-8'});});app.run();}else{
for(const [route,file,mime] of [['/','index.html','text/html; charset=utf-8'],['/app.js','app.js','application/javascript'],['/i18n.js','i18n.js','application/javascript'],['/usage.js','usage.js','application/javascript'],['/styles.css','styles.css','text/css']]){
  app.page(route,()=>{
    let content=fs.readFileSync(path.join(config.app,'ui',file),'utf8').replace('__CSRF__','');
    // Electron plugin:// pages do not reliably support module script loading.
    // Keep module sources for the browser and serve a self-contained classic script here.
    if(file==='index.html')content=content.replace('type="module" src="app.js"','defer src="app.js"');
    if(file==='app.js')content='(()=>{\n'+fs.readFileSync(path.join(config.app,'ui/i18n.js'),'utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync(path.join(config.app,'ui/usage.js'),'utf8').replace(/^export /gm,'')+'\n'+content.replace(/^import .*?;\r?\n/gm,'')+'\n})();';
    return new Response(content,{contentType:mime,headers:{'Cache-Control':'no-store'}});
  });
}
for(const action of ['state','models','login','settings','language','sync','test','history','advanced-test'])app.api('/api/'+action,async data=>{
  try{await ensureBridge();const host=JSON.parse(fs.readFileSync(path.join(stateDir,'host.json'),'utf8'));const r=await fetch(base+'/api/'+action,{method:'POST',headers:{Authorization:'Bearer '+host.key,'Content-Type':'application/json'},body:JSON.stringify(data||{}),signal:AbortSignal.timeout(380000)});return new Response(await r.text(),{status:r.status,contentType:'application/json',headers:{'Cache-Control':'no-store'}});}catch(e){return new Response(JSON.stringify(safeError(e,localeFor(data?.locale))),{status:503,contentType:'application/json',headers:{'Cache-Control':'no-store'}});}
},'POST');
app.run();
ensureBridge().catch(e=>console.error(safeError(e,localeFor()).error));
}
