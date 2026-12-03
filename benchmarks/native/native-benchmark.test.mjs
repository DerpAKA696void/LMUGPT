import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {runOne,telemetry,verifyModel,conversationIdFrom} from './native-benchmark.mjs';
const id='12345678-1234-1234-1234-123456789abc',model='models/chatgpt-plan-gpt-6-luna';
const snapshot=(name='gpt-6-luna')=>({conversationId:id,members:{members:{}},board:[{seq:1,agent:'tester',text:'@reviewer PRIVATE_BOARD_CONTENT',time:'2026-12-03'}],transcripts:{[id]:[{step_index:1,type:'PLANNER_RESPONSE',status:'DONE',model:name,input_tokens:100,cache_read_tokens:0,output_tokens:30,content:'PRIVATE_CONTENT BENCHMARK_COMPLETE'}]}});
test('extracts documented and wrapped conversation IDs, rejects arbitrary string fields',()=>{
 for(const reply of [{conversationId:id},{response:{conversationId:id}},{result:{conversation_id:id}},{response:{conversation:{id}}}])assert.equal(conversationIdFrom(reply),id);
 assert.equal(conversationIdFrom({untrusted:id}),null);
});
test('model verification fails closed on fallback, mismatch and absent model',()=>{
 assert.equal(verifyModel(snapshot(),model).verified,true);
 assert.equal(verifyModel(snapshot('gemini-4-hydrogen-tiered-high'),model).reason,'MODEL_MISMATCH');
 assert.equal(verifyModel(snapshot('gpt-6.2-sol'),model).reason,'MODEL_MISMATCH');
 assert.equal(verifyModel(snapshot(null),model).reason,'MODEL_UNVERIFIED');
});
test('public telemetry retains actual model and token counters without message contents',()=>{
 const value=telemetry(snapshot()),step=value.transcripts[id][0];
 assert.equal(step.model,'gpt-6-luna');assert.equal(step.inputTokens,100);assert.equal(step.cacheReadTokens,0);assert.equal(step.outputTokens,30);
 assert.ok(!JSON.stringify(value).includes('PRIVATE_'));
 const missing=snapshot();delete missing.transcripts[id][0].output_tokens;assert.equal(telemetry(missing).transcripts[id][0].outputTokens,null);
});
async function fakeRun(overrides={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-native-fixture-'));let time=0;
 try{const result=await runOne({model,prompt:'fixture only',outputDir:dir,invoke:async()=>({response:{conversationId:id}}),takeCapture:()=>snapshot(),now:()=>time,delay:async ms=>{time+=ms;},...overrides});return {result,identity:JSON.parse(fs.readFileSync(path.join(result.localDir,'run.json'))),receipt:fs.existsSync(path.join(result.localDir,'creation.private.json'))};}
 finally{if(!path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))throw Error('Unsafe fixture cleanup');fs.rmSync(dir,{recursive:true});}
}
test('fallback completion is excluded, matching model succeeds',async()=>{
 const bad=await fakeRun({takeCapture:()=>snapshot('gemini-4-hydrogen-tiered-high')});assert.equal(bad.result.completed,false);assert.equal(bad.result.excluded,true);assert.equal(bad.result.reason,'MODEL_MISMATCH');assert.equal(bad.identity.conversationId,id);
 const ok=await fakeRun();assert.equal(ok.result.completed,true);assert.equal(ok.result.excluded,false);
});
test('unknown creation response and CLI failure retain run identity',async()=>{
 const unknown=await fakeRun({invoke:async()=>({unexpected:{nested:id}})});assert.equal(unknown.result.reason,'UNRECOGNIZED_CREATION_RESPONSE');assert.equal(unknown.identity.requestedModel,model);assert.equal(unknown.receipt,true);
 const failed=await fakeRun({invoke:async()=>{throw Error('secret error');}});assert.equal(failed.result.reason,'AGENTAPI_FAILED');assert.equal(failed.identity.requestedModel,model);assert.ok(!JSON.stringify(failed).includes('secret error'));
});
