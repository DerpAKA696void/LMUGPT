import test,{after} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {EventEmitter} from 'node:events';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-completion-'));process.env.LOCALAPPDATA=dir;if(process.platform==='darwin')process.env.HOME=dir;
const {statePath}=await import('./platform.mjs');
const {runChat,upstreamRejection}=await import('./server.mjs');
after(()=>{if(!path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))throw new Error('Unsafe fixture path');fs.rmSync(dir,{recursive:true});});
function response(){const res=new EventEmitter();Object.assign(res,{headersSent:false,writableEnded:false,statusCode:200,setHeader(){},writeHead(){this.headersSent=true;},flushHeaders(){},write(){return true;},end(data){this.data=data;this.writableEnded=true;}});return res;}
function inferEvents(events){return async(body,signal,trace)=>{trace.upstreamStatus=200;trace.upstreamHeadersMs=Date.now()-trace.start;return {response:{body:(async function*(){for(const event of events)yield Buffer.from('data: '+JSON.stringify(event)+'\n\n');})()},effort:'low',tier:'default'};};}
function lastRecord(){return JSON.parse(fs.readFileSync(path.join(statePath(),'request-history.json'))).at(-1);}
test('streamed tool completion records tool_calls and ordered latency',async()=>{
 await runChat({model:'gpt-test',stream:true},response(),{infer:inferEvents([{type:'response.output_item.added',item:{id:'i',call_id:'c',type:'function_call',name:'echo',arguments:'{}'}},{type:'response.completed'}])});
 const row=lastRecord();assert.equal(row.reason,'tool_calls');assert.ok(row.firstSseMs>=row.upstreamHeadersMs);
});
test('failed and incomplete terminal events retain measured usage without reporting success',async()=>{
 for(const type of ['response.failed','response.incomplete']){
  await assert.rejects(runChat({model:'gpt-test',stream:true},response(),{infer:inferEvents([{type:'response.output_text.delta',delta:'partial'},{type,response:{error:{code:'server_error'},incomplete_details:{reason:'max_output_tokens'},usage:{input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:80},output_tokens_details:{reasoning_tokens:12}}}}])}),error=>['UPSTREAM_FAILED','INCOMPLETE_RESPONSE'].includes(error.publicInfo.errorCode));
  const row=lastRecord();assert.equal(row.completed,false);assert.equal(row.outcome,type==='response.failed'?'failed':'incomplete');assert.equal(row.inputTokens,100);assert.equal(row.outputTokens,20);assert.equal(row.cachedInputTokens,80);assert.equal(row.reasoningTokens,12);assert.equal(row.upstreamStatus,200);assert.equal(row.httpStatus,200);assert.equal(row.outcomeStatus,502);
 }
});
test('failure without service usage leaves token counts unknown',async()=>{
 await assert.rejects(runChat({model:'gpt-test',stream:true},response(),{infer:inferEvents([{type:'response.failed',response:{error:{code:'server_error'}}}])}));
 const row=lastRecord();for(const key of ['inputTokens','outputTokens','cachedInputTokens','reasoningTokens'])assert.equal(row[key],null);assert.equal(row.completed,false);
});
test('nonstream completion returns measured usage including cache and reasoning details',async()=>{
 const res=response();await runChat({model:'gpt-test',stream:false},res,{infer:inferEvents([{type:'response.output_text.delta',delta:'OK'},{type:'response.completed',response:{usage:{input_tokens:100,output_tokens:20,total_tokens:120,input_tokens_details:{cached_tokens:80},output_tokens_details:{reasoning_tokens:12}}}}])});
 const result=JSON.parse(res.data);assert.equal(result.choices[0].message.content,'OK');assert.deepEqual(result.usage,{prompt_tokens:100,completion_tokens:20,total_tokens:120,prompt_tokens_details:{cached_tokens:80},completion_tokens_details:{reasoning_tokens:12}});
});
test('nonstream response without measured usage does not invent zero usage',async()=>{
 const res=response();await runChat({model:'gpt-test',stream:false},res,{infer:inferEvents([{type:'response.output_text.delta',delta:'OK'},{type:'response.completed'}])});
 assert.equal(Object.hasOwn(JSON.parse(res.data),'usage'),false);assert.equal(lastRecord().inputTokens,null);
});
test('authorization and quota rejection preserve upstream status and safe diagnostics without retry',async()=>{
 for(const status of [401,403,429])for(const stream of [false,true]){
  let attempts=0;await assert.rejects(runChat({model:'gpt-test',stream},response(),{infer:async(body,signal,trace)=>{attempts++;trace.upstreamStatus=status;throw await upstreamRejection(Response.json({error:{code:'subscription_sharing_user_not_eligible',message:'PRIVATE_CONTEXT'}},{status,headers:{'x-request-id':'req_fixture123'}}));}}),error=>error.httpStatus===status&&error.publicInfo.upstreamStatus===status&&error.publicInfo.upstreamRequestId==='req_fixture123');
  const row=lastRecord();assert.equal(row.upstreamStatus,status);assert.equal(row.outcomeStatus,status);assert.equal(row.httpStatus,stream?200:status);assert.equal(row.upstreamCode,'subscription_sharing_user_not_eligible');assert.equal(row.upstreamRequestId,'req_fixture123');assert.equal(row.completed,false);assert.equal(attempts,1);assert.ok(!JSON.stringify(row).includes('PRIVATE_CONTEXT'));
 }
});
test('catalog rejection before inference headers preserves actionable status',async()=>{
 await assert.rejects(runChat({model:'gpt-test',stream:false},response(),{infer:async()=>{throw await upstreamRejection(Response.json({error:{code:'subscription_sharing_usage_limit_exceeded'}},{status:429}),{catalog:true});}}),error=>error.httpStatus===429);
 const row=lastRecord();assert.equal(row.upstreamStatus,429);assert.equal(row.outcomeStatus,429);assert.equal(row.httpStatus,429);assert.equal(row.completed,false);
});
