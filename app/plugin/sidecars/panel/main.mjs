import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {SidecarApp,Response} from 'sidecar_sdk';
const here=path.dirname(fileURLToPath(import.meta.url));
let config=null;
const stateRoot=path.join(process.env.LOCALAPPDATA||process.cwd(),'AntigravityGptBridge');
try{config=JSON.parse(fs.readFileSync(path.join(here,'runtime.json'),'utf8'));}catch{try{const install=JSON.parse(fs.readFileSync(path.join(stateRoot,'installation.json'),'utf8'));config={app:install.app,node:path.join(install.app,'runtime/node.exe')};}catch{}}
const base='http://127.0.0.1:57334';
const stateDir=path.join(process.env.LOCALAPPDATA,'AntigravityGptBridge');
async function healthy(){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(1500)});const b=await r.json();return b.service==='antigravity-gpt-subscription-bridge';}catch{return false;}}
let starting;
async function ensureBridge(){
  if(!config)throw new Error('請先從 LMUGPT GitHub Releases 安裝 Windows 執行環境。');
  if(await healthy())return;
  starting??=(async()=>{
    const env={...process.env};delete env.NODE_OPTIONS;
    const log=fs.openSync(path.join(stateDir,'service.log'),'a');
    try{const child=spawn(config.node,[path.join(config.app,'server.mjs')],{cwd:config.app,env,detached:true,windowsHide:true,stdio:['ignore',log,log]});child.on('error',()=>{});child.unref();}finally{fs.closeSync(log);}
    for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,250));if(await healthy())return;}
    throw new Error('橋接服務無法啟動，請重新執行安裝程式。');
  })().finally(()=>{starting=null;});
  return starting;
}
const app=new SidecarApp();
if(!config){app.page('/',()=>new Response('<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>Let me use GPT</title><body style="background:#101115;color:#e9ecf4;font:16px system-ui;padding:32px"><h1>Let me use GPT · LMUGPT</h1><p>請先安裝 Windows 橋接執行環境，再重新開啟 Antigravity。</p><p><a style="color:#a7b8ff" target="_blank" rel="noopener" href="https://github.com/DerpAKA696void/LMUGPT/releases/latest">下載一鍵安裝檔</a></p><p>安裝後使用自己的 ChatGPT 帳號授權；支援版本由安裝程式檢查。</p></body></html>',{contentType:'text/html; charset=utf-8'}));app.run();}else{
for(const [route,file,mime] of [['/','index.html','text/html; charset=utf-8'],['/app.js','app.js','application/javascript'],['/styles.css','styles.css','text/css']]){
  app.page(route,()=>new Response(fs.readFileSync(path.join(config.app,'ui',file),'utf8').replace('__CSRF__',''),{contentType:mime,headers:{'Cache-Control':'no-store'}}));
}
for(const action of ['state','models','login','settings','sync','test'])app.api('/api/'+action,async data=>{
  try{await ensureBridge();const host=JSON.parse(fs.readFileSync(path.join(stateDir,'host.json'),'utf8'));const r=await fetch(base+'/api/'+action,{method:'POST',headers:{Authorization:'Bearer '+host.key,'Content-Type':'application/json'},body:JSON.stringify(data||{}),signal:AbortSignal.timeout(190000)});return new Response(await r.text(),{status:r.status,contentType:'application/json',headers:{'Cache-Control':'no-store'}});}catch(e){return new Response(JSON.stringify({error:e.message}),{status:503,contentType:'application/json'});}
},'POST');
app.run();
ensureBridge().catch(e=>console.error(e.message));
}
