import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
let ready=false;try{ready=(await(await fetch('http://127.0.0.1:57334/health')).json()).service==='antigravity-gpt-subscription-bridge';}catch{}
if(!ready){const p=spawn(process.execPath,[path.join(root,'server.mjs')],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'});p.unref();await new Promise(r=>setTimeout(r,1500));}
if(process.platform==='darwin')spawn('/usr/bin/open',['http://127.0.0.1:57334/'],{stdio:'ignore'}).unref();
else spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Start-Process 'http://127.0.0.1:57334/'"],{windowsHide:true,stdio:'ignore'}).unref();
