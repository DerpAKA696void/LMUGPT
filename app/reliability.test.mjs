import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {mapper} from './protocol.mjs';import {routing,historyStore} from './diagnostics.mjs';import {toolChain} from './advanced-test.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-reliability-'));process.env.LOCALAPPDATA=dir;
const {runChat}=await import('./server.mjs');after(()=>fs.rmSync(dir,{recursive:true,force:true}));
test('sync preserves routing including zero values and fallback lists without copying credentials',()=>{assert.deepEqual(routing({idleTimeout:60000,timeout:90000,maxRetries:0,fallbackModels:['other'],apiKey:'secret'}),{timeout:90000,idleTimeout:60000,maxRetries:0,fallbackModels:['other']});});
test('bounded history survives reopen and excludes prompt, tools, replies and credentials',()=>{const file=path.join(dir,'history.json'),h=historyStore(file,3);for(let i=0;i<5;i++)h.add({id:String(i),completed:i%2===0,prompt:'SECRET',tools:['SECRET'],testReply:'SECRET',apiKey:'SECRET'});assert.deepEqual(historyStore(file,3).list().map(r=>r.id),['2','3','4']);assert.ok(!fs.readFileSync(file,'utf8').includes('SECRET'));});
test('empty, failed, truncated and tool-only responses remain distinct',()=>{assert.throws(()=>mapper('m').event({type:'response.completed'}),{code:'EMPTY_RESPONSE'});assert.throws(()=>mapper('m').event({type:'response.failed',response:{error:{code:'server_error',message:'SECRET'}}}),{code:'UPSTREAM_FAILED',reason:'server_error'});assert.throws(()=>mapper('m').event({type:'response.incomplete',response:{incomplete_details:{reason:'max_output_tokens'}}}),{code:'INCOMPLETE_RESPONSE',reason:'max_output_tokens'});const m=mapper('m');m.event({type:'response.output_item.added',item:{type:'function_call',id:'i',call_id:'c',name:'echo'}});assert.equal(m.event({type:'response.completed'}).choices[0].finish_reason,'tool_calls');});
async function mockBridge({wait,total=60000,beat=10000}){
 const server=http.createServer((req,res)=>{runChat({model:'gpt-test',stream:true},res,{totalMs:total,heartbeatMs:beat,infer:async(body,signal,trace)=>{trace.upstreamStatus=200;trace.upstreamHeadersMs=Date.now()-trace.start;return {effort:'medium',tier:'default',response:{body:(async function*(){await delay(wait,null,{signal});yield Buffer.from('data: '+JSON.stringify({type:'response.output_text.delta',delta:'OK'})+'\n\n');yield Buffer.from('data: '+JSON.stringify({type:'response.completed'})+'\n\n');})()}};}}).catch(e=>{if(!res.destroyed)res.end('data: '+JSON.stringify({error:e.publicInfo})+'\n\n');});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return server;
}
test('35 seconds without content survives a 30-second socket idle timeout via SSE heartbeat',async()=>{const server=await mockBridge({wait:35000});try{let body='';await new Promise((resolve,reject)=>{const req=http.get(`http://127.0.0.1:${server.address().port}`,res=>{assert.match(res.headers['content-type'],/text\/event-stream/);res.on('data',b=>body+=b);res.on('end',resolve);res.on('error',reject);});req.setTimeout(30000,()=>req.destroy(new Error('idle timeout')));req.on('error',reject);});assert.match(body,/: keep-alive/);assert.match(body,/OK/);assert.match(body,/\[DONE\]/);}finally{await new Promise(resolve=>server.close(resolve));}});
test('heartbeats do not reset total timeout',async()=>{const server=await mockBridge({wait:500,total:120,beat:20});try{const response=await fetch(`http://127.0.0.1:${server.address().port}`);const body=await response.text();assert.match(body,/TIMEOUT/);assert.doesNotMatch(body,/\[DONE\]/);}finally{await new Promise(resolve=>server.close(resolve));}});
test('single and double concurrent tool chains pass through streamed tool results',async()=>{let count=0;const call=async(body)=>{count++;const final=body.messages.some(m=>m.role==='tool');if(final)assert.equal(body.messages.at(-1).content,'LMUGPT_TOOL_OK');const delta=final?{content:'LMUGPT_TOOL_OK'}:{tool_calls:[{index:0,id:'call1',type:'function',function:{name:'lmugpt_echo',arguments:'{}'}}]};return new Response('data: '+JSON.stringify({choices:[{delta,finish_reason:null}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:final?'stop':'tool_calls'}]})+'\n\ndata: [DONE]\n\n',{headers:{'x-request-id':'test'}});};const single=await toolChain(call,'m');assert.equal(single.passed,true);const both=await Promise.all([toolChain(call,'m'),toolChain(call,'m')]);assert.ok(both.every(r=>r.passed));assert.notEqual(both[0].parentId,both[1].parentId);assert.equal(count,6);});

test('only repeated empty requests in the same conversation are paused; expiry and success reset',async()=>{
 const {emptyGuard}=await import('./diagnostics.mjs');
 let time=0;const g=emptyGuard(()=>time);
 const key=(id='a',msg='x',effort='medium')=>g.key({conversationId:id},{messages:[msg]},effort);
 const k=key();
 g.finish(k,true);assert.equal(g.blocked(k),false);
 g.finish(k,true);assert.equal(g.blocked(k),true);
 for(const other of [key('b'),key('a','y'),key('a','x','low'),null])assert.equal(g.blocked(other),false);
 time=60000;assert.equal(g.blocked(k),false);
 g.finish(k,true);g.finish(k,false);g.finish(k,true);assert.equal(g.blocked(k),false);
});
test('third empty stream stops before headers or upstream dispatch',async()=>{
 let calls=0;
 const infer=async()=>{calls++;return {response:{body:[Buffer.from('data: {"type":"response.completed"}\n\n')]}}};
 const body={model:'gpt-test',messages:[{role:'user',content:'sample'}],stream:true};
 const scope={conversationId:'abae5085-38ac-440f-b5db-810307174f17'};
 for(const code of ['EMPTY_RESPONSE','EMPTY_RESPONSE','EMPTY_RETRY_PAUSED']){
   const res=Object.assign(new (await import('node:events')).EventEmitter(),{headersSent:false,setHeader(){},writeHead(){this.headersSent=true},flushHeaders(){},end(){this.writableEnded=true}});
   await assert.rejects(runChat(body,res,{infer,scope}),e=>e.publicInfo.errorCode===code);
   assert.equal(res.headersSent,code==='EMPTY_RESPONSE');res.end();
 }
 assert.equal(calls,2);
});
test('Swarm guide loop hints are scoped and do not rewrite original messages',async()=>{
 const {translate}=await import('./protocol.mjs');
 const batch=(name,args)=>[{role:'assistant',tool_calls:[{id:'id',function:{name,arguments:JSON.stringify(args)}}]},{role:'tool',tool_call_id:'id',content:'text'}];
 const add=batch('swarm',{action:'add'}), read=batch('read_file',{Path:'C:/test/builtin/skills/native_swarm/SKILL.md'});
 const messages=[...add,...read,...read,...read];
 const count=m=>translate({model:'gpt-test',messages:m}).input.length-m.length;
 assert.equal(count(messages),1);assert.equal(count(messages.slice(2)),0);
 assert.equal(count(messages.slice(0,-2)),0);
 assert.equal(count([...messages,{role:'user',content:'new'}]),0);
 assert.equal(count([...messages,...batch('read_file',{Path:'other/SKILL.md'})]),0);
 assert.equal(count([...messages,...batch('read_board',{})]),0);
});
