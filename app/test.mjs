import test from 'node:test';import assert from 'node:assert/strict';
import {translate,mapper,sse} from './protocol.mjs';
import {validatePreference,applyPreference,preferenceStore} from './settings.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const model={slug:'test',supported_reasoning_levels:[{effort:'low'},{effort:'high'}],service_tiers:[{id:'priority'}]};
test('speed and reasoning settings reach Responses payload',()=>{const payload=translate(applyPreference({model:'test',messages:[]},{effort:'low',tier:'priority',enabled:true},model));assert.equal(payload.reasoning.effort,'low');assert.equal(payload.service_tier,'priority');});
test('standard/model default clears prior request overrides',()=>{const payload=translate(applyPreference({model:'test',messages:[],reasoning_effort:'high',service_tier:'priority'},{effort:'',tier:'default',enabled:true},model));assert.equal(payload.reasoning,undefined);assert.equal(payload.service_tier,undefined);});
test('unsupported model settings are rejected',()=>{assert.throws(()=>validatePreference(model,{effort:'ultra',tier:'priority',enabled:true}));assert.throws(()=>validatePreference({...model,service_tiers:[]},{effort:'low',tier:'priority',enabled:true}));});
test('model preferences survive reopening the store',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-settings-test-'));try{preferenceStore(dir).save(model,{effort:'high',tier:'priority',enabled:false});assert.deepEqual(preferenceStore(dir).data.models.test,{effort:'high',tier:'priority',enabled:false});}finally{fs.unlinkSync(path.join(dir,'preferences.json'));fs.rmdirSync(dir);}});
test('SSE accepts CRLF split at every byte',async()=>{const b=Buffer.from('data: {"x":1}\r\n\r\ndata: [DONE]\r\n\r\n');async function* stream(){for(const x of b)yield Buffer.from([x]);}const events=[];for await(const x of sse(stream()))events.push(x);assert.deepEqual(events,[{x:1}]);});
test('tool call round trip and subscription restrictions',()=>{const r=translate({model:'gpt-test',messages:[{role:'system',content:'sys'},{role:'assistant',tool_calls:[{id:'c1',function:{name:'read_file',arguments:'{}'}}]},{role:'tool',tool_call_id:'c1',content:'done'}],tools:[{type:'function',function:{name:'read_file',parameters:{type:'object'}}}],temperature:1,max_tokens:50});assert.equal(r.input[0].role,'developer');assert.equal(r.input[2].call_id,'c1');assert.equal(r.store,false);assert.equal(r.stream,true);assert.equal(r.tools[0].type,'namespace');assert.equal(r.temperature,undefined);assert.equal(r.max_output_tokens,undefined);});
test('interleaved tool deltas maintain identities',()=>{const m=mapper('x');for(const [id,call]of [['i1','c1'],['i2','c2']])m.event({type:'response.output_item.added',item:{id,call_id:call,type:'function_call',name:'antigravity.read'}});assert.equal(m.event({type:'response.function_call_arguments.delta',item_id:'i2',delta:'{}'}).choices[0].delta.tool_calls[0].index,1);assert.equal(m.completed,false);assert.equal(m.event({type:'response.completed'}).choices[0].finish_reason,'tool_calls');assert.equal(m.completed,true);});
test('failures are not successful completions',()=>{assert.throws(()=>mapper('x').event({type:'response.failed'}));assert.throws(()=>translate({model:'x',messages:[{role:'user',content:[{type:'audio'}]}]}));});
test('SSE handles UTF-8 across chunks',async()=>{const b=Buffer.from('data: {"text":"測試"}\n\ndata: [DONE]\n\n');async function* stream(){for(const x of b)yield Buffer.from([x]);}const events=[];for await(const x of sse(stream()))events.push(x);assert.deepEqual(events,[{text:'測試'}]);});

test('only identical large file reads are referenced within a request',()=>{
  const full='x'.repeat(2500),messages=[];
  function read(id,content=full,args='{}',name='read_file'){
    messages.push({role:'assistant',tool_calls:[{id,function:{name,arguments:args}}]},{role:'tool',tool_call_id:id,content});
  }
  read('one');read('two');read('other',full,'{"Path":"b"}');read('cmd',full,'{}','shell');
  read('changed',full+'x');read('back');read('tiny','ok');read('again','ok');
  const body={model:'test',messages},trace={};
  const outputs=translate(body,trace).input.filter(i=>i.type==='function_call_output');
  assert.equal(outputs[0].output,full);
  assert.match(outputs[1].output,/call one/);
  assert.equal(outputs[1].call_id,'two');
  assert.deepEqual(outputs.slice(2).map(i=>i.output),[full,full,full+'x',full,'ok','ok']);
  assert.equal(trace.deduplicatedReads,1);
  assert.equal(trace.savedReadBytes,2500-outputs[1].output.length);
  assert.equal(translate(body).input[1].output,full);
  assert.equal(messages[3].content,full);
});
