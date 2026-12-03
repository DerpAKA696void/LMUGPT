import test from 'node:test';import assert from 'node:assert/strict';import {usagePreview} from './ui/usage.js';
import {mapper} from './protocol.mjs';
test('usage does not double count cached input or reasoning output and retains unknowns',()=>{const r=usagePreview([{model:'x',inputTokens:100,outputTokens:20,cachedInputTokens:80,reasoningTokens:10},{model:'x',completed:false},{model:'y',inputTokens:999,outputTokens:99}],{model:'x'});assert.equal(r.inputTokens+r.outputTokens,120);assert.equal(r.unknown,1);assert.equal(r.money,null);assert.equal(r.remainingQuota,null);});
test('forecast requires matching model effort tier and three measured successes',()=>{const good={model:'x',effort:'high',requestedTier:'default',completed:true,inputTokens:100,outputTokens:20};const rows=[good,{...good,outputTokens:30},{...good,outputTokens:40},{...good,effort:'low',outputTokens:9999},{...good,completed:false,outputTokens:9999}];const r=usagePreview(rows,{model:'x',effort:'high',planned:5});assert.deepEqual(r.forecast,{low:600,high:700});assert.equal(r.sampleCount,3);assert.equal(usagePreview([good],{model:'x',effort:'high'}).forecast,null);assert.equal(usagePreview(rows,{model:'x',effort:'high',tier:'priority'}).forecast,null);});
test('completion preserves measured cached and reasoning subsets for native proxy diagnostics',()=>{
 const map=mapper('gpt-test');map.event({type:'response.output_text.delta',delta:'OK'});
 const result=map.event({type:'response.completed',response:{usage:{input_tokens:100,output_tokens:20,total_tokens:120,input_tokens_details:{cached_tokens:80},output_tokens_details:{reasoning_tokens:12},private:'not propagated'}}});
 assert.deepEqual(result.usage,{prompt_tokens:100,completion_tokens:20,total_tokens:120,prompt_tokens_details:{cached_tokens:80},completion_tokens_details:{reasoning_tokens:12}});
 assert.equal(result.usage.total_tokens,120,'Subset counters are not added twice');
});
test('completion usage keeps missing or invalid counts unknown and does not fabricate totals',()=>{
 const finish=usage=>{const map=mapper('gpt-test');map.event({type:'response.output_text.delta',delta:'OK'});return map.event({type:'response.completed',response:{usage}}).usage;};
 assert.equal(finish(undefined),undefined);
 assert.deepEqual(finish({input_tokens:10,output_tokens:0,input_tokens_details:{cached_tokens:0}}),{prompt_tokens:10,completion_tokens:0,total_tokens:null,prompt_tokens_details:{cached_tokens:0},completion_tokens_details:{reasoning_tokens:null}});
 assert.deepEqual(finish({input_tokens:'private',output_tokens:-1,total_tokens:1.5,input_tokens_details:{cached_tokens:Number.MAX_SAFE_INTEGER+1}}),{prompt_tokens:null,completion_tokens:null,total_tokens:null,prompt_tokens_details:{cached_tokens:null},completion_tokens_details:{reasoning_tokens:null}});
});
