import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {host,stateDir,signedIn,begin,finish,accessToken} from './auth.mjs';
import {translate,sse,mapper} from './protocol.mjs';
import {capabilities,applyPreference,preferenceStore} from './settings.mjs';
const version='0.4.0',root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.BRIDGE_PORT||57334),origin=`http://127.0.0.1:${port}`;
const prefs=preferenceStore(stateDir),catalogFile=path.join(stateDir,'catalog.json'),metricsFile=path.join(stateDir,'last-request.json');
function readCache(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}
let pending,catalogRequest,models=readCache(catalogFile,[]),lastRequest=readCache(metricsFile,null),activeRequests=0;
if(!Array.isArray(models))models=[];
models=models.filter(m=>m&&typeof m.slug==='string'&&m.slug.startsWith('gpt-'));
if(!lastRequest||typeof lastRequest!=='object'||Array.isArray(lastRequest))lastRequest=null;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
function record(value){lastRequest=value;try{fs.writeFileSync(metricsFile+'.tmp',JSON.stringify(value,null,2));fs.renameSync(metricsFile+'.tmp',metricsFile);}catch{console.error('無法保存請求統計；本次結果仍可在面板查看。');}}
async function catalog(){
  if(!catalogRequest)catalogRequest=(async()=>{const r=await fetch('https://api.openai.com/v1/models',{headers:{Authorization:'Bearer '+await accessToken()},signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error('讀取模型失敗（'+r.status+'）');const b=await r.json();if(!Array.isArray(b.models))throw new Error('模型清單格式無法辨識');models=b.models.filter(m=>m?.visibility==='list'&&typeof m.slug==='string'&&m.slug.startsWith('gpt-'));fs.writeFileSync(catalogFile,JSON.stringify(models));return models;})().finally(()=>{catalogRequest=null;});
  return catalogRequest;
}
const publicErrors=new Set(['請先重新讀取帳號模型','請求過大','請先讀取帳號模型','模型設定格式無法辨識','模型清單格式無法辨識','找不到模型','請選擇模型','這個模型不支援所選的思考強度','這個模型不支援所選的速度','模型啟用狀態不正確','串流未完成，請勿將此回覆視為成功']);
export function requestErrorInfo(error,{timedOut=false,cancelled=false}={}){
  const message=String(error?.message||'');
  if(timedOut||error?.name==='TimeoutError')return {error:'請求逾時。請降低思考強度或稍後重試。',errorCode:'TIMEOUT'};
  if(cancelled||error?.name==='AbortError')return {error:'請求已取消或連線中斷。',errorCode:'CANCELLED'};
  if(message==='Please Continue with ChatGPT first')return {error:'請先連接 ChatGPT 帳號，再執行測試。',errorCode:'SIGN_IN_REQUIRED'};
  if(message==='Plan permission revoked'||message==='ChatGPT plan usage was not granted')return {error:'尚未取得 ChatGPT 訂閱使用授權，請重新授權。',errorCode:'AUTHORIZATION_REQUIRED'};
  if(/^(OpenAI token exchange failed \(\d{3}\)|Invalid or expired authorization state|Authorization was declined|Invalid client registration|JWKS unavailable|Invalid ID token (signature|claims))$/.test(message))return {error:'登入授權未完成或已失效，請重新授權。',errorCode:'AUTHORIZATION_FAILED'};
  if(publicErrors.has(message))return {error:message,errorCode:'INVALID_REQUEST'};
  if(/^OpenAI 請求失敗（\d{3}）；請檢查額度、模型與速度權限$/.test(message)||/^讀取模型失敗（\d{3}）$/.test(message))return {error:message,errorCode:'UPSTREAM_REJECTED'};
  if(message==='Inference did not complete')return {error:'服務未完成回覆，請稍後重試。',errorCode:'INCOMPLETE_RESPONSE'};
  if(error instanceof SyntaxError)return {error:'請求或回覆格式無法辨識，請重新整理後重試。',errorCode:'INVALID_FORMAT'};
  return {error:'請求未完成。請檢查連線與授權，稍後再試。',errorCode:'REQUEST_FAILED'};
}
export function responseMetrics(response){
  const count=value=>Number.isFinite(value)&&value>=0?value:null;
  const value=text=>typeof text==='string'&&/^[a-z_]{1,24}$/.test(text)?text:null;
  return {actualTier:value(response?.service_tier),actualEffort:value(response?.reasoning?.effort),inputTokens:count(response?.usage?.input_tokens),outputTokens:count(response?.usage?.output_tokens),reasoningTokens:count(response?.usage?.output_tokens_details?.reasoning_tokens),cachedInputTokens:count(response?.usage?.input_tokens_details?.cached_tokens)};
}
async function inference(body,signal){
  if(!models.length)await catalog();const model=models.find(m=>m.slug===body.model);if(!model)throw new Error('請先重新讀取帳號模型');
  const effective=applyPreference(body,prefs.data.models[body.model],model);const payload=translate(effective);
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+await accessToken(),'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
  if(!r.ok)throw new Error('OpenAI 請求失敗（'+r.status+'）；請檢查額度、模型與速度權限');
  return {response:r,effort:payload.reasoning?.effort||'default',tier:payload.service_tier||'default'};
}
async function read(req){const chunks=[];let size=0;for await(const b of req){size+=b.length;if(size>16*1024*1024)throw new Error('請求過大');chunks.push(b);}return Buffer.concat(chunks).toString('utf8');}
function state(){return {version,signedIn:signedIn(),models:models.map(capabilities),preferences:prefs.data,lastRequest,activeRequests};}
function sync(){
  const enabled=models.filter(m=>prefs.data.models[m.slug]?.enabled!==false);if(!models.length)throw new Error('請先讀取帳號模型');
  const file=path.join(os.homedir(),'.gemini','antigravity','custom_models.json');fs.mkdirSync(path.dirname(file),{recursive:true});
  const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{models:[]};if(!Array.isArray(old.models))throw new Error('模型設定格式無法辨識');
  if(fs.existsSync(file))fs.copyFileSync(file,path.join(stateDir,'custom-models-before-sync.json'));
  const prior=new Map(old.models.map(m=>[m.name,m]));old.models=old.models.filter(m=>!m.name.startsWith('models/chatgpt-plan-'));
  old.models.push(...enabled.slice(0,24).map(m=>{
    const name='models/chatgpt-plan-'+m.slug,previous=prior.get(name),p=prefs.data.models[m.slug];
    return {name,displayName:(m.display_name||m.slug)+' · ChatGPT 訂閱',description:'ChatGPT plan usage through official OAuth',provider:'openai',apiFormat:'openai',apiKey:previous?.apiKey||host.key,encrypted:previous?.encrypted||false,apiUrl:origin+'/v1',externalModelName:m.slug,enabled:true,maxRetries:0,timeout:180000,contextWindow:m.context_window,supportsVision:(m.input_modalities||[]).includes('image'),supportsThinking:true,...(p?.effort?{reasoningEffort:p.effort}:{})};
  }));fs.writeFileSync(file+'.bridge-tmp',JSON.stringify(old,null,2));fs.renameSync(file+'.bridge-tmp',file);return enabled.length;
}
async function runChat(body,res,{probe=false}={}){
  const ctrl=new AbortController();let timedOut=false;res.on('close',()=>ctrl.abort());const timer=setTimeout(()=>{timedOut=true;ctrl.abort();},180000);const start=Date.now();let firstToken=null,metrics=responseMetrics(null),effective;
  activeRequests++;
  try{
    effective=await inference(body,ctrl.signal);const map=mapper(body.model);let text='',calls=[];
    if(body.stream&&!probe)res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
    for await(const e of sse(effective.response.body)){
      if(e.type==='response.completed')metrics=responseMetrics(e.response);
      const c=map.event(e);if(!c)continue;const d=c.choices[0].delta;
      if(firstToken===null&&(d.content||d.tool_calls))firstToken=Date.now()-start;
      if(body.stream&&!probe){if(!res.write('data: '+JSON.stringify(c)+'\n\n'))await once(res,'drain',{signal:ctrl.signal});}
      else{text+=d.content||'';for(const t of d.tool_calls||[]){calls[t.index]??={id:t.id,type:'function',function:{name:t.function.name,arguments:''}};calls[t.index].function.arguments+=t.function.arguments||'';}}
    }
    if(!map.completed)throw new Error('串流未完成，請勿將此回覆視為成功');
    record({model:body.model,effort:effective.effort,requestedTier:effective.tier,...metrics,completed:true,ttftMs:firstToken,durationMs:Date.now()-start,at:new Date().toISOString(),...(probe?{testReply:text}: {})});
    if(probe)return {message:text.trim()==='BRIDGE_OK'?'連線測試通過':'模型已回覆，文字與預期不同'};
    if(body.stream)res.end('data: [DONE]\n\n');else json(res,{id:'chatcmpl-bridge',object:'chat.completion',model:body.model,choices:[{index:0,message:{role:'assistant',content:text,...(calls.length?{tool_calls:calls}:{})},finish_reason:calls.length?'tool_calls':'stop'}]});
  }catch(error){
    const info=requestErrorInfo(error,{timedOut,cancelled:ctrl.signal.aborted});
    record({model:body?.model||null,effort:effective?.effort??null,requestedTier:effective?.tier??null,...metrics,completed:false,ttftMs:firstToken,durationMs:Date.now()-start,at:new Date().toISOString(),...info});
    const safeError=new Error(info.error);safeError.publicInfo=info;throw safeError;
  }finally{activeRequests--;clearTimeout(timer);}
}
const server=http.createServer(async(req,res)=>{
  try{
    if(req.headers.host!==`127.0.0.1:${port}`)return json(res,{error:'Invalid host'},403);
    if(req.headers.origin&&req.headers.origin!==origin)return json(res,{error:'Invalid origin'},403);
    const url=new URL(req.url,origin);
    if(req.method==='GET'&&url.pathname==='/auth/callback'){const p=pending;pending=null;await finish(url.searchParams,p);await catalog();res.writeHead(303,{Location:'/'});return res.end();}
    if(req.method==='GET'&&url.pathname==='/health')return json(res,{service:'antigravity-gpt-subscription-bridge',version,pid:process.pid,signedIn:signedIn(),modelCount:models.length,activeRequests,lastTest:lastRequest});
    if(req.method==='GET'&&url.pathname==='/preload.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('// Browser mode uses the local bridge directly.');}
    if(req.method==='GET'&&['/','/app.js','/styles.css'].includes(url.pathname)){
      const asset=url.pathname==='/'?'index.html':url.pathname.slice(1);let content=fs.readFileSync(path.join(root,'ui',asset),'utf8');if(asset==='index.html')content=content.replace('__CSRF__',host.key);
      res.writeHead(200,{'Content-Type':asset.endsWith('.css')?'text/css':asset.endsWith('.js')?'application/javascript':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'self' https://auth.openai.com; frame-ancestors 'none'; base-uri 'none'"});return res.end(content);
    }
    const authorized=req.headers.authorization==='Bearer '+host.key||req.headers['x-bridge-csrf']===host.key;
    if(!authorized)return json(res,{error:'Unauthorized'},401);
    if(req.method==='POST'&&url.pathname.startsWith('/api/')){
      const data=JSON.parse((await read(req))||'{}');let message='';
      switch(url.pathname){
        case '/api/state':break;
        case '/api/models':await catalog();message='模型清單已更新';break;
        case '/api/login':{const x=begin(origin+'/auth/callback');pending=x.pending;return json(res,{url:x.url});}
        case '/api/settings':{if(!models.length)await catalog();const m=models.find(m=>m.slug===data.model);if(!m)throw new Error('找不到模型');prefs.save(m,data.preference);message='已儲存，從下一次請求生效';break;}
        case '/api/sync':await catalog();message=`已同步 ${sync()} 個模型到 Antigravity`;break;
        case '/api/test':{if(!models.length)await catalog();const model=data.model||prefs.data.selectedModel||models.find(m=>m.slug.includes('luna'))?.slug;if(!model)throw new Error('請選擇模型');const result=await runChat({model,messages:[{role:'user',content:'Reply exactly: BRIDGE_OK'}],stream:false},res,{probe:true});return json(res,{...state(),...result});}
        default:return json(res,{error:'Not found'},404);
      }return json(res,{...state(),message});
    }
    if(req.method==='GET'&&url.pathname==='/v1/models'){if(!models.length)await catalog();return json(res,{object:'list',data:models.map(m=>({id:m.slug,object:'model',owned_by:'chatgpt-plan'}))});}
    if(req.method==='POST'&&url.pathname==='/v1/chat/completions')return await runChat(JSON.parse(await read(req)),res);
    json(res,{error:'Not found'},404);
  }catch(e){const info=e.publicInfo||requestErrorInfo(e);if(res.destroyed)return;if(res.headersSent){res.write('data: '+JSON.stringify({error:{message:info.error,code:info.errorCode}})+'\n\n');res.end();}else json(res,info,400);}
});
server.requestTimeout=200000;
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)server.listen(port,'127.0.0.1',()=>console.log(`Bridge ${version} ready: ${origin}`));
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'橋接已在執行，或連接埠被其他程式占用':e.message);process.exitCode=1;});
