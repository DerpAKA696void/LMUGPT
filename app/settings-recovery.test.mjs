import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {preferenceIssues,preferenceStore,applyPreference,capabilities} from './settings.mjs';
import {usagePreview} from './ui/usage.js';
import {resolveLocale,translate,helpContent,createStaticTranslator} from './ui/i18n.js';
const original={slug:'gpt-test',display_name:'GPT Test',supported_reasoning_levels:['low','high'],default_reasoning_level:'low',service_tiers:[{id:'priority'}]};
const refreshed={...original,supported_reasoning_levels:['low'],service_tiers:[]};

test('catalog withdrawal preserves stored preferences and allows explicit default recovery',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-preference-recovery-'));
 try{const prefs=preferenceStore(dir);prefs.save(original,{effort:'high',tier:'priority',enabled:true});const before=fs.readFileSync(path.join(dir,'preferences.json'),'utf8');
 assert.deepEqual(preferenceIssues(refreshed,prefs.data.models[original.slug]),['effort','tier']);assert.throws(()=>applyPreference({},prefs.data.models[original.slug],refreshed),/重新選擇/);assert.equal(fs.readFileSync(path.join(dir,'preferences.json'),'utf8'),before);
 prefs.save(refreshed,{effort:'',tier:'default',enabled:true});assert.deepEqual(preferenceStore(dir).data.models[original.slug],{effort:'',tier:'default',enabled:true});assert.equal(applyPreference({reasoning_effort:'high',service_tier:'priority'},prefs.data.models[original.slug],refreshed).reasoning_effort,undefined);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

async function panelFixture(){
 const require=createRequire(new URL('./vendor/antigravity-add-model/package.json',import.meta.url)),{JSDOM}=require('jsdom');
 const dom=new JSDOM(fs.readFileSync(new URL('./ui/index.html',import.meta.url),'utf8'),{runScripts:'outside-only',url:'http://127.0.0.1:57334/'}),w=dom.window,d=w.document;
 Object.defineProperty(w.navigator,'languages',{value:['en'],configurable:true});Object.assign(w,{usagePreview,resolveLocale,translate,helpContent,createStaticTranslator});
 let model=original,preference={effort:'high',tier:'priority',enabled:true},usage={status:'available',groups:[]};const calls=[],intervals=[];
 w.setInterval=fn=>{intervals.push(fn);return intervals.length;};
 w.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url,body});if(url.endsWith('/models'))model=refreshed;if(url.endsWith('/settings'))preference=body.preference;
 return {ok:true,json:async()=>({version:'test',locale:'en',signedIn:true,models:[capabilities(model,'en')],preferences:{models:{[original.slug]:preference},selectedModel:original.slug,language:'auto'},usage,history:[{model:original.slug,inputTokens:99999,outputTokens:99999}],activeRequests:0})};};
 const flush=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
 w.eval(fs.readFileSync(new URL('./ui/app.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,''));await flush();
 return {w,d,calls,flush,close:()=>w.close(),setUsage:value=>usage=value,tick:async()=>{for(const fn of intervals)await fn();await flush();},preference:()=>preference};
}

test('panel prompts before inference when refreshed catalog withdraws settings and saves only explicit repairs',async()=>{
 const f=await panelFixture();try{
 assert.equal(f.d.getElementById('preferenceRecovery').hidden,true);f.d.getElementById('refresh').click();await f.flush();
 const warning=f.d.getElementById('preferenceRecovery');assert.equal(warning.hidden,false);assert.match(warning.textContent,/Choose again/);assert.match(f.d.getElementById('effortName').textContent,/Choose again/);assert.equal(f.d.getElementById('effort').getAttribute('aria-invalid'),'true');assert.equal(f.d.getElementById('test').disabled,true);assert.deepEqual(f.preference(),{effort:'high',tier:'priority',enabled:true});assert.equal(f.calls.filter(c=>c.url.endsWith('/settings')).length,0);
 f.d.getElementById('recover-default').click();assert.equal(warning.hidden,true);assert.equal(f.d.getElementById('save').disabled,false);assert.deepEqual(f.preference(),{effort:'high',tier:'priority',enabled:true});assert.equal(f.calls.filter(c=>c.url.endsWith('/settings')).length,0);
 f.d.getElementById('save').click();await f.flush();assert.deepEqual(f.preference(),{effort:'',tier:'default',enabled:true});assert.equal(f.d.getElementById('test').disabled,false);assert.equal(f.calls.filter(c=>c.url.endsWith('/settings')).length,1);
 }finally{f.close();}
});

test('panel offers supported effort re-selection without changing unrelated values',async()=>{
 const f=await panelFixture();try{f.d.getElementById('refresh').click();await f.flush();const effort=f.d.getElementById('recover-effort');effort.value='low';effort.dispatchEvent(new f.w.Event('change'));assert.equal(f.d.getElementById('recover-effort'),null);assert.ok(f.d.getElementById('recover-tier'));assert.equal(f.d.getElementById('save').disabled,true);const tier=f.d.getElementById('recover-tier');tier.value='default';tier.dispatchEvent(new f.w.Event('change'));assert.equal(f.d.getElementById('save').disabled,false);f.d.getElementById('save').click();await f.flush();assert.deepEqual(f.preference(),{effort:'low',tier:'default',enabled:true});}finally{f.close();}
});

test('unavailable usage cannot fall back to history totals and does not disable model settings',async()=>{
 const f=await panelFixture();try{f.setUsage({status:'unavailable',errorCode:'USAGE_LEDGER_INVALID',groups:[]});await f.tick();const host=f.d.getElementById('usagePreview');assert.match(host.textContent,/Usage temporarily unavailable/);assert.equal(host.querySelector('.stats'),null);assert.doesNotMatch(host.textContent,/99,999/);assert.equal(f.d.getElementById('effort').disabled,false);assert.equal(f.d.getElementById('refresh').disabled,false);assert.equal(f.d.getElementById('test').disabled,false);}finally{f.close();}
});

test('pending attribution is explicitly provisional and does not produce a forecast',async()=>{
 const f=await panelFixture();try{f.setUsage({status:'available',pendingRequests:1,groups:[{model:original.slug,conversationId:null,projectId:null,scopeStatus:'pending',requests:1,measured:1,unknown:0,inputTokens:45,outputTokens:3}]});await f.tick();const host=f.d.getElementById('usagePreview');assert.match(host.textContent,/1 requests pending attribution/);assert.equal(host.querySelector('.stats strong').textContent,'45');assert.match(host.querySelector('.usage-forecast').textContent,/Not enough samples/);}finally{f.close();}
});

test('root view warns about unresolved children without attributing their tokens early',async()=>{
 const f=await panelFixture();try{f.w.sidecar={conversationId:'11111111-1111-1111-1111-111111111111'};f.setUsage({status:'available',pendingRequests:1,groups:[{model:original.slug,conversationId:'22222222-2222-2222-2222-222222222222',projectId:null,scopeStatus:'pending',requests:1,measured:1,unknown:0,inputTokens:45,outputTokens:3}]});await f.tick();const host=f.d.getElementById('usagePreview');assert.match(host.textContent,/1 other requests.*pending attribution/);assert.equal(host.querySelector('.stats strong').textContent,'0');}finally{f.close();}
});
