import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
const serverUrl=new URL('./server.mjs',import.meta.url).href;
for(const corrupt of ['{"version":1,','{"version":1,"groups":[{}],"seen":[]}'])test('corrupt usage file cannot block HTTP settings, catalog or completion: '+corrupt,async()=>{
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-startup-'));
 try{
  const state=path.join(temporary,'AntigravityGptBridge');fs.mkdirSync(state);
  const file=path.join(state,'usage-ledger.json');fs.writeFileSync(file,corrupt);
  fs.writeFileSync(path.join(state,'preferences.json'),JSON.stringify({models:{'gpt-test':{effort:'high',tier:'default',enabled:true}},selectedModel:'gpt-test',language:'auto'}));
  fs.writeFileSync(path.join(state,'host.json'),JSON.stringify({id:'fixture',key:'fixture-key'}));
  fs.writeFileSync(path.join(state,'catalog.json'),JSON.stringify([{slug:'gpt-test',display_name:'Fixture',supported_reasoning_levels:['low'],default_reasoning_level:'low'}]));
  const script=`import assert from 'node:assert/strict';import {EventEmitter,once} from 'node:events';import net from 'node:net';
const reservation=net.createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));process.env.BRIDGE_PORT=String(port);
const {server,runChat}=await import(${JSON.stringify(serverUrl)});server.listen(port,'127.0.0.1');await once(server,'listening');
try{const base='http://127.0.0.1:'+server.address().port;const call=async(route,body)=>{const r=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer fixture-key','Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);return r.json();};
assert.equal((await fetch(base+'/')).status,200);assert.equal((await fetch(base+'/health')).status,200);
let state=await call('/api/state',{});assert.equal(state.usage.status,'unavailable');assert.equal(state.usage.errorCode,'USAGE_LEDGER_INVALID');assert.equal(state.models.length,1);assert.equal(state.preferences.models['gpt-test'].effort,'high');
state=await call('/api/settings',{model:'gpt-test',preference:{effort:'',tier:'default',enabled:true}});assert.equal(state.preferences.models['gpt-test'].effort,'');assert.equal(state.usage.status,'unavailable');
const res=new EventEmitter();Object.assign(res,{headersSent:false,writableEnded:false,setHeader(){},writeHead(){this.headersSent=true},flushHeaders(){},write(){return true},end(value){this.data=value;this.writableEnded=true}});
await runChat({model:'gpt-test',stream:false},res,{infer:async()=>({response:{body:(async function*(){yield Buffer.from('data: '+JSON.stringify({type:'response.output_text.delta',delta:'OK'})+'\\n\\n');yield Buffer.from('data: '+JSON.stringify({type:'response.completed',response:{usage:{input_tokens:10,output_tokens:2}}})+'\\n\\n');})()},effort:'low',tier:'default'})});
assert.equal(JSON.parse(res.data).choices[0].message.content,'OK');state=await call('/api/state',{});assert.equal(state.history.length,1);assert.equal(state.usage.status,'unavailable');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}`;
  await execute(process.execPath,['--input-type=module','-e',script],{env:{...process.env,LOCALAPPDATA:temporary},timeout:15000,windowsHide:true});
  assert.equal(fs.readFileSync(file,'utf8'),corrupt);assert.equal(JSON.parse(fs.readFileSync(path.join(state,'request-history.json'))).length,1);
 }finally{const resolved=path.resolve(temporary);if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep))throw Error('Unsafe fixture');fs.rmSync(resolved,{recursive:true,force:true});}
});
