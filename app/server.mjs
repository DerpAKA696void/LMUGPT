import {usageLedger,resolveScope,identity} from './usage-ledger.mjs';
import {toolChain} from './advanced-test.mjs';
import {attemptStore,authPublic,recoverAuthorization} from './auth-flow.mjs';
import {randomUUID} from 'node:crypto';
import {emptyGuard,routing,historyStore,safeRecord,streamHeaders,heartbeat} from './diagnostics.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {host,stateDir,signedIn,begin,finish,accessToken} from './auth.mjs';
import {translate,sse,mapper,chatUsage} from './protocol.mjs';
import {capabilities,applyPreference,preferenceStore} from './settings.mjs';
import {message,resolveLocale,localizeErrorInfo,validationMessageKey} from './locales.mjs';
const version='0.6.12',root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.BRIDGE_PORT||57334),origin=`http://127.0.0.1:${port}`;
const prefs=preferenceStore(stateDir),catalogFile=path.join(stateDir,'catalog.json'),metricsFile=path.join(stateDir,'last-request.json');
function readCache(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}
const pending=attemptStore(),emptyRetries=emptyGuard();
let catalogRequest,models=readCache(catalogFile,[]),lastRequest=readCache(metricsFile,null),activeRequests=0;
if(!Array.isArray(models))models=[];
models=models.filter(m=>m&&typeof m.slug==='string'&&m.slug.startsWith('gpt-'));
if(!lastRequest||typeof lastRequest!=='object'||Array.isArray(lastRequest))lastRequest=null;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const history=historyStore(path.join(stateDir,'request-history.json'));
const ledger=usageLedger(path.join(stateDir,'usage-ledger.json'),history.list());
function record(value){lastRequest=value;for(const store of [ledger,history])try{store.add(value);}catch{console.error('無法保存請求統計；本次結果仍可在面板查看。');}}
async function catalog(){
  if(!catalogRequest)catalogRequest=(async()=>{const r=await fetch('https://api.openai.com/v1/models',{headers:{Authorization:'Bearer '+await accessToken()},signal:AbortSignal.timeout(30000)});if(!r.ok)throw await upstreamRejection(r,{catalog:true});const b=await r.json();if(!Array.isArray(b.models))throw new Error('模型清單格式無法辨識');models=b.models.filter(m=>m?.visibility==='list'&&typeof m.slug==='string'&&m.slug.startsWith('gpt-'));fs.writeFileSync(catalogFile,JSON.stringify(models));return models;})().finally(()=>{catalogRequest=null;});
  return catalogRequest;
}
export function requestErrorInfo(error,{timedOut=false,cancelled=false,locale='zh-TW'}={}){
  const auth=authPublic(error,locale);if(auth&&!timedOut&&!cancelled)return auth;
  const text=String(error?.message||'');
  let errorCode=['EMPTY_RESPONSE','INCOMPLETE_RESPONSE','UPSTREAM_FAILED'].includes(error?.code)?error.code:'REQUEST_FAILED';
  if(timedOut||error?.name==='TimeoutError')errorCode='TIMEOUT';
  else if(cancelled||error?.name==='AbortError')errorCode='CANCELLED';
  else if(text==='Please Continue with ChatGPT first')errorCode='SIGN_IN_REQUIRED';
  else if(text==='Plan permission revoked'||text==='ChatGPT plan usage was not granted')errorCode='AUTHORIZATION_REQUIRED';
  else if(/^(OpenAI token exchange failed \(\d{3}\)|Invalid or expired authorization state|Authorization was declined|Invalid client registration|JWKS unavailable|Invalid ID token (signature|claims))$/.test(text))errorCode='AUTHORIZATION_FAILED';
  else if(validationMessageKey(text))errorCode='INVALID_REQUEST';
  else if(/^OpenAI 請求失敗（\d{3}）；請檢查額度、模型與速度權限$/.test(text)||/^讀取模型失敗（\d{3}）$/.test(text))errorCode='UPSTREAM_REJECTED';
  else if(!error?.code&&text==='Inference did not complete')errorCode='INCOMPLETE_RESPONSE';
  else if(error instanceof SyntaxError)errorCode='INVALID_FORMAT';
  return {...localizeErrorInfo({error:text,errorCode},locale),...upstreamMetadata(error)};
}
const upstreamCodes=new Set(['server_error','rate_limit_exceeded','insufficient_quota','invalid_api_key','invalid_request_error','model_not_found','subscription_sharing_user_not_eligible','subscription_sharing_usage_limit_exceeded','subscription_sharing_usage_unavailable','subscription_sharing_unsupported_capability','subscription_sharing_route_not_supported','subscription_sharing_invalid_user','subscription_sharing_user_unavailable','chatpass_v2_scope_not_authorized','chatpass_v2_invalid_authorization_context']);
function upstreamMetadata(value){return {
 ...(upstreamCodes.has(value?.upstreamCode)?{upstreamCode:value.upstreamCode}:{}),
 ...(typeof value?.upstreamRequestId==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(value.upstreamRequestId)?{upstreamRequestId:value.upstreamRequestId}:{}),
 ...(Number.isInteger(value?.upstreamStatus)&&value.upstreamStatus>=400&&value.upstreamStatus<=599?{upstreamStatus:value.upstreamStatus}:{})
};}
export async function upstreamRejection(response,{catalog=false,maxBytes=16384,timeoutMs=1500}={}){
 const error=new Error(catalog?'讀取模型失敗（'+response.status+'）':'OpenAI 請求失敗（'+response.status+'）；請檢查額度、模型與速度權限');
 error.upstreamStatus=response.status;error.httpStatus=[401,403,429,503].includes(response.status)?response.status:502;error.upstreamRequestId=response.headers?.get('x-request-id');
 const reader=response.body?.getReader();let timer;
 if(reader)try{
  const body=await Promise.race([(async()=>{let size=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw new Error('Error body limit');chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));})(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Error body timeout')),timeoutMs);})]);
  const code=typeof body?.error==='object'?body.error?.code:body?.code;
  if(upstreamCodes.has(code))error.upstreamCode=code;
 }catch{}finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
 // Never retain upstream descriptions, detail strings, prompts or credentials.
 const safe=upstreamMetadata(error);delete error.upstreamRequestId;Object.assign(error,safe);return error;
}
export function responseMetrics(response){
  const count=value=>Number.isFinite(value)&&value>=0?value:null;
  const value=text=>typeof text==='string'&&/^[a-z_]{1,24}$/.test(text)?text:null;
  return {actualTier:value(response?.service_tier),actualEffort:value(response?.reasoning?.effort),inputTokens:count(response?.usage?.input_tokens),outputTokens:count(response?.usage?.output_tokens),reasoningTokens:count(response?.usage?.output_tokens_details?.reasoning_tokens),cachedInputTokens:count(response?.usage?.input_tokens_details?.cached_tokens)};
}
async function inference(body,signal,trace){
  if(!models.length)await catalog();const model=models.find(m=>m.slug===body.model);if(!model)throw new Error('請先重新讀取帳號模型');
  const effective=applyPreference(body,prefs.data.models[body.model],model);const payload=translate(effective,trace);
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+await accessToken(),'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
  trace.upstreamStatus=r.status;trace.upstreamHeadersMs=Date.now()-trace.start;
  if(!r.ok)throw await upstreamRejection(r);
  return {response:r,effort:payload.reasoning?.effort||'default',tier:payload.service_tier||'default'};
}
async function read(req){const chunks=[];let size=0;for await(const b of req){size+=b.length;if(size>16*1024*1024)throw new Error('請求過大');chunks.push(b);}return Buffer.concat(chunks).toString('utf8');}
export function attributedHistory(rows,{resolve=resolveScope}={}){
 // Refresh display attribution when Swarm parent metadata arrives late. Keep the
 // bounded diagnostic file and export unchanged; never copy titles or content.
 const scopes=new Map();
 return rows.map(value=>{
  const row=safeRecord(value),source=identity(row.conversationId)||identity(row.rootConversationId);
  if(!source)return row;
  const project=identity(row.projectId),key=source+'|'+(project||'');
  if(!scopes.has(key)){
   let scope;try{scope=resolve(source,project);}catch{}
   scopes.set(key,scope?.scopeStatus==='resolved'&&identity(scope.rootConversationId)?{rootConversationId:identity(scope.rootConversationId),projectId:identity(scope.projectId)}:null);
  }
  const scope=scopes.get(key);
  if(scope){row.rootConversationId=scope.rootConversationId;row.projectId=scope.projectId||project;}
  return row;
 });
}
function state(locale='zh-TW',conversationId){return {activeScope:resolveScope(conversationId),version,locale,signedIn:signedIn(),models:models.map(m=>capabilities(m,locale)),preferences:prefs.data,lastRequest:lastRequest?.error?{...lastRequest,...localizeErrorInfo(lastRequest,locale)}:lastRequest,activeRequests,history:attributedHistory(history.list()),usage:ledger.list(),routes:readRoutes()};}
function readRoutes(){try{return Object.fromEntries(JSON.parse(fs.readFileSync(path.join(os.homedir(),'.gemini','antigravity','custom_models.json'),'utf8')).models.filter(m=>m.name.startsWith('models/chatgpt-plan-')).map(m=>[m.externalModelName,{timeout:180000,idleTimeout:30000,maxRetries:0,fallbackModels:[],...routing(m)}]));}catch{return {};}}
function sync(locale='zh-TW'){
  const enabled=models.filter(m=>prefs.data.models[m.slug]?.enabled!==false);if(!models.length)throw new Error('請先讀取帳號模型');
  const file=path.join(os.homedir(),'.gemini','antigravity','custom_models.json');fs.mkdirSync(path.dirname(file),{recursive:true});
  const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{models:[]};if(!Array.isArray(old.models))throw new Error('模型設定格式無法辨識');
  if(fs.existsSync(file))fs.copyFileSync(file,path.join(stateDir,'custom-models-before-sync.json'));
  const prior=new Map(old.models.map(m=>[m.name,m]));old.models=old.models.filter(m=>!m.name.startsWith('models/chatgpt-plan-'));
  old.models.push(...enabled.slice(0,24).map(m=>{
    const name='models/chatgpt-plan-'+m.slug,previous=prior.get(name),p=prefs.data.models[m.slug];
    return {name,displayName:(m.display_name||m.slug)+' · '+message('subscription',locale),description:'ChatGPT plan usage through official OAuth',provider:'openai',apiFormat:'openai',apiKey:previous?.apiKey||host.key,encrypted:previous?.encrypted||false,apiUrl:origin+'/v1',externalModelName:m.slug,enabled:true,maxRetries:0,timeout:180000,...routing(previous),contextWindow:m.context_window,supportsVision:(m.input_modalities||[]).includes('image'),supportsThinking:true,...(p?.effort?{reasoningEffort:p.effort}:{})};
  }));fs.writeFileSync(file+'.bridge-tmp',JSON.stringify(old,null,2));fs.renameSync(file+'.bridge-tmp',file);return enabled.length;
}
export async function runChat(body,res,{probe=false,locale='zh-TW',parentId=null,scope={},infer=inference,totalMs=180000,heartbeatMs=10000}={}){
  const id=randomUUID(),trace={start:Date.now(),upstreamStatus:null,upstreamHeadersMs:null};res.setHeader('X-Request-ID',id);
  const key=probe?null:emptyRetries.key(scope,body,prefs.data.models[body?.model]);
  if(emptyRetries.blocked(key)){
    const info=localizeErrorInfo({errorCode:'EMPTY_RETRY_PAUSED'},locale);
    record({...scope,id,parentId,model:body.model,completed:false,outcome:'suppressed',httpStatus:422,upstreamStatus:null,inputTokens:0,outputTokens:0,durationMs:Date.now()-trace.start,at:new Date().toISOString(),...info});
    throw Object.assign(new Error(info.error),{httpStatus:422,publicInfo:{...info,requestId:id}});
  }
  let cancelSource=null,stopHeartbeat=()=>{};const ctrl=new AbortController();let timedOut=false;const closed=()=>{if(!res.writableEnded){cancelSource='downstream';ctrl.abort();}};res.on('close',closed);const timer=setTimeout(()=>{timedOut=true;cancelSource='total_timeout';ctrl.abort();},totalMs);const start=trace.start;let firstSse=null,firstToken=null,metrics=responseMetrics(null),effective;
  activeRequests++;
  try{
    if(body.stream&&!probe){streamHeaders(res,id);stopHeartbeat=heartbeat(res,heartbeatMs);}
    effective=await infer(body,ctrl.signal,trace);const map=mapper(body.model);let text='',calls=[],finishReason=null,usage;

    for await(const e of sse(effective.response.body)){
      if(firstSse===null)firstSse=Date.now()-start;
      if(['response.completed','response.failed','response.incomplete'].includes(e.type)){metrics=responseMetrics(e.response);usage=chatUsage(e.response);}
      const c=map.event(e);if(!c)continue;const d=c.choices[0].delta;if(c.choices[0].finish_reason)finishReason=c.choices[0].finish_reason;
      if(firstToken===null&&(d.content||d.tool_calls))firstToken=Date.now()-start;
      if(body.stream&&!probe){if(!res.write('data: '+JSON.stringify(c)+'\n\n'))await once(res,'drain',{signal:ctrl.signal});}
      else{text+=d.content||'';for(const t of d.tool_calls||[]){calls[t.index]??={id:t.id,type:'function',function:{name:t.function.name,arguments:''}};calls[t.index].function.arguments+=t.function.arguments||'';}}
    }
    if(!map.completed){const error=new Error('Inference did not complete');error.code='INCOMPLETE_RESPONSE';error.reason='stream_closed';throw error;}
    emptyRetries.finish(key,false);
    record({...scope,id,parentId,skillReadStreak:trace.skillReadStreak,deduplicatedReads:trace.deduplicatedReads,savedReadBytes:trace.savedReadBytes,outcome:'completed',httpStatus:200,upstreamStatus:trace.upstreamStatus,upstreamHeadersMs:trace.upstreamHeadersMs,firstSseMs:firstSse,reason:finishReason,cancelSource,model:body.model,effort:effective.effort,requestedTier:effective.tier,...metrics,completed:true,ttftMs:firstToken,durationMs:Date.now()-start,at:new Date().toISOString(),...(probe?{testReply:text.trim()==='BRIDGE_OK'?'BRIDGE_OK':'Unexpected response'}: {})});
    if(probe)return {message:message(text.trim()==='BRIDGE_OK'?'testPassed':'testDifferent',locale)};
    if(body.stream)res.end('data: [DONE]\n\n');else json(res,{id:'chatcmpl-bridge',object:'chat.completion',model:body.model,choices:[{index:0,message:{role:'assistant',content:text,...(calls.length?{tool_calls:calls}:{})},finish_reason:finishReason}],usage});
  }catch(error){
    emptyRetries.finish(key,error.code==='EMPTY_RESPONSE'&&!ctrl.signal.aborted);
    const info=requestErrorInfo(error,{timedOut,cancelled:ctrl.signal.aborted});
    const rejectedStatus=trace.upstreamStatus??info.upstreamStatus;
    const httpStatus=timedOut?504:cancelSource?499:[401,403,429,503].includes(rejectedStatus)?rejectedStatus:502;
    record({...scope,id,parentId,outcomeStatus:httpStatus,httpStatus:res.headersSent?res.statusCode:httpStatus,upstreamStatus:trace.upstreamStatus,upstreamHeadersMs:trace.upstreamHeadersMs,firstSseMs:firstSse,outcome:timedOut?'timeout':cancelSource?'cancelled':error.code==='EMPTY_RESPONSE'?'empty':error.code==='INCOMPLETE_RESPONSE'?'incomplete':'failed',reason:error.reason||null,cancelSource,model:body?.model||null,effort:effective?.effort??null,requestedTier:effective?.tier??null,...metrics,completed:false,ttftMs:firstToken,durationMs:Date.now()-start,at:new Date().toISOString(),...info});
    const safeError=new Error(info.error);safeError.publicInfo={...info,requestId:id};safeError.httpStatus=httpStatus;throw safeError;
  }finally{activeRequests--;clearTimeout(timer);stopHeartbeat();res.off('close',closed);}
}
export const server=http.createServer(async(req,res)=>{
  let requestLocale=resolveLocale(prefs.data.language);
  try{
    if(req.headers.host!==`127.0.0.1:${port}`)return json(res,{error:message('invalidHost',requestLocale)},403);
    if(req.headers.origin&&req.headers.origin!==origin)return json(res,{error:message('invalidOrigin',requestLocale)},403);
    const url=new URL(req.url,origin);
    if(req.method==='GET'&&url.pathname==='/auth/callback'){
      res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
      const p=pending.take(url.searchParams.get('state'));requestLocale=p.locale||requestLocale;
      try{await finish(url.searchParams,p);}catch(error){
        const retry=recoverAuthorization(error,url.searchParams,p,host.id);
        if(!retry)throw error;
        pending.put(retry.pending);res.writeHead(303,{Location:retry.url});return res.end();
      }
      await catalog();res.writeHead(303,{Location:'/'});return res.end();
    }
    if(req.method==='GET'&&url.pathname==='/health')return json(res,{service:'antigravity-gpt-subscription-bridge',version,pid:process.pid,signedIn:signedIn(),modelCount:models.length,activeRequests,lastTest:lastRequest});
    if(req.method==='GET'&&url.pathname==='/preload.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('// Browser mode uses the local bridge directly.');}
    if(req.method==='GET'&&['/','/app.js','/i18n.js','/usage.js','/styles.css'].includes(url.pathname)){
      const asset=url.pathname==='/'?'index.html':url.pathname.slice(1);let content=fs.readFileSync(path.join(root,'ui',asset),'utf8');if(asset==='index.html')content=content.replace('__CSRF__',host.key);
      res.writeHead(200,{'Content-Type':asset.endsWith('.css')?'text/css':asset.endsWith('.js')?'application/javascript':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'self' https://auth.openai.com; frame-ancestors 'none'; base-uri 'none'"});return res.end(content);
    }
    const authorized=req.headers.authorization==='Bearer '+host.key||req.headers['x-bridge-csrf']===host.key;
    if(!authorized)return json(res,{error:message('unauthorized',requestLocale)},401);
    if(req.method==='POST'&&url.pathname.startsWith('/api/')){
      const data=JSON.parse((await read(req))||'{}');if(!data||typeof data!=='object'||Array.isArray(data))throw new SyntaxError('Invalid request object');
      requestLocale=resolveLocale(prefs.data.language,data.locale);let statusMessage='';
      switch(url.pathname){
        case '/api/state':break;
        case '/api/advanced-test':{if(![1,2].includes(data.parallel)||data.confirmUsage!==true)throw new Error('Invalid chat request');if(!models.some(m=>m.slug===data.model))throw new Error('找不到模型');const call=(body,parentId)=>fetch(origin+'/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+host.key,'Content-Type':'application/json','X-LMUGPT-Parent-ID':parentId},body:JSON.stringify(body),signal:AbortSignal.timeout(185000)});const tests=await Promise.all(Array.from({length:data.parallel},()=>toolChain(call,data.model)));return json(res,{...state(requestLocale,data.conversationId),tests});}
        case '/api/history':return json(res,{history:history.list()});
        case '/api/models':await catalog();statusMessage=message('modelsUpdated',requestLocale);break;
        case '/api/login':{const x=begin(origin+'/auth/callback');x.pending.locale=requestLocale;pending.put(x.pending);return json(res,{url:x.url});}
        case '/api/language':prefs.saveLanguage(data.language);requestLocale=resolveLocale(prefs.data.language,data.locale);statusMessage=message('languageSaved',requestLocale);break;
        case '/api/settings':{if(!models.length)await catalog();const m=models.find(m=>m.slug===data.model);if(!m)throw new Error('找不到模型');prefs.save(m,data.preference);statusMessage=message('settingsSaved',requestLocale);break;}
        case '/api/sync':await catalog();statusMessage=message('modelsSynced',requestLocale,{count:sync(requestLocale)});break;
        case '/api/test':{if(!models.length)await catalog();const model=data.model||prefs.data.selectedModel||models.find(m=>m.slug.includes('luna'))?.slug;if(!model)throw new Error('請選擇模型');const result=await runChat({model,messages:[{role:'user',content:'Reply exactly: BRIDGE_OK'}],stream:false},res,{probe:true,locale:requestLocale});return json(res,{...state(requestLocale,data.conversationId),...result});}
        default:return json(res,{error:message('notFound',requestLocale)},404);
      }return json(res,{...state(requestLocale,data.conversationId),message:statusMessage});
    }
    if(req.method==='GET'&&url.pathname==='/v1/models'){if(!models.length)await catalog();return json(res,{object:'list',data:models.map(m=>({id:m.slug,object:'model',owned_by:'chatgpt-plan'}))});}
    if(req.method==='POST'&&url.pathname==='/v1/chat/completions')return await runChat(JSON.parse(await read(req)),res,{scope:resolveScope(req.headers['x-lmugpt-conversation-id'],req.headers['x-lmugpt-project-id']),parentId:/^[a-f0-9-]{36}$/.test(req.headers['x-lmugpt-parent-id']||'')?req.headers['x-lmugpt-parent-id']:null});
    json(res,{error:message('notFound',requestLocale)},404);
  }catch(e){const info=e.publicInfo?{...localizeErrorInfo(e.publicInfo,requestLocale),...upstreamMetadata(e.publicInfo),requestId:e.publicInfo.requestId}:requestErrorInfo(e,{locale:requestLocale});if(res.destroyed)return;if(res.headersSent){res.write('data: '+JSON.stringify({error:{message:info.error,code:info.errorCode,...upstreamMetadata(info),...(info.requestId?{requestId:info.requestId}:{})}})+'\n\n');res.end();}else json(res,info,e.httpStatus||400);}
});
server.requestTimeout=200000;
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)server.listen(port,'127.0.0.1',()=>console.log(`Bridge ${version} ready: ${origin}`));
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'橋接已在執行，或連接埠被其他程式占用':e.message);process.exitCode=1;});
