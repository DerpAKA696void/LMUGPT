import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Import with isolated empty state: never read the user's OAuth file or start a server.
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-metrics-'));
const previous=process.env.LOCALAPPDATA,previousHome=process.env.HOME;process.env.LOCALAPPDATA=temporary;if(process.platform==='darwin')process.env.HOME=temporary;
const {requestErrorInfo,responseMetrics}=await import('./server.mjs');
if(previous===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=previous;
if(previousHome===undefined)delete process.env.HOME;else process.env.HOME=previousHome;
after(()=>fs.rmSync(temporary,{recursive:true}));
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
