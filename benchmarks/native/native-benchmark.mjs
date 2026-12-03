import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile), home=os.homedir();
const appData=path.join(home,'.gemini','antigravity');
const exe=path.join(process.env.LOCALAPPDATA||path.join(home,'AppData','Local'),'Programs','antigravity','resources','bin','language_server.exe');
const idRE=/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function json(file,fallback=null){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}
function lines(file){try{return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).flatMap(x=>{try{return [JSON.parse(x)];}catch{return [];}});}catch{return [];}}
export function daemon(){
 const folder=path.join(appData,'daemon');
 const live=fs.readdirSync(folder).filter(x=>/^hub_\d+\.json$/.test(x)).map(name=>({file:path.join(folder,name),data:json(path.join(folder,name))})).filter(x=>{try{if(!x.data?.pid||!x.data?.httpPort||!x.data?.csrfToken)return false;process.kill(x.data.pid,0);return true;}catch{return false;}}).sort((a,b)=>fs.statSync(b.file).mtimeMs-fs.statSync(a.file).mtimeMs);
 if(!live.length)throw new Error('NO_RUNNING_ANTIGRAVITY_DAEMON');
 return live[0].data;
}
export async function agentapi(args,{projectId,timeout=30000}={}){
 const d=daemon(),env={...process.env,ANTIGRAVITY_LS_ADDRESS:`127.0.0.1:${d.httpPort}`,ANTIGRAVITY_CSRF_TOKEN:d.csrfToken,ANTIGRAVITY_AGENTAPI_EXE:exe};
 if(projectId)env.ANTIGRAVITY_PROJECT_ID=projectId;
 try{const r=await exec(exe,['agentapi',...args],{env,windowsHide:true,encoding:'utf8',timeout,maxBuffer:4*1024*1024});return r.stdout.trim()?JSON.parse(r.stdout):{};}
 catch(e){const err=new Error('AGENTAPI_FAILED');err.exitCode=e.code;err.safeDetail=String(e.stderr||'').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replaceAll(d.csrfToken,'[redacted]').slice(0,1500);throw err;}
}
function transcript(id){if(!idRE.test(id))return [];return lines(path.join(appData,'brain',id,'.system_generated','logs','transcript.jsonl'));}
export function capture(id){
 if(!idRE.test(id))throw new Error('INVALID_CONVERSATION_ID');
 const swarmDir=path.join(appData,'brain',id,'.system_generated','swarm'),members=json(path.join(swarmDir,'members.json'),{members:{}}),board=lines(path.join(swarmDir,'board.jsonl'));
 const ids=[...new Set([id,...Object.values(members.members||{}).map(x=>x.conversation_id).filter(x=>typeof x==='string'&&idRE.test(x))])];
 return {conversationId:id,members,board,transcripts:Object.fromEntries(ids.map(memberId=>[memberId,transcript(memberId)]))};
}
export function telemetry(c){
 const token=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 return {conversationId:c.conversationId,roster:Object.entries(c.members.members||{}).map(([name,m])=>({name,conversationId:m.conversation_id,model:m.model,role:m.role,killed:!!m.killed})),board:c.board.map(m=>({seq:m.seq,agent:m.agent,time:m.time,characters:String(m.text||'').length,mentions:[...String(m.text||'').matchAll(/@([\w-]+)/g)].map(x=>x[1])})),transcripts:Object.fromEntries(Object.entries(c.transcripts).map(([id,steps])=>[id,steps.map(s=>({step:s.step_index,type:s.type,status:s.status,time:s.created_at,model:typeof s.model==='string'?s.model:null,inputTokens:token(s.input_tokens),cacheReadTokens:token(s.cache_read_tokens),outputTokens:token(s.output_tokens),tools:(s.tool_calls||[]).map(t=>t.name),characters:String(s.content||'').length}))]))};
}
export function conversationIdFrom(reply){
 const candidates=[reply,reply?.response,reply?.result,reply?.response?.result];
 for(const body of candidates)for(const id of [body?.conversationId,body?.conversation_id,body?.id,body?.conversation?.id,body?.conversation?.conversationId,body?.conversationMetadata?.metadata?.conversationId])if(typeof id==='string'&&idRE.test(id))return id;
 return null;
}
export function verifyModel(snapshot,requested){
 const normalize=s=>s.replace(/^models\/chatgpt-plan-/,'').replace(/^models\//,'').replace(/^custom-gpt-/,'gpt-').replace(/\./g,'-');
 const planners=(snapshot.transcripts[snapshot.conversationId]||[]).filter(s=>s.type==='PLANNER_RESPONSE');
 const actual=[...new Set(planners.map(s=>s.model).filter(s=>typeof s==='string'&&s))];
 if(actual.some(m=>normalize(m)!==normalize(requested)))return {verified:false,reason:'MODEL_MISMATCH',actualModels:actual};
 if(!actual.length||planners.some(s=>typeof s.model!=='string'||!s.model))return {verified:false,reason:'MODEL_UNVERIFIED',actualModels:actual};
 return {verified:true,reason:null,actualModels:actual};
}
export async function runOne({model,prompt,title='LMUGPT benchmark',timeout=240000,projectId,outputDir=path.join(process.cwd(),'work','native-benchmark-runs'),onProgress,invoke=agentapi,takeCapture=capture,delay=pause,now=Date.now}={}){
 if(typeof model!=='string'||!model.startsWith('models/chatgpt-plan-'))throw new Error('EXPLICIT_LMUGPT_MODEL_REQUIRED');
 if(typeof prompt!=='string'||!prompt.trim())throw new Error('PROMPT_REQUIRED');
 fs.mkdirSync(outputDir,{recursive:true});const start=now(),runId=randomUUID(),localDir=path.join(outputDir,runId);fs.mkdirSync(localDir);
 const identity={runId,conversationId:null,requestedModel:model,startedAt:new Date(start).toISOString(),source:'Antigravity agentapi',modelVerificationRequired:true};
 fs.writeFileSync(path.join(localDir,'run.json'),JSON.stringify(identity,null,2));
 let reply;
 try{reply=await invoke(['new-conversation','--model='+model,'--title='+title,prompt],{projectId});}
 catch{const result={...identity,completed:false,excluded:true,reason:'AGENTAPI_FAILED',localDir,durationMs:now()-start};fs.writeFileSync(path.join(localDir,'result.json'),JSON.stringify(result,null,2));return result;}
 // Keep the creation receipt even if a new response shape is not understood.
 fs.writeFileSync(path.join(localDir,'creation.private.json'),JSON.stringify(reply,null,2));
 const conversationId=conversationIdFrom(reply);identity.conversationId=conversationId;
 fs.writeFileSync(path.join(localDir,'run.json'),JSON.stringify(identity,null,2));
 if(!conversationId){const result={...identity,completed:false,excluded:true,reason:'UNRECOGNIZED_CREATION_RESPONSE',localDir,durationMs:now()-start};fs.writeFileSync(path.join(localDir,'result.json'),JSON.stringify(result,null,2));return result;}
 onProgress?.({...identity,event:'started'});
 let snapshot=takeCapture(conversationId),completed=false,lastCount=-1,verification=verifyModel(snapshot,model);
 while(now()-start<timeout){
  snapshot=takeCapture(conversationId);const steps=snapshot.transcripts[conversationId]||[],last=steps.at(-1);
  verification=verifyModel(snapshot,model);
  const final=steps.filter(s=>s.type==='PLANNER_RESPONSE'&&!(s.tool_calls||[]).length).at(-1);
  completed=verification.verified&&!!final&&String(final.content||'').includes('BENCHMARK_COMPLETE')&&last===final;
  if(steps.length!==lastCount){lastCount=steps.length;onProgress?.({event:'progress',conversationId,steps:steps.length,boardMessages:snapshot.board.length,elapsedMs:now()-start,modelVerification:verification});}
  fs.writeFileSync(path.join(localDir,'capture.private.json'),JSON.stringify(snapshot,null,2));
  fs.writeFileSync(path.join(localDir,'telemetry.json'),JSON.stringify(telemetry(snapshot),null,2));
  if(completed||verification.reason==='MODEL_MISMATCH'||(final===last&&final))break;
  await delay(2000);
 }
 const result={...identity,durationMs:now()-start,completed,excluded:!verification.verified,reason:verification.reason||(!completed?'INCOMPLETE':null),modelVerification:verification,conversationMayStillBeRunning:!completed,localDir,telemetry:telemetry(snapshot)};
 fs.writeFileSync(path.join(localDir,'result.json'),JSON.stringify(result,null,2));
 return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const d=daemon();console.log(JSON.stringify({liveDaemonPid:d.pid,version:d.lsVersion,route:'language_server agentapi',status:'ready',inferenceRun:false}));
}
