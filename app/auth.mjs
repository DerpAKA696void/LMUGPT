import {authError,verifyIdentity} from './auth-flow.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {statePath} from './platform.mjs';
import {credentialStore} from './credentials.mjs';
export const stateDir=statePath();
fs.mkdirSync(stateDir,{recursive:true,mode:0o700});
const hostFile=path.join(stateDir,'host.json');
function atomic(file,value){fs.writeFileSync(file+'.tmp',value,{mode:0o600});fs.renameSync(file+'.tmp',file);}
export const host=fs.existsSync(hostFile)?JSON.parse(fs.readFileSync(hostFile,'utf8')):{id:'urn:uuid:'+randomUUID(),key:randomBytes(32).toString('hex')};
if(!fs.existsSync(hostFile))atomic(hostFile,JSON.stringify(host));
const credentials=credentialStore(stateDir,host.id);
let saved;
function load(){if(saved===undefined)saved=credentials.load();}
let refreshing;
export function signedIn(){load();return !!saved;}
function save(data){credentials.save(data);saved=data;}
async function exchange(params){
  let r;try{r=await fetch('https://auth.openai.com/api/accounts/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,resource:'https://api.openai.com/v1'}),signal:AbortSignal.timeout(30000)});}catch{throw authError('TOKEN_NETWORK');}
  if(!r.ok){let body;try{body=await r.json();}catch{}throw authError('TOKEN_HTTP',{status:r.status,oauthCode:typeof body?.error==='string'?body.error:body?.error?.code});}
  let t;try{t=await r.json();}catch{throw authError('TOKEN_FORMAT');}
  if(typeof t?.access_token!=='string'||!t.access_token||!Number.isFinite(t.expires_in)||t.expires_in<=0)throw authError('TOKEN_FORMAT');return t;
}
export function begin(redirect){
  load();
  const pending={state:randomBytes(24).toString('base64url'),nonce:randomBytes(24).toString('base64url'),verifier:randomBytes(48).toString('base64url'),redirect,created:Date.now(),client:saved?.client_id,subject:saved?.subject};
  const q=new URLSearchParams({client_id:pending.client||'dynamic_agent_client',ext_agent_host_id:host.id,response_type:'code',redirect_uri:redirect,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',resource:'https://api.openai.com/v1',state:pending.state,nonce:pending.nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(pending.verifier).digest('base64url')});
  if(!pending.client)q.set('agent_name_hint','Let me use GPT');
  return {pending,url:'https://auth.openai.com/api/accounts/authorize?'+q};
}
export async function finish(q,p){
  if(!p||q.get('state')!==p.state)throw authError('STATE_MISSING');
  if(Date.now()-p.created>600000)throw authError('STATE_EXPIRED');
  if(q.has('error'))throw authError('AUTH_DECLINED',{oauthCode:q.get('error')});
  const client=q.get('client_id')||p.client;
  if(!client||client==='dynamic_agent_client'||!q.get('code'))throw authError('CLIENT_MISSING');
  if(p.client&&client!==p.client)throw authError('CLIENT_MISMATCH');
  const t=await exchange({grant_type:'authorization_code',client_id:client,code:q.get('code'),code_verifier:p.verifier,redirect_uri:p.redirect});
  let keys;try{const jr=await fetch('https://auth.openai.com/.well-known/jwks.json',{signal:AbortSignal.timeout(15000)});if(!jr.ok)throw new Error();keys=(await jr.json()).keys;if(!Array.isArray(keys))throw new Error();}catch{throw authError('JWKS_UNAVAILABLE');}
  const claims=verifyIdentity(t.id_token,keys,{client,nonce:p.nonce,subject:p.subject});
  if(typeof t.scope!=='string'||!t.scope.split(' ').includes('chatgpt.tokens.use.direct'))throw new Error('ChatGPT plan usage was not granted');
  save({...t,client_id:client,subject:claims.sub,expires_at:Date.now()+t.expires_in*1000});
}
export async function accessToken(){
  load();
  if(!saved)throw new Error('Please Continue with ChatGPT first');
  if(saved.expires_at>Date.now()+90000)return saved.access_token;
  if(!refreshing)refreshing=(async()=>{const t=await exchange({grant_type:'refresh_token',client_id:saved.client_id,refresh_token:saved.refresh_token});if(t.scope&&!t.scope.split(' ').includes('chatgpt.tokens.use.direct'))throw new Error('Plan permission revoked');save({...saved,...t,expires_at:Date.now()+t.expires_in*1000});})().finally(()=>{refreshing=null;});
  await refreshing;return saved.access_token;
}
