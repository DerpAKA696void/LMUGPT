import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Import with isolated empty state: never read the user's OAuth file or start a server.
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-metrics-'));
const previous=process.env.LOCALAPPDATA;process.env.LOCALAPPDATA=temporary;
const {requestErrorInfo,responseMetrics,upstreamRejection}=await import('./server.mjs');
if(previous===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=previous;
after(()=>{fs.unlinkSync(path.join(temporary,'AntigravityGptBridge','usage-ledger.json'));fs.unlinkSync(path.join(temporary,'AntigravityGptBridge','host.json'));fs.rmdirSync(path.join(temporary,'AntigravityGptBridge'));fs.rmdirSync(temporary);});
test('service-reported effort and tier are distinct from requested settings',()=>{
  const metrics=responseMetrics({service_tier:'default',reasoning:{effort:'medium'},usage:{input_tokens:18,output_tokens:9,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:3}}});
  assert.deepEqual(metrics,{actualTier:'default',actualEffort:'medium',inputTokens:18,outputTokens:9,reasoningTokens:3,cachedInputTokens:0});
});
test('missing reported metrics remain unknown rather than invented defaults',()=>{
  assert.deepEqual(responseMetrics({}),{actualTier:null,actualEffort:null,inputTokens:null,outputTokens:null,reasoningTokens:null,cachedInputTokens:null});
  assert.equal(responseMetrics({usage:{output_tokens:-1},reasoning:{effort:'secret token'}}).actualEffort,null);
});
test('failure display never exposes arbitrary upstream content or local paths',()=>{
  const secret='Bearer private-token C:\\Users\\private\\oauth.dpapi';
  const info=requestErrorInfo(new Error(secret));
  assert.equal(info.errorCode,'REQUEST_FAILED');assert.ok(!info.error.includes('private'));
  assert.equal(requestErrorInfo(new SyntaxError(secret)).errorCode,'INVALID_FORMAT');
});
test('cancellation, timeout, missing sign-in and upstream rejection stay actionable',()=>{
  assert.equal(requestErrorInfo(new Error(),{timedOut:true,cancelled:true}).errorCode,'TIMEOUT');
  assert.equal(requestErrorInfo(new Error(),{cancelled:true}).errorCode,'CANCELLED');
  assert.equal(requestErrorInfo(new Error('Please Continue with ChatGPT first')).errorCode,'SIGN_IN_REQUIRED');
  assert.equal(requestErrorInfo(new Error('OpenAI 請求失敗（429）；請檢查額度、模型與速度權限')).errorCode,'UPSTREAM_REJECTED');
});
test('upstream rejection keeps only allowlisted code and request ID, never provider messages',async()=>{
 const response=Response.json({error:{code:'subscription_sharing_usage_limit_exceeded',message:'Bearer SECRET private prompt'},detail:'private tool content'},{status:429,headers:{'x-request-id':'req_safe123'}});
 const error=await upstreamRejection(response);const info=requestErrorInfo(error,{locale:'en'});
 assert.equal(info.upstreamStatus,429);assert.equal(error.httpStatus,429);assert.equal(info.upstreamCode,'subscription_sharing_usage_limit_exceeded');assert.equal(info.upstreamRequestId,'req_safe123');assert.equal(info.errorCode,'UPSTREAM_REJECTED');assert.ok(!JSON.stringify(info).includes('private'));assert.ok(!JSON.stringify(error).includes('SECRET'));
 const unsafe=await upstreamRejection(Response.json({error:{code:'SECRET',message:'SECRET'}},{status:403,headers:{'x-request-id':'https://private.example/token'}}));
 assert.equal(Object.hasOwn(requestErrorInfo(unsafe),'upstreamCode'),false);assert.equal(Object.hasOwn(requestErrorInfo(unsafe),'upstreamRequestId'),false);
});
test('oversized and stalled error bodies are bounded and cancelled',async()=>{
 let cancelled=0;const over=new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(32));},cancel(){cancelled++;}}),{status:503});
 const huge=await upstreamRejection(over,{maxBytes:16,timeoutMs:50});assert.equal(huge.upstreamStatus,503);assert.equal(cancelled,1);assert.equal(huge.upstreamCode,undefined);
 const stalled=new Response(new ReadableStream({cancel(){cancelled++;}}),{status:503});
 const before=Date.now();await upstreamRejection(stalled,{timeoutMs:20});assert.equal(cancelled,2);assert.ok(Date.now()-before<1000);
});
test('a stalled cancellation cannot hold the upstream error deadline open',async()=>{
 let cancelled=0;const response=new Response(new ReadableStream({cancel(){cancelled++;return new Promise(()=>{});}}),{status:503});
 let timer;try{const result=await Promise.race([upstreamRejection(response,{timeoutMs:20}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Cancellation blocked error response')),300);})]);assert.equal(result.upstreamStatus,503);assert.equal(cancelled,1);}finally{clearTimeout(timer);}
});

test('stale preference errors keep actionable localized validation guidance',()=>{const result=requestErrorInfo(new Error('這個模型不支援所選的思考強度；請重新選擇或使用模型預設並儲存設定'),{locale:'en'});assert.equal(result.errorCode,'INVALID_REQUEST');assert.match(result.error,/then save/);});
