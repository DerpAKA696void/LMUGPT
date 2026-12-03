import test from 'node:test';import assert from 'node:assert/strict';import {redact,extractCode} from './collect-native.mjs';import {verifyModel} from './native-benchmark.mjs';
test('public exchanges remove credentials, account details, paths and explicit thinking tags',()=>{
 const result=redact('@reviewer see #2 user@example.com C:\\Users\\someone\\secret.json /Users/someone/project <think>private reasoning</think> Bearer abc123 access_token=secret sk-proj-abc123456789012 https://example.com/cb?code=private');
 for(const secret of ['user@example.com','someone','private reasoning','abc123','secret.json','code=private','access_token=secret'])assert.ok(!result.includes(secret),secret);
 assert.ok(result.includes('@reviewer'));assert.ok(result.includes('#2'));
});
test('extracts only a bounded code result, handles JSON fences and rejects prose',()=>{
 const code='function summarizeCart(){return {}}';assert.equal(extractCode(JSON.stringify({code})),code);assert.equal(extractCode('```json\n'+JSON.stringify({code})+'\n```'),code);assert.equal(extractCode('I could implement it later.'),null);assert.equal(extractCode(JSON.stringify({code:'x'.repeat(20001)})),null);
});
test('native custom-gpt names identify actual GPT models',()=>{
 const snapshot={conversationId:'fixture',transcripts:{fixture:[{type:'PLANNER_RESPONSE',model:'custom-gpt-6-luna'}]}};assert.equal(verifyModel(snapshot,'models/chatgpt-plan-gpt-6-luna').verified,true);assert.equal(verifyModel(snapshot,'gpt-6.2-sol').reason,'MODEL_MISMATCH');snapshot.transcripts.fixture[0].model='custom-gpt-6-2-sol';assert.equal(verifyModel(snapshot,'gpt-6.2-sol').verified,true);
});
