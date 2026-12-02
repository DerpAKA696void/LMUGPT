import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn,execFileSync} from 'node:child_process';import {fileURLToPath,pathToFileURL} from 'node:url';
test('HTTP callback recovers once with a fresh code, then saves only a verified identity',{skip:process.platform!=='win32'&&!process.env.LMUGPT_TEST_APP,timeout:25000},async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-auth-recovery-')),config=path.join(dir,'expected.json'),preload=path.join(dir,'preload.mjs'),base='http://127.0.0.1:57338';
 fs.writeFileSync(preload,`import fs from 'node:fs';import os from 'node:os';import assert from 'node:assert/strict';import {generateKeyPairSync,sign,createHash} from 'node:crypto';
 // Isolate app files without changing the native login Keychain's HOME.
 if(process.platform==='darwin')os.homedir=()=>process.env.LMUGPT_TEST_HOME;
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...publicKey.export({format:'jwk'}),kid:'fixture'};let calls=0;
 globalThis.fetch=async(url,options)=>{
  if(url==='https://auth.openai.com/api/accounts/oauth/token'){
   const e=JSON.parse(fs.readFileSync(process.env.LMUGPT_TEST_CONFIG)),p=new URLSearchParams(options.body);calls++;
   assert.equal(p.get('grant_type'),'authorization_code');assert.equal(p.get('client_id'),'issued-fixture');assert.equal(p.get('code'),e.code);assert.equal(p.get('redirect_uri'),e.redirect);assert.equal(p.get('resource'),'https://api.openai.com/v1');assert.equal(createHash('sha256').update(p.get('code_verifier')).digest('base64url'),e.challenge);
   if(e.fail)return Response.json({error:'invalid_grant',error_description:'PRIVATE_FIXTURE_DESCRIPTION'},{status:400});
   const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),body=enc({alg:'RS256',kid:'fixture'})+'.'+enc({iss:'https://auth.openai.com',aud:'issued-fixture',sub:'fixture-account',nonce:e.nonce,exp:Math.floor(Date.now()/1000)+3600});
   return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,scope:'openid chatgpt.tokens.use.direct',id_token:body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')});
  }
  if(url==='https://auth.openai.com/.well-known/jwks.json')return Response.json({keys:[jwk]});
  if(url==='https://api.openai.com/v1/models')return Response.json({models:[]});
  throw new Error('Unexpected external request refused by fixture');
 };`);
 const app=process.env.LMUGPT_TEST_APP||fileURLToPath(new URL('.',import.meta.url)),env={...process.env,LOCALAPPDATA:dir,BRIDGE_PORT:'57338',LMUGPT_TEST_CONFIG:config};delete env.PSModulePath;
 if(process.platform==='darwin')env.LMUGPT_TEST_HOME=dir;
 const state=process.platform==='darwin'?path.join(dir,'Library/Application Support/AntigravityGptBridge'):path.join(dir,'AntigravityGptBridge');
 const executable=process.platform==='darwin'?path.join(app,'runtime/node'):process.execPath;
 const child=spawn(executable,['--import',pathToFileURL(preload).href,path.join(app,'server.mjs')],{env,cwd:app,stdio:'ignore'});
 try{
  let ready=false;for(let i=0;i<50;i++){try{const h=await(await fetch(base+'/health')).json();if(h.pid===child.pid){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,'isolated bridge should start');
  const {key}=JSON.parse(fs.readFileSync(path.join(state,'host.json')));
  const start=async()=>new URL((await(await fetch(base+'/api/login',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{"locale":"en"}'})).json()).url);
  const send=async(url,code,fail,includeClient)=>{fs.writeFileSync(config,JSON.stringify({code,fail,nonce:url.searchParams.get('nonce'),challenge:url.searchParams.get('code_challenge'),redirect:url.searchParams.get('redirect_uri')}));const query=new URLSearchParams({state:url.searchParams.get('state'),code});if(includeClient)query.set('client_id','issued-fixture');return fetch(base+'/auth/callback?'+query,{redirect:'manual'});};
  t.diagnostic('Isolated bridge ready; native Keychain retains the runner login environment');
  const first=await start();assert.equal(first.searchParams.get('client_id'),'dynamic_agent_client');
  const r=await send(first,'first-code',true,true);assert.equal(r.status,303);assert.equal(r.headers.get('referrer-policy'),'no-referrer');const second=new URL(r.headers.get('location'));
  assert.equal(second.searchParams.get('client_id'),'issued-fixture');assert.notEqual(second.searchParams.get('state'),first.searchParams.get('state'));assert.notEqual(second.searchParams.get('code_challenge'),first.searchParams.get('code_challenge'));
  assert.equal((await(await fetch(base+'/health')).json()).signedIn,false);
  const ok=await send(second,'second-code',false,false);assert.equal(ok.status,303);assert.equal(ok.headers.get('location'),'/');assert.equal((await(await fetch(base+'/health')).json()).signedIn,true);
  if(process.platform==='win32')assert.ok(fs.existsSync(path.join(state,'oauth.dpapi')));
  const returning=await start(),again=await send(returning,'third-code',true,false),retry=new URL(again.headers.get('location')),failed=await send(retry,'fourth-code',true,false),info=await failed.json();
  assert.equal(failed.status,400);assert.equal(info.authReason,'TOKEN_RETRY_EXHAUSTED');assert.ok(!JSON.stringify(info).includes('PRIVATE_FIXTURE_DESCRIPTION'));assert.equal((await(await fetch(base+'/health')).json()).signedIn,true,'Existing verified credentials remain intact');
 }finally{child.kill();await new Promise(r=>{child.once('exit',r);setTimeout(r,2000);});if(process.platform==='darwin'&&fs.existsSync(path.join(state,'host.json'))){const {id}=JSON.parse(fs.readFileSync(path.join(state,'host.json')));try{execFileSync(path.join(app,'runtime/lmugpt-keychain'),['delete',id],{stdio:'ignore',timeout:10000});}catch(e){if(e.status!==3)throw e;}}if(!path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))throw new Error('Unsafe fixture cleanup');fs.rmSync(dir,{recursive:true});}
});
