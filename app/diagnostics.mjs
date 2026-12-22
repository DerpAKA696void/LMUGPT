import {createHash} from 'node:crypto';

// Per-process only. Do not persist request fingerprints or retain request bodies.
export function emptyGuard(now=Date.now){
 const entries=new Map(), windowMs=60000;
 function recent(key){
   const entry=entries.get(key);
   if(entry && now()-entry.at<windowMs)return entry;
   entries.delete(key);
 }
 return {
   key(scope,body,preference){
     if(!scope?.conversationId || !Array.isArray(body?.messages))return null;
     return createHash('sha256').update(JSON.stringify([scope.conversationId,body,preference])).digest('hex');
   },
   blocked:key=>!!key && recent(key)?.count>=2,
   finish(key,empty){
     if(!key)return;
     if(!empty){entries.delete(key);return;}
     const count=(recent(key)?.count||0)+1;
     entries.delete(key);
     entries.set(key,{count,at:now()});
     if(entries.size>128)entries.delete(entries.keys().next().value);
   }
 };
}
import fs from 'node:fs';
export const routeKeys=['timeout','idleTimeout','maxRetries','retryBudgetMs','circuitBreaker','fallbackModels','fallbackModel'];
export function routing(previous={}){return Object.fromEntries(routeKeys.filter(k=>Object.hasOwn(previous,k)).map(k=>[k,previous[k]]));}
const fields=['conversationId','rootConversationId','skillReadStreak','deduplicatedReads','savedReadBytes','projectId','id','parentId','model','effort','requestedTier','actualTier','actualEffort','inputTokens','outputTokens','reasoningTokens','cachedInputTokens','completed','outcome','errorCode','upstreamStatus','upstreamCode','upstreamRequestId','httpStatus','outcomeStatus','upstreamHeadersMs','firstSseMs','ttftMs','durationMs','at','reason','cancelSource'];
export function safeRecord(value){return Object.fromEntries(fields.filter(k=>Object.hasOwn(value,k)).map(k=>[k,k==='model'&&!/^gpt-[a-zA-Z0-9._-]{1,80}$/.test(value[k]||'')?null:value[k]]));}
export function historyStore(file,limit=200){
 let rows=[];try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(Array.isArray(saved))rows=saved.slice(-limit).map(safeRecord);}catch{}
 return {list:()=>rows.map(r=>({...r})),add(value){rows.push(safeRecord(value));rows=rows.slice(-limit);fs.writeFileSync(file+'.tmp',JSON.stringify(rows));fs.renameSync(file+'.tmp',file);}};
}
export function streamHeaders(res,id){res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no','X-Request-ID':id});res.flushHeaders();}
export function heartbeat(res,interval=10000){const timer=setInterval(()=>{if(!res.destroyed&&!res.writableEnded&&!res.writableNeedDrain)res.write(': keep-alive\n\n');},interval);timer.unref?.();return ()=>clearInterval(timer);}
