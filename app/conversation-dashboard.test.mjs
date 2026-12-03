import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {usagePreview} from './ui/usage.js';
import {resolveLocale,translate,helpContent,createStaticTranslator} from './ui/i18n.js';
import {capabilities} from './settings.mjs';
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',child='33333333-3333-3333-3333-333333333333';
const one={slug:'gpt-test-one',display_name:'Model One',supported_reasoning_levels:['low','high'],default_reasoning_level:'low'};
const two={...one,slug:'gpt-test-two',display_name:'Model Two'};
const group=(conversationId,model,inputTokens,title='')=>({conversationId,model,title,projectId:null,projectName:'Sample Project',scopeStatus:conversationId?'resolved':'unclassified',requests:1,measured:1,unknown:0,inputTokens,outputTokens:2,cachedInputTokens:10,reasoningTokens:1});
async function fixture({embedded=true,locale='en',current=a}={}){
 const require=createRequire(new URL('./vendor/antigravity-add-model/package.json',import.meta.url)),{JSDOM}=require('jsdom');
 const dom=new JSDOM(fs.readFileSync(new URL('./ui/index.html',import.meta.url),'utf8'),{runScripts:'outside-only',url:'http://127.0.0.1:57334/'}),w=dom.window,d=w.document;
 Object.defineProperty(w.navigator,'languages',{value:[locale],configurable:true});Object.assign(w,{usagePreview,resolveLocale,translate,helpContent,createStaticTranslator});if(embedded)w.sidecar={conversationId:current};
 const polls=[];w.setInterval=fn=>{polls.push(fn);return polls.length;};
 let usage={status:'available',groups:[group(a,one.slug,100,'Alpha conversation'),group(a,two.slug,30,'Alpha conversation'),group(b,one.slug,400,'Beta conversation'),group(null,one.slug,9000)]};
 let scopeOverride;
 const history=[{model:one.slug,conversationId:a,rootConversationId:a,inputTokens:100,outputTokens:2,completed:true,at:'2026-12-03T00:00:00Z'},
 {model:two.slug,conversationId:child,rootConversationId:a,inputTokens:30,outputTokens:2,completed:true,at:'2026-12-03T00:01:00Z'},
 {model:one.slug,conversationId:b,rootConversationId:b,inputTokens:400,outputTokens:2,completed:true,at:'2026-12-03T00:02:00Z'}];
 w.fetch=async(url,opts)=>{const request=JSON.parse(opts.body);const id=request.conversationId;return {ok:true,json:async()=>({locale:request.locale,signedIn:true,models:[capabilities(one,request.locale),capabilities(two,request.locale)],preferences:{models:{},selectedModel:one.slug,language:'auto'},activeScope:scopeOverride||{conversationId:id,rootConversationId:id===child?a:id,title:id===a?'Alpha conversation':id===b?'Beta conversation':'',projectName:'Sample Project'},usage,history,activeRequests:0})};};
 const flush=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
 w.eval(fs.readFileSync(new URL('./ui/app.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,''));await flush();
 return {w,d,close:()=>w.close(),tick:async()=>{for(const fn of polls)await fn();await flush();},setUsage:value=>usage=value,setScope:value=>scopeOverride=value,groups:()=>usage.groups,total:key=>d.querySelector('#usagePreview [data-metric="'+key+'"] strong')?.textContent};
}

test('each current conversation has all-model totals, readable identity and isolated recent requests',async()=>{
 const f=await fixture();try{
  assert.equal(f.total('inputTokens'),'130');assert.equal(f.total('requests'),'2');assert.equal(f.d.getElementById('usage-title').textContent,'Alpha conversation');assert.equal(f.d.querySelectorAll('#usage-model-breakdown tbody tr').length,2);assert.equal(f.d.querySelectorAll('#usage-recent li').length,2);
  assert.doesNotMatch(f.d.getElementById('usagePreview').textContent,/11111111|22222222|33333333/);
  f.d.querySelectorAll('#modelList button')[1].click();assert.equal(f.total('inputTokens'),'130');
  f.w.sidecar.conversationId=b;await f.tick();assert.equal(f.total('inputTokens'),'400');assert.equal(f.d.getElementById('usage-title').textContent,'Beta conversation');assert.equal(f.d.querySelectorAll('#usage-recent li').length,1);
  f.w.sidecar.conversationId=child;await f.tick();assert.equal(f.total('inputTokens'),'130');
 }finally{f.close();}
});

test('polling refreshes totals without changing conversation or settings',async()=>{
 const f=await fixture();try{f.groups()[0].inputTokens=160;await f.tick();assert.equal(f.total('inputTokens'),'190');assert.equal(f.d.getElementById('usage-title').textContent,'Alpha conversation');}finally{f.close();}
});

test('legacy records remain explicit and snapshots use names rather than IDs',async()=>{
 const f=await fixture();try{assert.match(f.d.getElementById('usagePreview').textContent,/older requests are preserved/);f.d.getElementById('usage-view-old-records').click();assert.equal(f.total('inputTokens'),'9,000');assert.equal(f.d.getElementById('usage-title').textContent,'Legacy unclassified');
  f.d.getElementById('usage-view-all').click();assert.equal(f.total('inputTokens'),'9,530');assert.equal(f.d.querySelectorAll('#usage-conversations button').length,2);
  f.d.querySelectorAll('#usage-conversations button')[1].click();assert.equal(f.total('inputTokens'),'400');assert.equal(f.d.getElementById('usage-title').textContent,'Beta conversation');
  f.d.getElementById('usage-view-current').click();assert.equal(f.total('inputTokens'),'130');
 }finally{f.close();}
});

test('unavailable context and stale metadata never display another conversation totals',async()=>{
 const f=await fixture();try{f.w.sidecar.conversationId=null;await f.tick();assert.equal(f.total('inputTokens'),'0');assert.match(f.d.getElementById('usagePreview').textContent,/Open or start a conversation/);
  f.w.sidecar.conversationId=b;f.setScope({conversationId:a,rootConversationId:a,title:'WRONG OLD TITLE'});await f.tick();assert.equal(f.total('inputTokens'),'400');assert.equal(f.d.getElementById('usage-title').textContent,'Beta conversation');assert.doesNotMatch(f.d.getElementById('usagePreview').textContent,/WRONG OLD TITLE/);
 }finally{f.close();}
});

test('missing titles receive friendly fallbacks and no visible UUID',async()=>{
 const f=await fixture();try{f.groups()[0].title=a;f.groups()[1].title=a;f.setScope({conversationId:a,rootConversationId:a,title:a});await f.tick();assert.equal(f.d.getElementById('usage-title').textContent,'Current conversation');f.d.getElementById('usage-view-all').click();assert.match(f.d.getElementById('usage-conversations').textContent,/Unnamed conversation 1/);assert.doesNotMatch(f.d.getElementById('usagePreview').textContent,new RegExp(a));}finally{f.close();}
});

test('pending and broken ledgers remain explicit without fabricated totals',async()=>{
 const f=await fixture();try{f.setUsage({status:'available',pendingRequests:1,groups:[{...group(child,one.slug,55,'Worker'),scopeStatus:'pending'}]});await f.tick();assert.equal(f.total('inputTokens'),'0');assert.match(f.d.getElementById('usagePreview').textContent,/other requests are pending attribution/);
  f.d.getElementById('usage-view-all').click();assert.equal(f.total('inputTokens'),'55');assert.match(f.d.getElementById('usagePreview').textContent,/1 requests pending attribution/);assert.match(f.d.querySelector('.usage-forecast').textContent,/Not enough samples/);
  f.setUsage({status:'unavailable',groups:[]});await f.tick();assert.equal(f.d.querySelector('#usagePreview .stats'),null);assert.match(f.d.getElementById('usagePreview').textContent,/Usage temporarily unavailable/);assert.equal(f.d.getElementById('effort').disabled,false);
 }finally{f.close();}
});

for(const locale of ['en','zh-TW','zh-CN'])test('dashboard supports '+locale+' and browser overview without host context',async()=>{
 const f=await fixture({locale,embedded:false});try{assert.equal(f.d.getElementById('usage-view-all').getAttribute('aria-pressed'),'true');assert.equal(f.total('inputTokens'),new Intl.NumberFormat(locale).format(9530));assert.ok(f.d.getElementById('usage-title').textContent);assert.doesNotMatch(f.d.getElementById('usagePreview').textContent,new RegExp(a));}finally{f.close();}
});
