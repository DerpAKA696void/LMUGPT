import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {capture,telemetry,verifyModel} from './native-benchmark.mjs';
const sourceDir=path.dirname(fileURLToPath(import.meta.url)),root=process.cwd();
const option=(name,fallback)=>{const i=process.argv.indexOf(name);return i>=0&&process.argv[i+1]?path.resolve(process.argv[i+1]):fallback;};
const manifestPath=option('--manifest',path.join(root,'work/native-benchmark-manifest.json')),output=option('--output',path.join(root,'outputs/native-benchmark')),privateDir=option('--private',path.join(root,'work/native-benchmark-private'));
if(output===privateDir||output.startsWith(privateDir+path.sep)||privateDir.startsWith(output+path.sep))throw new Error('PUBLIC_AND_PRIVATE_DIRECTORIES_MUST_BE_SEPARATE');
const normalize=s=>String(s||'').replace(/^models\/chatgpt-plan-/,'').replace(/^models\//,'').replace(/^custom-gpt-(\d+)-(\d+)-/,'gpt-$1.$2-').replace(/^custom-gpt-/,'gpt-');
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export function redact(text){return String(text||'').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi,'[reasoning omitted]').replaceAll(os.homedir(),'[home]').replace(/[A-Z]:[\\/][^\s"<>]*/gi,'[local path]').replace(/\/(?:Users|home)\/[^\s"<>]*/g,'[local path]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[account]').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/\beyJ[A-Za-z0-9_-]{20,}(?:\.[A-Za-z0-9_-]+){1,2}\b/g,'[credential]').replace(/\b(?:sk-|sk-proj-)[A-Za-z0-9_-]{12,}\b/g,'[credential]').replace(/https?:\/\/[^\s<>"?]+\?[^\s<>" ]+/gi,'[URL with parameters omitted]').replace(/\b(access_token|refresh_token|id_token|code_verifier|csrfToken|apiKey)\s*[:=]\s*["']?[^\s,"']+/gi,'$1=[redacted]');}
export function extractCode(text){
 const source=String(text||'').trim(),candidates=[source,...[...source.matchAll(/```(?:json|javascript|js)?\s*([\s\S]*?)```/g)].map(x=>x[1].trim())];
 for(const candidate of candidates){try{const data=JSON.parse(candidate);if(typeof data.code==='string'&&data.code.length<=20000)return data.code;}catch{}if(/^function\s+summarizeCart\s*\(/.test(candidate)&&candidate.length<=20000)return candidate;}
 return null;
}
function tokenSummary(steps){const rows=steps.filter(s=>s.type==='PLANNER_RESPONSE');return {plannerSteps:rows.length,...Object.fromEntries(['input_tokens','cache_read_tokens','output_tokens'].map(key=>{const values=rows.map(s=>count(s[key]));return [key,{sum:values.reduce((n,v)=>n+(v??0),0),reported:values.filter(v=>v!==null).length,missing:values.filter(v=>v===null).length}];}))};}
function safeBridge(r){const allowed=['id','model','effort','actualEffort','requestedTier','actualTier','inputTokens','cachedInputTokens','outputTokens','reasoningTokens','completed','outcome','errorCode','upstreamStatus','httpStatus','upstreamHeadersMs','firstSseMs','ttftMs','durationMs','at','cancelSource'];return Object.fromEntries(allowed.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));}
async function history(){
 const h=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'AntigravityGptBridge/host.json'))),res=await fetch('http://127.0.0.1:57334/api/history',{method:'POST',headers:{Authorization:'Bearer '+h.key,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('BRIDGE_HISTORY_HTTP_'+res.status);const value=await res.json();if(!Array.isArray(value.history))throw Error('BRIDGE_HISTORY_FORMAT');return value.history;
}
export async function collect(){
 const manifest=fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):{runs:[]};
 const runs=Array.isArray(manifest.runs)?manifest.runs:[];
 fs.mkdirSync(output,{recursive:true});fs.mkdirSync(privateDir,{recursive:true});
 let bridge=[],historyError=null;try{bridge=await history();}catch(e){historyError=/^BRIDGE_[A-Z_0-9]+$/.test(e.message)?e.message:'BRIDGE_HISTORY_UNAVAILABLE';}
 const report={date:new Date().toISOString().slice(0,10),collectedAt:new Date().toISOString(),environment:manifest.environment||{recorded:false},method:'Actual Antigravity desktop conversations and native Swarm board. Per-run model evidence from native transcripts. Bridge requests associated only by actual model and bounded timestamp window; no conversation/request ID link is asserted.',limits:['Small controlled task; not representative of all coding projects.','Native token counters and upstream Bridge counters may differ; no addition across sources.','Subscription debit percentage/currency is not exposed; token counts are not a billed quota estimate.','Warmups and conversations with observed model mismatches are excluded from comparison.'],historyError,results:[]};
 for(const run of runs){
  const c=capture(run.conversationId),steps=c.transcripts[c.conversationId]||[],needle=run.promptNeedle||(run.kind==='swarm'?'LMUGPT':'LMUGPT controlled coding benchmark');
  const startStep=steps.find(s=>s.type==='USER_INPUT'&&String(s.content||'').includes(needle));
  if(!startStep){report.results.push({conversationId:run.conversationId,label:run.label,excluded:true,reason:'SYNTHETIC_PROMPT_NOT_FOUND'});continue;}
  const dir=path.join(privateDir,run.conversationId);fs.mkdirSync(dir,{recursive:true});
  const scopedSteps=steps.filter(s=>s.step_index>=startStep.step_index),filtered={...c,transcripts:{...c.transcripts,[c.conversationId]:scopedSteps}};
  // Private transcript is still limited to the explicitly selected benchmark conversations.
  fs.writeFileSync(path.join(dir,'capture.private.json'),JSON.stringify(filtered,null,2));
  const verification=verifyModel(filtered,run.model),fullVerification=verifyModel(c,run.model),final=scopedSteps.filter(s=>s.type==='PLANNER_RESPONSE'&&!(s.tool_calls||[]).length).at(-1),start=Date.parse(startStep.created_at);
  // created_at is planner-start time, NOT completion time (often equal to USER_INPUT).
  const transcriptFile=path.join(os.homedir(),'.gemini/antigravity/brain',run.conversationId,'.system_generated/logs/transcript.jsonl');
  const end=final&&fs.existsSync(transcriptFile)?fs.statSync(transcriptFile).mtimeMs:null;
  const actualModels=[...new Set(Object.values(filtered.transcripts).flat().filter(s=>s.type==='PLANNER_RESPONSE').map(s=>normalize(s.model)).filter(Boolean))];
  const associated=bridge.filter(r=>actualModels.includes(r.model)&&Number.isFinite(start)&&Number.isFinite(end)&&Date.parse(r.at)>=start&&Date.parse(r.at)<=end+5000&&Date.parse(r.at)-(r.durationMs||0)>=start-1000).map(safeBridge);
  let finalStatus=null;try{const status=JSON.parse(final?.content).status;if(['BENCHMARK_COMPLETE','BENCHMARK_BLOCKED','BENCHMARK_FAILED'].includes(status))finalStatus=status;}catch{}
  let validation=null;const code=extractCode(final?.content);
  if(code){const file=path.join(dir,'generated.js');fs.writeFileSync(file,code);try{validation=JSON.parse(execFileSync('python',[path.join(sourceDir,'verify-generated.py'),file],{encoding:'utf8',timeout:10000,windowsHide:true}));}catch{validation={passed:0,total:12,errors:['VALIDATOR_FAILED']};}}
  const workerVerification=Object.fromEntries(Object.entries(run.workerModels||{}).map(([name,expected])=>{const member=c.members.members?.[name];return [name,member?verifyModel({...filtered,conversationId:member.conversation_id},expected):{verified:false,reason:'WORKER_NOT_CREATED',actualModels:[]}];}));
  const contaminated=fullVerification.reason==='MODEL_MISMATCH',workersValid=Object.values(workerVerification).every(v=>v.verified),excluded=!!run.warmup||contaminated||!verification.verified||!workersValid;
  const result={conversationId:run.conversationId,label:run.label||run.model,kind:run.kind||'single',requestedModel:normalize(run.model),warmup:!!run.warmup,excluded,reason:run.warmup?'WARMUP':contaminated?'PRIOR_MODEL_CONTAMINATION':verification.reason||(!workersValid?'WORKER_MODEL_UNVERIFIED':null),actualModels,modelVerification:verification,workerVerification,startedAt:startStep.created_at,completionFileModifiedAt:Number.isFinite(end)?new Date(end).toISOString():null,durationMs:null,observedTranscriptWindowMs:Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.round(end-start)):null,timingNote:'Transcript created_at is turn/planner start, not completion. File modification window is approximate; use Bridge durationMs for request timing.',completed:!!final&&final===scopedSteps.at(-1),validation,transcriptUsage:Object.fromEntries(Object.entries(filtered.transcripts).map(([id,rows])=>[id,tokenSummary(rows)])),bridgeAssociation:'model-and-time-window (not request-ID correlated)',bridgeRequests:associated,telemetry:telemetry(filtered)};
  result.turnEnded=result.completed;result.finalStatus=finalStatus;result.completed=result.turnEnded&&finalStatus==='BENCHMARK_COMPLETE';
  const inputIndexes=scopedSteps.flatMap((s,i)=>s.type==='USER_INPUT'?[i]:[]);
  result.attempts=inputIndexes.map((from,n)=>{const rows=scopedSteps.slice(from,inputIndexes[n+1]??scopedSteps.length),reply=rows.filter(s=>s.type==='PLANNER_RESPONSE'&&!(s.tool_calls||[]).length).at(-1);let status=null;try{const value=JSON.parse(reply?.content).status;if(['BENCHMARK_COMPLETE','BENCHMARK_BLOCKED','BENCHMARK_FAILED'].includes(value))status=value;}catch{}return {attempt:n+1,startedAt:rows[0].created_at,status,plannerSteps:rows.filter(s=>s.type==='PLANNER_RESPONSE').length,tools:rows.flatMap(s=>(s.tool_calls||[]).map(t=>t.name))};});
  if(run.kind==='swarm'){result.exchanges=c.board.map(m=>({seq:m.seq,agent:m.agent,time:m.time,text:redact(m.text).slice(0,4000)}));result.swarmMembers=result.telemetry.roster;result.swarmTaskWorkers=result.swarmMembers.filter(m=>!['coordinator','narrator','monitor'].includes(m.role||m.name)).length;}
  report.results.push(result);
 }
 fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({output:path.join(output,'results.json'),results:report.results.map(r=>({conversationId:r.conversationId,model:r.requestedModel,excluded:r.excluded,completed:r.completed,durationMs:r.durationMs,passed:r.validation?.passed,bridgeRequests:r.bridgeRequests?.length})),historyError}));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await collect();
