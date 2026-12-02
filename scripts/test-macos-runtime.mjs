import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync,spawn} from 'node:child_process';import {randomUUID,createHash} from 'node:crypto';import {createRequire} from 'node:module';
const root=process.cwd(),app=path.join(root,'build','mac-'+process.arch,'Let me use GPT.app'),payload=path.join(app,'Contents/Resources/payload'),helper=path.join(payload,'runtime/lmugpt-keychain'),account='urn:uuid:'+randomUUID();
const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-mac-runtime-')));let bridge;
try{
 execFileSync(path.join(app,'Contents/MacOS/LMUGPT'),['--ui-smoke',path.join(root,'build','mac-'+process.arch,'manager.png')],{timeout:30000});console.log('PASS AppKit manager window rendered without installation');
 const run=(action,input)=>execFileSync(helper,[action,account],{input,encoding:'utf8',timeout:15000,stdio:['pipe','pipe','pipe']});
 assert.throws(()=>run('get'),e=>e.status===3);run('set','{"fixture":"first"}');assert.equal(JSON.parse(run('get')).fixture,'first');run('set','{"fixture":"updated"}');assert.equal(JSON.parse(run('get')).fixture,'updated');run('delete');assert.throws(()=>run('get'),e=>e.status===3);console.log('PASS native Keychain create/read/update/delete');
 const state=path.join(temp,'Library/Application Support/AntigravityGptBridge');
 bridge=spawn(path.join(payload,'runtime/node'),[path.join(payload,'server.mjs')],{cwd:payload,env:{...process.env,HOME:temp,BRIDGE_PORT:'57336',NODE_OPTIONS:''},stdio:['ignore','ignore','pipe']});let errors='';bridge.stderr.on('data',b=>{errors+=b.toString();});
 let h;for(let i=0;i<50;i++){try{h=await(await fetch('http://127.0.0.1:57336/health')).json();if(h.service==='antigravity-gpt-subscription-bridge')break;}catch{}await new Promise(r=>setTimeout(r,200));}assert.ok(h,errors);
 const host=JSON.parse(fs.readFileSync(path.join(state,'host.json')));const response=await fetch('http://127.0.0.1:57336/api/state',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+host.key},body:JSON.stringify({locale:'en'})});assert.equal(response.status,200);assert.equal((await response.json()).signedIn,false);console.log('PASS bundled Node bridge health and unauthenticated account state; no inference');
 // Exercise real macOS plist/codesign operations against a synthetic app, not a Google binary.
 const {cloneMacApp}=await import('../app/vendor/antigravity-add-model/scripts/macos-clone.mjs');
 const require=createRequire(path.join(root,'app/vendor/antigravity-add-model/package.json')),asar=require('@electron/asar');
 const source=path.join(temp,'Official.app'),resources=path.join(source,'Contents/Resources'),src=path.join(temp,'asar-src');fs.mkdirSync(resources,{recursive:true});fs.mkdirSync(path.join(source,'Contents/MacOS'));fs.mkdirSync(src);fs.writeFileSync(path.join(src,'main.js'),'// fixture original');await asar.createPackage(src,path.join(resources,'app.asar'));
 fs.copyFileSync(path.join(app,'Contents/MacOS/LMUGPT'),path.join(source,'Contents/MacOS/Fixture'));fs.chmodSync(path.join(source,'Contents/MacOS/Fixture'),0o755);
 fs.writeFileSync(path.join(source,'Contents/Info.plist'),JSON.stringify({CFBundleIdentifier:'io.example.lmugpt.fixture',CFBundleExecutable:'Fixture',CFBundleShortVersionString:'0.0.0',CFBundlePackageType:'APPL'}));execFileSync('/usr/bin/plutil',['-convert','xml1',path.join(source,'Contents/Info.plist')]);execFileSync('/usr/bin/codesign',['--force','--sign','-',source]);const before=createHash('sha256').update(fs.readFileSync(path.join(resources,'app.asar'))).digest('hex');
 const clone=path.join(temp,'Clone.app');await cloneMacApp({source,target:clone},{patch:async dest=>{fs.writeFileSync(path.join(src,'main.js'),'// fixture patched');await asar.createPackage(src,path.join(dest,'app.asar'));}});execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',clone]);assert.equal(createHash('sha256').update(fs.readFileSync(path.join(resources,'app.asar'))).digest('hex'),before);console.log('PASS real plist/signature verification of synthetic clone; original archive preserved');
 console.log('MAC_RUNTIME_SMOKE_OK '+process.arch);
}finally{
 if(bridge&&bridge.exitCode===null){bridge.kill('SIGTERM');await new Promise(r=>{bridge.once('exit',r);setTimeout(r,3000);});}
 try{execFileSync(helper,['delete',account],{stdio:'ignore',timeout:10000});}catch{}
 const parent=fs.realpathSync(os.tmpdir());if(!temp.startsWith(parent+path.sep))throw new Error('Unsafe fixture cleanup');fs.rmSync(temp,{recursive:true});
}
