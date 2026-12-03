import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url);
export const identity=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)?v.toLowerCase():null;
const label=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,' ').slice(0,max):'';
export function resolveScope(conversationId,projectId,filename=path.join(os.homedir(),'.gemini/antigravity/conversation_summaries.db')){
 const scope={conversationId:identity(conversationId),rootConversationId:null,projectId:identity(projectId),title:'',scopeStatus:'unclassified'};
 if(!scope.conversationId)return scope;
 scope.scopeStatus='pending';let db;
 try{
  const {DatabaseSync}=require('node:sqlite');db=new DatabaseSync(filename,{readOnly:true});const seen=new Set();let id=scope.conversationId;
  for(let n=0;n<32&&id&&!seen.has(id);n++){
   seen.add(id);const row=db.prepare('SELECT title, project_id, parent_conversation_id FROM conversation_summaries WHERE conversation_id = ?').get(id);
   if(!row)return scope;
   scope.projectId=identity(row.project_id)||scope.projectId;
   try{const w=JSON.parse(db.prepare('SELECT workspace_uris FROM conversation_summaries WHERE conversation_id = ?').get(id)?.workspace_uris||'[]');if(Array.isArray(w)&&w.length===1)scope.projectName=label(decodeURIComponent(new URL(w[0]).pathname).split(/[\\/]/).filter(Boolean).at(-1),100);}catch{}
   scope.title=label(row.title,160);
   if(row.parent_conversation_id==null||row.parent_conversation_id===''){scope.rootConversationId=id;scope.scopeStatus='resolved';return scope;}
   id=identity(row.parent_conversation_id);
  }
 }catch{}finally{try{db?.close();}catch{}}
 return scope;
}
const counters=['inputTokens','outputTokens','cachedInputTokens','reasoningTokens'];
const totals=['requests','measured','unknown',...counters];
const validCount=v=>Number.isSafeInteger(v)&&v>=0;
const validModel=v=>v==='unknown'||typeof v==='string'&&/^gpt-[a-zA-Z0-9._-]{1,80}$/.test(v);
const validId=v=>v===null||identity(v)===v;
const validGroup=g=>g&&typeof g==='object'&&validId(g.projectId)&&validId(g.conversationId)&&validModel(g.model)&&totals.every(k=>validCount(g[k]))&&g.requests===g.measured+g.unknown;
const cleanGroup=g=>({projectId:identity(g.projectId),projectName:label(g.projectName,100),conversationId:identity(g.conversationId),model:g.model,title:label(g.title,160),...Object.fromEntries(totals.map(k=>[k,g[k]]))});
const same=(a,b)=>a.projectId===b.projectId&&a.conversationId===b.conversationId&&a.model===b.model;
function merge(groups,value){
 let group=groups.find(g=>same(g,value));
 if(!group){groups.push(cleanGroup(value));return;}
 if(value.title)group.title=label(value.title,160);if(value.projectName)group.projectName=label(value.projectName,100);
 for(const key of totals){const next=group[key]+value[key];if(!validCount(next))throw Error('Counter overflow');group[key]=next;}
}
export function usageLedger(file,seed=[],{resolve=resolveScope}={}){
 let data={version:2,startedAt:new Date().toISOString(),groups:[],pending:[],seen:[]},errorCode=null;
 let dirty=false;
 try{
  if(fs.existsSync(file)){
   const existing=JSON.parse(fs.readFileSync(file,'utf8'));
   if(![1,2].includes(existing.version)||typeof existing.startedAt!=='string'||!Number.isFinite(Date.parse(existing.startedAt))||!Array.isArray(existing.groups)||!existing.groups.every(validGroup)||!Array.isArray(existing.seen)||!existing.seen.every(id=>typeof id==='string'&&id.length>0&&id.length<=128)||existing.version===2&&(!Array.isArray(existing.pending)||!existing.pending.every(g=>validGroup(g)&&g.conversationId)))throw Error('Invalid ledger');
   data={version:2,startedAt:existing.startedAt,groups:existing.groups.map(cleanGroup),pending:(existing.pending||[]).map(cleanGroup),seen:[...new Set(existing.seen)]};
   if(existing.version===1){
    // v1 did not retain unresolved ancestry. Recheck every identified aggregate;
    // this also repairs child totals written before their parent metadata existed.
    data.pending=data.groups.filter(g=>g.conversationId);data.groups=data.groups.filter(g=>!g.conversationId);dirty=true;
   }
  }else dirty=true;
 }catch{errorCode='USAGE_LEDGER_INVALID';}
 const seen=new Set(data.seen);
 function write(){
  if(errorCode||!dirty)return;
  const temporary=file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(temporary,JSON.stringify(data),{flag:'wx',mode:0o600});fs.renameSync(temporary,file);dirty=false;}
  catch{errorCode='USAGE_LEDGER_IO';try{fs.unlinkSync(temporary);}catch{}}
 }
 function scopeFor(conversationId,projectId){try{return resolve(conversationId,projectId)||{};}catch{return {};}}
 function reconcile(){
  if(errorCode)return;
  try{
   const stillPending=[];
   for(const value of data.pending){const scope=scopeFor(value.conversationId,value.projectId);
    if(scope.scopeStatus==='resolved'&&identity(scope.rootConversationId)){
     merge(data.groups,{...value,projectId:identity(scope.projectId)||value.projectId,conversationId:identity(scope.rootConversationId),title:scope.title||value.title,projectName:scope.projectName||value.projectName});dirty=true;
    }else stillPending.push(value);
   }
   data.pending=stillPending;
  }catch{errorCode='USAGE_LEDGER_IO';}
 }
 function add(row,persist=true){
  if(errorCode||!row||typeof row.id!=='string'||!row.id.length||row.id.length>128||seen.has(row.id))return;
  try{
   const sourceId=identity(row.conversationId)||identity(row.rootConversationId),scope=sourceId?scopeFor(sourceId,row.projectId):{};
   const resolved=scope.scopeStatus==='resolved'&&identity(scope.rootConversationId);
   const value={projectId:identity(scope.projectId)||identity(row.projectId),projectName:label(scope.projectName||row.projectName,100),conversationId:resolved||sourceId,model:validModel(row.model)?row.model:'unknown',title:label(scope.title||row.title,160),requests:1,measured:0,unknown:0,...Object.fromEntries(counters.map(k=>[k,0]))};
   if(validCount(row.inputTokens)&&validCount(row.outputTokens)){value.measured=1;for(const k of counters)if(validCount(row[k]))value[k]=row[k];}else value.unknown=1;
   // Pending buckets are aggregates per source conversation/model, not per-request
   // logs: repeated Swarm work cannot grow pending storage with every model step.
   merge(sourceId&&!resolved?data.pending:data.groups,value);
   seen.add(row.id);data.seen.push(row.id);dirty=true;
   if(persist){reconcile();write();}
  }catch{errorCode='USAGE_LEDGER_IO';}
 }
 if(!errorCode){for(const row of seed)add(row,false);reconcile();write();}
 return {add,list:()=>{
  reconcile();write();
  if(errorCode)return {status:'unavailable',errorCode,startedAt:data.startedAt,groups:[],pendingRequests:0,scope:'usage temporarily unavailable; original ledger preserved'};
  // Conversation titles can arrive after the first request (or be renamed).
  // Enrich presentation from current native metadata without changing accounting
  // keys, counters, or the on-disk ledger merely because a label changed.
  const labels=new Map();
  const displayGroup=(group,scopeStatus)=>{
   const result={...structuredClone(group),scopeStatus};
   if(scopeStatus==='resolved'&&group.conversationId){
    const key=group.conversationId+'|'+(group.projectId||'');
    if(!labels.has(key))labels.set(key,scopeFor(group.conversationId,group.projectId));
    const scope=labels.get(key);
    if(scope.scopeStatus==='resolved'&&identity(scope.rootConversationId)===group.conversationId){
     const title=label(scope.title,160),projectName=label(scope.projectName,100);
     if(title.trim())result.title=title;
     if(projectName.trim()&&identity(scope.projectId)===group.projectId)result.projectName=projectName;
    }
   }
   return result;
  };
  return {status:'available',errorCode:null,startedAt:data.startedAt,groups:[...data.groups.map(g=>displayGroup(g,g.conversationId?'resolved':'unclassified')),...data.pending.map(g=>displayGroup(g,'pending'))],pendingRequests:data.pending.reduce((n,g)=>n+g.requests,0),scope:'recorded since ledger creation, plus surviving imported history'};
 }};
}
