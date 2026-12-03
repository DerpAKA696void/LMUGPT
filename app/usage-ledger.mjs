import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export const identity=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)?v.toLowerCase():null;
export function resolveScope(conversationId,projectId,filename=path.join(os.homedir(),'.gemini/antigravity/conversation_summaries.db')){
 const scope={conversationId:identity(conversationId),rootConversationId:identity(conversationId),projectId:identity(projectId),title:''};
 if(!scope.conversationId)return scope;
 let db;
 try{const {DatabaseSync}=require('node:sqlite');db=new DatabaseSync(filename,{readOnly:true});const seen=new Set();let id=scope.conversationId;
  for(let n=0;n<16&&id&&!seen.has(id);n++){seen.add(id);const row=db.prepare('SELECT title, project_id, parent_conversation_id FROM conversation_summaries WHERE conversation_id = ?').get(id);if(!row)break;scope.rootConversationId=id;scope.projectId=scope.projectId||identity(row.project_id);try{const w=JSON.parse(db.prepare('SELECT workspace_uris FROM conversation_summaries WHERE conversation_id = ?').get(id)?.workspace_uris||'[]');if(w.length===1)scope.projectName=decodeURIComponent(new URL(w[0]).pathname).split(/[\\/]/).filter(Boolean).at(-1)?.slice(0,100)||'';}catch{}scope.title=String(row.title||'').replace(/[\u0000-\u001f]/g,' ').slice(0,160);id=identity(row.parent_conversation_id);}
 }catch{}finally{db?.close();}return scope;
}
const counters=['inputTokens','outputTokens','cachedInputTokens','reasoningTokens'];
export function usageLedger(file,seed=[]){
 let data={version:1,startedAt:new Date().toISOString(),groups:[],seen:[]};
 if(fs.existsSync(file)){data=JSON.parse(fs.readFileSync(file,'utf8'));if(data.version!==1||!Array.isArray(data.groups)||!Array.isArray(data.seen))throw Error('Invalid usage ledger; refusing to overwrite');}
 const seen=new Set(data.seen);
 const write=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(data));fs.renameSync(file+'.tmp',file);};
 function add(row,persist=true){if(typeof row.id!=='string'||seen.has(row.id))return;const projectId=identity(row.projectId),conversationId=identity(row.rootConversationId)||identity(row.conversationId),model=/^gpt-[a-zA-Z0-9._-]{1,80}$/.test(row.model||'')?row.model:'unknown';
  let g=data.groups.find(g=>g.projectId===projectId&&g.conversationId===conversationId&&g.model===model);
  if(!g){g={projectId,projectName:String(row.projectName||'').slice(0,100),conversationId,model,title:String(row.title||'').slice(0,160),requests:0,measured:0,unknown:0,...Object.fromEntries(counters.map(k=>[k,0]))};data.groups.push(g);}
  if(row.title)g.title=String(row.title).slice(0,160);if(row.projectName)g.projectName=String(row.projectName).slice(0,100);g.requests++;if(Number.isSafeInteger(row.inputTokens)&&row.inputTokens>=0&&Number.isSafeInteger(row.outputTokens)&&row.outputTokens>=0){g.measured++;for(const k of counters)if(Number.isSafeInteger(row[k])&&row[k]>=0)g[k]+=row[k];}else g.unknown++;
  seen.add(row.id);data.seen.push(row.id);if(persist)write();
 }
 for(const row of seed)add(row,false);write();
 return {add,list:()=>({startedAt:data.startedAt,groups:structuredClone(data.groups),scope:'recorded since ledger creation, plus surviving imported history'})};
}
