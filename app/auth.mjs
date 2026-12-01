import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomUUID,createHash,createPublicKey,verify} from 'node:crypto';
import {execFileSync} from 'node:child_process';
export const stateDir=path.join(process.env.LOCALAPPDATA||process.cwd(),'AntigravityGptBridge');
fs.mkdirSync(stateDir,{recursive:true});
const tokenFile=path.join(stateDir,'oauth.dpapi');
const hostFile=path.join(stateDir,'host.json');
function atomic(file,value){fs.writeFileSync(file+'.tmp',value,{mode:0o600});fs.renameSync(file+'.tmp',file);}
export const host=fs.existsSync(hostFile)?JSON.parse(fs.readFileSync(hostFile,'utf8')):{id:'urn:uuid:'+randomUUID(),key:randomBytes(32).toString('hex')};
if(!fs.existsSync(hostFile))atomic(hostFile,JSON.stringify(host));
function protect(value,decode=false){
  if(process.platform!=='win32')throw new Error('This build requires Windows DPAPI');
  const cmd="Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); "+(decode?"$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Text.Encoding]::UTF8.GetString($b))":"$b=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($s),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($b))");
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{input:value,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe']});
}
let saved=fs.existsSync(tokenFile)?JSON.parse(protect(fs.readFileSync(tokenFile,'utf8'),true)):null;
let refreshing;
export function signedIn(){return !!saved;}
function save(data){atomic(tokenFile,protect(JSON.stringify(data)));saved=data;}
async function exchange(params){
  const r=await fetch('https://auth.openai.com/api/accounts/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,resource:'https://api.openai.com/v1'}),signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw new Error('OpenAI token exchange failed ('+r.status+')');
  return r.json();
}
export function begin(redirect){
  const pending={state:randomBytes(24).toString('base64url'),nonce:randomBytes(24).toString('base64url'),verifier:randomBytes(48).toString('base64url'),redirect,created:Date.now(),client:saved?.client_id,subject:saved?.subject};
  const q=new URLSearchParams({client_id:pending.client||'dynamic_agent_client',ext_agent_host_id:host.id,response_type:'code',redirect_uri:redirect,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',resource:'https://api.openai.com/v1',state:pending.state,nonce:pending.nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(pending.verifier).digest('base64url')});
  if(!pending.client)q.set('agent_name_hint','Antigravity GPT Subscription Bridge');
  return {pending,url:'https://auth.openai.com/api/accounts/authorize?'+q};
}
export async function finish(q,p){
  if(!p||Date.now()-p.created>600000||q.get('state')!==p.state)throw new Error('Invalid or expired authorization state');
  if(q.has('error'))throw new Error('Authorization was declined');
  const client=q.get('client_id')||p.client;
  if(!client||client==='dynamic_agent_client'||(p.client&&client!==p.client)||!q.get('code'))throw new Error('Invalid client registration');
  const t=await exchange({grant_type:'authorization_code',client_id:client,code:q.get('code'),code_verifier:p.verifier,redirect_uri:p.redirect});
  const [h,b,s]=t.id_token.split('.');const header=JSON.parse(Buffer.from(h,'base64url'));const claims=JSON.parse(Buffer.from(b,'base64url'));
  const jr=await fetch('https://auth.openai.com/.well-known/jwks.json',{signal:AbortSignal.timeout(15000)});if(!jr.ok)throw new Error('JWKS unavailable');
  const key=(await jr.json()).keys.find(k=>k.kid===header.kid&&k.kty==='RSA');
  if(header.alg!=='RS256'||!key||!verify('RSA-SHA256',Buffer.from(h+'.'+b),createPublicKey({key,format:'jwk'}),Buffer.from(s,'base64url')))throw new Error('Invalid ID token signature');
  if(claims.iss!=='https://auth.openai.com'||![claims.aud].flat().includes(client)||claims.exp<Date.now()/1000||claims.nonce!==p.nonce||!claims.sub||(p.subject&&claims.sub!==p.subject))throw new Error('Invalid ID token claims');
  if(!t.scope?.split(' ').includes('chatgpt.tokens.use.direct'))throw new Error('ChatGPT plan usage was not granted');
  save({...t,client_id:client,subject:claims.sub,expires_at:Date.now()+t.expires_in*1000});
}
export async function accessToken(){
  if(!saved)throw new Error('Please Continue with ChatGPT first');
  if(saved.expires_at>Date.now()+90000)return saved.access_token;
  if(!refreshing)refreshing=(async()=>{const t=await exchange({grant_type:'refresh_token',client_id:saved.client_id,refresh_token:saved.refresh_token});if(t.scope&&!t.scope.split(' ').includes('chatgpt.tokens.use.direct'))throw new Error('Plan permission revoked');save({...saved,...t,expires_at:Date.now()+t.expires_in*1000});})().finally(()=>{refreshing=null;});
  await refreshing;return saved.access_token;
}
