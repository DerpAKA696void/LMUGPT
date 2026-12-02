import {createPublicKey,verify,randomBytes,createHash} from 'node:crypto';
const hints={
 STATE_MISSING:['請從面板重新開始登入；服務重啟或舊分頁可能使這次登入失效。','Start sign-in again from the panel. A restart or an old tab may have invalidated this attempt.','请从面板重新开始登录；服务重启或旧标签页可能使此次登录失效。'],
 STATE_EXPIRED:['這次登入已超過 10 分鐘，請重新開始。','This sign-in attempt exceeded 10 minutes. Start again.','本次登录已超过 10 分钟，请重新开始。'],
 AUTH_DECLINED:['授權未獲同意，請在 OpenAI 頁面確認帳號與授權。','Authorization was not granted. Check the account and consent on the OpenAI page.','授权未获同意，请在 OpenAI 页面确认账号和授权。'],
 CLIENT_MISSING:['登入回傳缺少有效的應用程式識別，請重新登入。','The callback did not provide a valid application registration. Start again.','登录返回缺少有效的应用标识，请重新登录。'],
 CLIENT_MISMATCH:['登入回傳與這次註冊不符，請重新登入。','The callback registration does not match this attempt. Start again.','登录返回与本次注册不符，请重新登录。'],
 TOKEN_HTTP:['OpenAI 拒絕換取登入授權；請提供下方原因代碼與 HTTP 狀態。','OpenAI rejected the token exchange. Share only the reason code and HTTP status below.','OpenAI 拒绝换取登录授权；请提供下方原因代码和 HTTP 状态。'],
 TOKEN_RETRY_EXHAUSTED:['已保留應用程式識別並重新取得授權碼，但 OpenAI 仍拒絕交換。未保存這次授權；請回報此原因代碼。','A fresh authorization code using the retained application registration was also rejected. Authorization was not saved. Report this reason code.','已保留应用标识并重新获取授权码，但 OpenAI 仍拒绝交换。未保存本次授权；请反馈此原因代码。'],
 TOKEN_NETWORK:['無法連線至 OpenAI 授權服務，請檢查網路後重試。','The OpenAI token service could not be reached. Check connectivity and retry.','无法连接 OpenAI 授权服务，请检查网络后重试。'],
 TOKEN_FORMAT:['OpenAI 的登入回覆缺少必要欄位。','The token response is missing required fields.','OpenAI 的登录回复缺少必要字段。'],
 JWKS_UNAVAILABLE:['無法取得 OpenAI 的登入驗證金鑰，請檢查網路後重試。','OpenAI verification keys could not be retrieved. Check connectivity and retry.','无法获取 OpenAI 登录验证密钥，请检查网络后重试。'],
 SIGNATURE_INVALID:['登入憑證簽章未通過驗證，沒有保存這次授權。','The identity signature could not be verified. Authorization was not saved.','登录凭证签名未通过验证，没有保存本次授权。'],
 CLAIMS_INVALID:['登入憑證內容未通過驗證，請重新登入。','Identity claims did not validate. Start sign-in again.','登录凭证内容未通过验证，请重新登录。'],
 TOKEN_EXPIRED:['登入憑證已過期；請確認電腦日期與時間正確，再重新登入。','The identity token is expired. Check the computer date and time, then sign in again.','登录凭证已过期；请确认电脑日期和时间正确，再重新登录。']
};
const oauthCodes=new Set(['invalid_grant','invalid_client','invalid_request','access_denied','unauthorized_client','temporarily_unavailable','server_error','invalid_scope']);
export function authError(reason,metadata={}){const e=new Error('Authorization failed');e.authReason=Object.hasOwn(hints,reason)?reason:'CLAIMS_INVALID';if(Number.isInteger(metadata.status)&&metadata.status>=100&&metadata.status<=599)e.authStatus=metadata.status;if(oauthCodes.has(metadata.oauthCode))e.oauthCode=metadata.oauthCode;return e;}
export function authPublic(error,locale='en'){
 if(!Object.hasOwn(hints,error?.authReason))return null;
 const reason=error.authReason,status=Number.isInteger(error.authStatus)&&error.authStatus>=100&&error.authStatus<=599?error.authStatus:undefined,oauth=oauthCodes.has(error.oauthCode)?error.oauthCode:undefined;
 const suffix=[reason,status?String(status):null,oauth].filter(Boolean).join(' / ');
 return {error:hints[reason][locale==='zh-TW'?0:locale==='zh-CN'?2:1]+' ['+suffix+']',errorCode:'AUTHORIZATION_FAILED',authReason:reason,...(status?{upstreamStatus:status}:{}),...(oauth?{oauthCode:oauth}:{})};
}
export function attemptStore({now=Date.now,ttl=600000,max=8}={}){
 const pending=new Map();
 return {put(attempt){for(const [key,value] of pending)if(now()-value.created>ttl)pending.delete(key);while(pending.size>=max)pending.delete(pending.keys().next().value);pending.set(attempt.state,attempt);},take(state){const attempt=pending.get(state);if(!attempt)throw authError('STATE_MISSING');pending.delete(state);if(now()-attempt.created>ttl)throw authError('STATE_EXPIRED');return attempt;},get size(){return pending.size;}};
}
export function authorizationAttempt({hostId,redirect,client,subject,locale,recoveryCount=0}){
 const pending={state:randomBytes(24).toString('base64url'),nonce:randomBytes(24).toString('base64url'),verifier:randomBytes(48).toString('base64url'),redirect,created:Date.now(),client,subject,locale,recoveryCount};
 const query=new URLSearchParams({client_id:client||'dynamic_agent_client',ext_agent_host_id:hostId,response_type:'code',redirect_uri:redirect,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',resource:'https://api.openai.com/v1',state:pending.state,nonce:pending.nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(pending.verifier).digest('base64url')});
 if(!client)query.set('agent_name_hint','Let me use GPT');
 return {pending,url:'https://auth.openai.com/api/accounts/authorize?'+query};
}
export function recoverAuthorization(error,query,pending,hostId){
 if(error?.authReason!=='TOKEN_HTTP'||error.authStatus!==400||error.oauthCode!=='invalid_grant')return null;
 if(!pending||query.get('state')!==pending.state||Date.now()-pending.created>600000||query.has('error')||!query.get('code'))return null;
 const client=query.get('client_id')||pending.client;
 if(!client||client==='dynamic_agent_client'||(pending.client&&client!==pending.client))return null;
 if((pending.recoveryCount||0)>=1)throw authError('TOKEN_RETRY_EXHAUSTED',{status:400,oauthCode:'invalid_grant'});
 // Retain only the registration/selected-account binding, never the failed code or old PKCE material.
 return authorizationAttempt({hostId,redirect:pending.redirect,client,subject:pending.subject,locale:pending.locale,recoveryCount:1});
}
export function validateClaims(claims,{client,nonce,subject,now=Date.now()}){
 if(!claims||typeof claims!=='object')throw authError('TOKEN_FORMAT');
 if(!Number.isFinite(claims.exp)||claims.exp<=now/1000)throw authError('TOKEN_EXPIRED');
 if(claims.iss!=='https://auth.openai.com'||![claims.aud].flat().includes(client)||claims.nonce!==nonce||typeof claims.sub!=='string'||!claims.sub||(subject&&claims.sub!==subject))throw authError('CLAIMS_INVALID');
}
export function verifyIdentity(token,keys,context){
 if(typeof token!=='string'||token.split('.').length!==3)throw authError('TOKEN_FORMAT');
 const [h,b,s]=token.split('.');let header,claims;try{header=JSON.parse(Buffer.from(h,'base64url'));claims=JSON.parse(Buffer.from(b,'base64url'));}catch{throw authError('TOKEN_FORMAT');}
 const key=Array.isArray(keys)?keys.find(k=>k?.kid===header?.kid&&k?.kty==='RSA'):null;
 let verified=false;try{verified=header?.alg==='RS256'&&!!key&&verify('RSA-SHA256',Buffer.from(h+'.'+b),createPublicKey({key,format:'jwk'}),Buffer.from(s,'base64url'));}catch{}
 if(!verified)throw authError('SIGNATURE_INVALID');validateClaims(claims,context);return claims;
}
