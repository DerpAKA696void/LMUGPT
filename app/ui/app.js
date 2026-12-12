import {usagePreview} from './usage.js';
import {resolveLocale,translate,helpContent,createStaticTranslator} from './i18n.js';
const $=id=>document.getElementById(id),browserLanguages=()=>navigator.languages?.length?navigator.languages:[navigator.language||'en'];
let language='auto',locale=resolveLocale('auto',browserLanguages());
const t=(key,values)=>translate(locale,key,values),number=(n,options)=>new Intl.NumberFormat(locale,options).format(n);
const effortKeys={none:'無',minimal:'最少',low:'低',medium:'中',high:'高',xhigh:'極高',max:'最高',ultra:'超高',persistent:'持續',default:'模型預設'};
const effortLabel=value=>effortKeys[value]?t(effortKeys[value]):value||t('模型預設');
let data={signedIn:false,models:[],preferences:{models:{},language:'auto'},activeRequests:0,lastRequest:null},selected='',busy='',online=false,initialized=false,epoch=0,pendingAuto=false,currentHelp='';
const drafts=new Map(),translateStatic=createStaticTranslator(document);
let noticeRecord=null;
function text(id,value){$(id).textContent=value??'';}
function node(tag,content,cls){const n=document.createElement(tag);if(content!=null)n.textContent=content;if(cls)n.className=cls;return n;}
function model(){return data.models.find(m=>m.id===selected);}
function saved(id=selected){return {effort:'',tier:'default',enabled:true,...data.preferences.models[id]};}
function pref(id=selected){return drafts.get(id)||saved(id);}
function isDirty(id=selected){return drafts.has(id);}
function invalidPreference(id=selected,value=pref(id)){
 const m=data.models.find(m=>m.id===id);if(!m)return [];
 return [...(value.effort&&!m.efforts.includes(value.effort)?['effort']:[]),...(!m.tiers.some(t=>t.id===value.tier)?['tier']:[])];
}
function preferenceCopy(){return locale==='en'?{invalid:'Choose again',message:'The refreshed model list no longer supports a saved setting. Choose a supported value or use the model default, then save. Your saved settings have not been changed.',defaults:'Use model default',effort:'Choose reasoning effort again',tier:'Choose service speed again',save:'Resolve unsupported settings before saving.',saved:'Saved setting needs attention'}:locale==='zh-CN'?{invalid:'重新选择',message:'更新后的模型列表不再支持已保存的设置。请重新选择或使用模型默认值，再保存；原设置尚未更改。',defaults:'使用模型默认值',effort:'重新选择思考强度',tier:'重新选择服务速度',save:'请先修正不受支持的设置，再保存。',saved:'已保存的设置需要修正'}:{invalid:'重新選擇',message:'更新後的模型清單不再支援已儲存的設定。請重新選擇或使用模型預設，再儲存；原設定尚未更改。',defaults:'使用模型預設',effort:'重新選擇思考強度',tier:'重新選擇服務速度',save:'請先修正不受支援的設定，再儲存。',saved:'已儲存的設定需要修正'};}
function renderPreferenceRecovery(){
 const fields=invalidPreference(),copy=preferenceCopy();let host=$('preferenceRecovery');
 if(!host){host=node('section',null,'card preferences');host.id='preferenceRecovery';host.setAttribute('role','alert');$('controls').prepend(host);}host.hidden=!fields.length;host.replaceChildren();if(!fields.length)return;
 host.append(node('h2',copy.invalid),node('p',copy.message,'field-hint'));
 const m=model(),p=pref();for(const field of fields){const label=node('label',null,'usage-plan'),select=node('select');select.setAttribute('aria-label',copy[field]);select.id='recover-'+field;select.disabled=!!busy;
 const placeholder=node('option',copy.invalid+' · '+String(p[field]));placeholder.value='__choose__';placeholder.disabled=true;select.append(placeholder);
 const choices=field==='effort'?[['',copy.defaults],...m.efforts.map(x=>[x,effortLabel(x)])]:m.tiers.map(x=>[x.id,x.name]);for(const [value,name]of choices){const option=node('option',name);option.value=value;select.append(option);}select.value='__choose__';select.onchange=()=>change({[field]:select.value});label.append(node('span',copy[field]),select);host.append(label);}
 const reset=node('button',copy.defaults,'secondary-button');reset.type='button';reset.id='recover-default';reset.disabled=!!busy;reset.onclick=()=>change(Object.fromEntries(fields.map(field=>[field,field==='effort'?'':'default'])));host.append(reset);
}

function change(patch){const next={...pref(),...patch},old=saved();if(['effort','tier','enabled'].some(k=>next[k]!==old[k]))drafts.set(selected,next);else drafts.delete(selected);renderPrefs();renderList();renderActions();renderUsage();}
function notice(message='',kind=''){noticeRecord=null;text('noticeText',message);$('notice').hidden=!message;$('notice').className='notice'+(kind?' '+kind:'');}
function noticeKey(key,kind='',values={}){notice(t(key,values),kind);noticeRecord={key,kind,values};}
function applyLocale(next){locale=next;translateStatic(locale);renderLanguageHint();if(noticeRecord){const r=noticeRecord;noticeKey(r.key,r.kind,r.values);}if($('helpDialog').open&&currentHelp)renderHelp(currentHelp);}
function renderLanguageHint(){}
let nativeContextReceived=false,nativeConversation=null;
function hostConversation(){
 if(nativeContextReceived)return nativeConversation;
 const value=new URLSearchParams(location.search).get('conversationId')||window.sidecar?.conversationId;
 return typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null;
}
async function api(action,payload={}){
 const fetcher=window.sidecar?.fetch?window.sidecar.fetch.bind(window.sidecar):window.fetch.bind(window);
 const csrf=document.querySelector('meta[name="bridge-csrf"]').content,headers={'Content-Type':'application/json'};
 if(csrf&&csrf!=='__CSRF__')headers['X-Bridge-CSRF']=csrf;
 let response,result;try{response=await fetcher('/api/'+action,{method:'POST',headers,body:JSON.stringify({locale,conversationId:hostConversation(),...payload})});result=await response.json();}catch{throw new Error(t('連線失敗，請稍後重試。'));}
 if(!response.ok||result.error)throw new Error(result.error||t('服務無法完成請求'));return result;
}
function choose(id){if(busy||!data.models.some(m=>m.id===id))return;selected=id;render();}
function renderList(){
 const query=$('search').value.trim().toLowerCase(),list=$('modelList'),scroll=list.scrollTop;list.replaceChildren();
 const matches=data.models.filter(m=>[m.name,m.id,m.description,m.guide?.summary,...(m.guide?.scenarios||[])].join(' ').toLowerCase().includes(query));
 for(const m of matches){const b=node('button',null,'model-option'+(m.id===selected?' active':''));b.type='button';b.setAttribute('aria-pressed',String(m.id===selected));b.disabled=!!busy;
 const info=node('span');info.append(node('strong',m.name),node('small',m.guide?.category||m.id));b.append(info,node('span',invalidPreference(m.id).length?preferenceCopy().invalid:isDirty(m.id)?t('未儲存'):m.id===selected?'✓':pref(m.id).enabled?'':t('隱藏'),'model-check'));b.onclick=()=>choose(m.id);list.append(b);}
 if(!matches.length)list.append(node('p',t(data.models.length?'找不到符合的模型，試試名稱或用途。':initialized?'尚無模型。連接 ChatGPT 後更新清單。':'正在讀取模型…'),'empty'));list.scrollTop=scroll;
 $('modelSelect').replaceChildren(...data.models.map(m=>{const o=node('option',m.name+(invalidPreference(m.id).length?' · '+preferenceCopy().invalid:isDirty(m.id)?' · '+t('未儲存'):''));o.value=m.id;return o;}));$('modelSelect').value=selected;$('modelSelect').disabled=!!busy||!data.models.length;
 text('count',number(data.models.length));text('enabledCount',t('{count} 個模型已啟用',{count:number(data.models.filter(m=>saved(m.id).enabled).length)}));
}
function renderPrefs(){
 const m=model();$('controls').hidden=!m;$('modelEmpty').hidden=!!m;if(!m)return;const p=pref(),g=m.guide||{},invalid=invalidPreference();renderPreferenceRecovery();
 text('modelName',m.name);text('modelId',m.id);text('modelCategory',g.category||t('GPT 模型'));text('contextSize',m.contextWindow?t('{count}K 上下文',{count:number(Math.round(m.contextWindow/1000))}):'');$('contextSize').hidden=!m.contextWindow;
 text('modelDescription',g.summary||m.description||t('此模型尚未提供定位說明。'));text('modelAdvice',g.effortTip||m.advice||t('先使用可驗證的小任務確認效果。'));text('promptTip',g.promptTip||t('請說明你的目標、限制與驗收條件。'));text('sourceNote',g.sourceLabel||t('定位來自帳號清單，選用建議由 LMUGPT 整理。'));
 $('scenarios').replaceChildren(...(g.scenarios||[]).map(x=>node('span',x,'chip')));
 const value=p.effort||m.defaultEffort,index=m.efforts.indexOf(value);text('effortName',invalid.includes('effort')?preferenceCopy().invalid+' · '+effortLabel(value):p.effort?effortLabel(value):t('{level} · 預設',{level:effortLabel(value)}));
 $('effort').max=Math.max(0,m.efforts.length-1);$('effort').value=Math.max(0,index);$('effort').setAttribute('aria-valuetext',effortLabel(value));$('effort').disabled=!!busy||!m.efforts.length||invalid.includes('effort');$('effort').setAttribute('aria-invalid',String(invalid.includes('effort')));
 $('effortTicks').replaceChildren(...m.efforts.map(x=>node('span',effortLabel(x),x===value?'selected':'')));
 const tip=['none','minimal','low'].includes(value)?'適合快速問答與範圍明確的任務。':value==='medium'?'適合一般除錯與需要核對條件的任務。':'適合多重約束與難題，可能需要更久。';text('effortTip',invalid.includes('effort')?preferenceCopy().effort:t(m.efforts.length?tip:'此模型未提供可調整的思考級別。'));
 $('enabled').checked=p.enabled;$('enabled').disabled=!!busy;$('reset').disabled=!!busy||!p.effort;
 $('tiers').replaceChildren();for(const tier of m.tiers){const b=node('button',null,'tier'+(p.tier===tier.id?' active':''));b.type='button';b.setAttribute('aria-pressed',String(p.tier===tier.id));b.disabled=!!busy;const desc=node('span');desc.append(node('strong',t(tier.id==='priority'?'快速':'標準')),node('small',t(tier.id==='priority'?'需服務支援 · 用量可能增加':'預設服務層級')));b.append(desc,node('span',null,'tier-check'));b.onclick=()=>change({tier:tier.id});$('tiers').append(b);}
 text('speedNote',t(m.tiers.length===1?'帳號清單目前僅提供標準服務。':p.tier==='priority'?'已選擇請求快速服務；是否生效，請查看服務實際回報。':'標準服務適合日常使用。需要加速時，可依帳號權限選擇快速。'));
}
function renderActions(){
 const m=model(),dirty=isDirty(),blocked=!!busy||!online||!data.signedIn||!m;
 text('saveState',t(dirty?'有尚未儲存的變更':'設定已儲存'));text('saveHint',t(dirty?'僅儲存目前模型；切換模型會保留其他草稿。':'下一次此模型請求會使用已儲存的設定。'));document.querySelector('.savebar').classList.toggle('dirty',dirty);
 if(invalidPreference().length){text('saveState',preferenceCopy().saved);text('saveHint',preferenceCopy().save);}
 $('save').disabled=blocked||!dirty||invalidPreference().length>0;$('discard').disabled=!!busy||!dirty;text('save',t(busy==='settings'?'儲存中…':'儲存設定'));
 for(const id of ['sync','mobileSync']){$(id).disabled=blocked;text(id,t(busy==='sync'?'同步中…':'同步原生模型選單'));}
 for(const id of ['refresh','mobileRefresh'])$(id).disabled=!!busy;
 $('test').disabled=blocked||data.activeRequests>0||invalidPreference(selected,saved()).length>0;text('test',t(busy==='test'?'正在測試…':'測試連線'));text('testModel',m?.name||t('目前模型'));$('login').disabled=!!busy;
}
function renderActivity(){
 renderDiagnostics();renderUsage();
 const r=data.lastRequest,sec=v=>v==null?'—':number(v/1000,{minimumFractionDigits:2,maximumFractionDigits:2})+' '+t('秒');text('ttft',sec(r?.ttftMs));text('duration',sec(r?.durationMs));text('tokens',r?.outputTokens==null?'—':number(r.outputTokens));
 text('activityStatus',data.activeRequests>0?t('處理 {count} 個請求',{count:number(data.activeRequests)}):t('待命'));text('resultStatus',t(r?r.completed?'已完成':'未完成':'尚無紀錄'));$('resultStatus').classList.toggle('good',!!r?.completed);
 text('requestModel',r?(data.models.find(m=>m.id===r.model)?.name||r.model):t('尚未發出請求'));text('requestEffort',r?effortLabel(r.effort):'—');text('actualEffort',r?(r.actualEffort?effortLabel(r.actualEffort):t('服務未回報')):'—');
 let tier='—';if(r){tier=r.actualTier?(r.actualTier==='priority'?t('快速'):r.actualTier==='default'?t('標準'):r.actualTier):t('服務未回報');if(r.requestedTier==='priority')tier+=t(' · 已請求快速');}text('resultTier',tier);text('requestTime',r?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'medium'}).format(new Date(r.at)):'—');
 const notes=[];if(r&&!r.completed)notes.push(r.error||t('請求未完成，請重新測試或檢查連線。'));if(r?.requestedTier==='priority'&&r.actualTier&&r.actualTier!=='priority')notes.push(t('快速請求未生效，本次使用服務回報的層級。'));if(r?.testReply)notes.push(t('測試回覆：{reply}',{reply:r.testReply}));text('resultDetail',notes.join(' '));
}
function render(){
 text('connection',t(!initialized?'正在連線':!online?'連線中斷':data.signedIn?'ChatGPT 已授權':'尚未授權'));$('connection').classList.toggle('offline',!online||!data.signedIn);text('version','v'+(data.version||'0.5.0')+' · Windows');
 if(!data.signedIn&&initialized)$('accountBanner').hidden=false;
 text('accountTitle',t(data.signedIn?'管理 ChatGPT 授權':'連接你的 ChatGPT 訂閱'));text('accountHint',t(data.signedIn?'重新登入後請更新模型清單。':'使用自己的帳號授權，開始選擇模型。'));text('login',t(data.signedIn?'重新授權':'連接 ChatGPT'));
 if(!model())selected=data.models.find(m=>m.id===data.preferences.selectedModel)?.id||data.models[0]?.id||'';
 renderList();renderPrefs();renderActivity();renderActions();
}
function finishBusy(){busy='';render();if(pendingAuto){pendingAuto=false;if(language==='auto')void setLanguage('auto');}}
async function run(action,payload={}){
 if(busy)return;busy=action;epoch++;render();noticeKey(action==='test'?'正在等待模型回覆，請稍候…':'正在處理…','pending');
 try{const result=await api(action,payload);online=true;if(result.models){data=result;if(action==='settings')drafts.delete(payload.model);}notice(result.message||t('已完成'));return result;}
 catch(e){notice(e.message||t('連線失敗，請稍後重試。'),'error');}
 finally{finishBusy();}
}
async function setLanguage(choice){
 if(busy){if(choice==='auto')pendingAuto=true;return;}
 const target=resolveLocale(choice,browserLanguages());busy='language';epoch++;renderActions();
 try{const result=await api('language',{language:choice,locale:target});data=result;online=true;language=result.preferences?.language||choice;applyLocale(result.locale||target);render();noticeKey('語言已更新，未儲存的模型設定仍保留。');}
 catch(e){notice(e.message||t('連線失敗，請稍後重試。'),'error');}
 finally{finishBusy();}
}
function synchronize(){if(drafts.size)return noticeKey('還有 {count} 個模型的設定未儲存。請先儲存或復原，再同步。','error',{count:number(drafts.size)});run('sync');}
function showView(view){for(const name of ['models','activity']){$('view-'+name).hidden=name!==view;const b=$('tab-'+name);b.classList.toggle('active',name===view);b.setAttribute('aria-selected',String(name===view));if(name===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}renderActivity();}
function renderHelp(key){const [title,...paragraphs]=(helpContent[locale]||helpContent.en)[key]||helpContent.en.quickstart;text('helpTitle',title);$('helpBody').replaceChildren(...paragraphs.map(value=>node('p',value)));if(key==='subscription'){const button=node('button',t('管理登入'),'secondary-button');button.type='button';button.onclick=()=>{$('helpDialog').close();$('accountBanner').hidden=false;$('login').focus();};$('helpBody').append(button);}}
function showHelp(key){currentHelp=key;renderHelp(key);if(!$('helpDialog').open)$('helpDialog').showModal();}
document.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>showHelp(b.dataset.help));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));
$('closeHelp').onclick=$('helpDone').onclick=()=>$('helpDialog').close();$('helpDialog').onclose=()=>{currentHelp='';};$('helpDialog').onclick=e=>{if(e.target===$('helpDialog')){const r=$('helpDialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('helpDialog').close();}};
$('dismissNotice').onclick=()=>notice();$('search').oninput=renderList;$('modelSelect').onchange=e=>choose(e.target.value);
$('effort').oninput=()=>{const m=model();if(m)change({effort:m.efforts[Number($('effort').value)]});};$('reset').onclick=()=>change({effort:''});$('enabled').onchange=e=>change({enabled:e.target.checked});
$('discard').onclick=()=>{drafts.delete(selected);render();noticeKey('已復原目前模型的未儲存變更。');};$('save').onclick=()=>run('settings',{model:selected,preference:{...pref()}});
$('refresh').onclick=$('mobileRefresh').onclick=()=>run('models');$('sync').onclick=$('mobileSync').onclick=synchronize;
$('test').onclick=()=>{if(isDirty())return noticeKey('目前模型有未儲存變更，請先回「模型與設定」儲存或復原。','error');run('test',{model:selected});};
$('login').onclick=async()=>{if(busy)return;try{const b=await api('login');const a=$('loginLink');a.href=b.url;a.hidden=false;a.click();noticeKey('請在 OpenAI 頁面完成登入，回來後按更新模型。');}catch(e){notice(e.message,'error');}};
window.addEventListener('beforeunload',e=>{if(drafts.size){e.preventDefault();e.returnValue='';}});
window.addEventListener('languagechange',()=>{if(language==='auto')void setLanguage('auto');});
async function refreshState(){
 let next=await api('state');const choice='auto',resolved=resolveLocale(choice,browserLanguages());
 if(next.preferences?.language!=='auto')next=await api('language',{language:'auto',locale:resolved});
 if(resolved!==locale||next.locale&&next.locale!==resolved)next=await api('state',{locale:resolved});
 return {next,choice,resolved:next.locale||resolved};
}
async function boot(){try{const result=await refreshState();data=result.next;language=result.choice;applyLocale(result.resolved);online=true;initialized=true;render();if(data.signedIn&&!data.models.length)await run('models');}catch{initialized=true;online=false;render();noticeKey('無法連接本機服務。請使用 LMUGPT 捷徑啟動，或重新開啟 Antigravity。','error');}}

setInterval(async()=>{if(busy||!initialized)return;const started=epoch;try{const result=await refreshState();if(started!==epoch)return;const next=result.next,changed=!online||result.resolved!==locale||result.choice!==language||next.signedIn!==data.signedIn||JSON.stringify(next.models)!==JSON.stringify(data.models)||JSON.stringify(next.preferences)!==JSON.stringify(data.preferences);data=next;online=true;language=result.choice;if(result.resolved!==locale)applyLocale(result.resolved);else{renderLanguageHint();}if(changed)render();else{renderActivity();renderActions();renderUsage();text('connection',t(data.signedIn?'ChatGPT 已授權':'尚未授權'));$('connection').classList.toggle('offline',!data.signedIn);}}catch{if(started!==epoch)return;online=false;text('connection',t('連線中斷'));$('connection').classList.add('offline');renderActions();}},10000);

function diagnosticLabels(){return locale==='en'?['Request history (last 200)','All','Export diagnostics','Advanced tool-chain test','Single chain (2 requests)','Two parallel chains (up to 4 requests)','Run advanced test','This uses your subscription allowance: stream → tool call → local echo result → final reply.','Effective routing settings','Not synchronized']:locale==='zh-CN'?['请求历史（最近 200 笔）','全部','导出诊断','进阶工具链测试','单链路（2 次请求）','双并行（最多 4 次请求）','开始进阶测试','会使用订阅额度：流式 → 工具调用 → 本机回显结果 → 最终回复。','有效路由设置','尚未同步']:['請求歷史（最近 200 筆）','全部','匯出診斷','進階工具鏈測試','單鏈路（2 次請求）','雙並行（最多 4 次請求）','開始進階測試','會使用訂閱額度：串流 → 工具呼叫 → 本機回傳結果 → 最終回覆。','有效路由設定','尚未同步'];}
let diagnosticFilter='all',advancedRunning=false;
function renderDiagnostics(){
 const l=diagnosticLabels();let host=$('diagnostics');if(!host){host=node('section',null,'card activity-card');host.id='diagnostics';$('view-activity').append(host);}host.replaceChildren(node('h2',l[0]));
 const select=node('select');select.setAttribute('aria-label',l[0]);for(const value of ['all','failed','502','503','504']){const o=node('option',value==='all'?l[1]:value);o.value=value;select.append(o);}select.value=diagnosticFilter;select.onchange=()=>{diagnosticFilter=select.value;renderDiagnostics();};host.append(select);
 const exportButton=node('button',l[2],'secondary-button');exportButton.onclick=async()=>{try{const result=await api('history');const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='LMUGPT-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){notice(e.message,'error');}};host.append(exportButton);
 const list=node('div');for(const row of [...(data.history||[])].reverse().filter(r=>diagnosticFilter==='all'||diagnosticFilter==='failed'&&!r.completed||String(r.outcomeStatus||r.httpStatus)===diagnosticFilter||String(r.upstreamStatus)===diagnosticFilter)){
 const details=node('details'),summary=node('summary',`${row.at} · ${row.model} · ${row.outcome} · ${row.httpStatus}`);details.append(summary,node('pre',JSON.stringify(row,null,2)));list.append(details);}host.append(list);
 let route=$('effectiveRoute');if(!route){route=node('details');route.id='effectiveRoute';$('controls').append(route);}route.replaceChildren(node('summary',l[8]),node('pre',data.routes?.[selected]?JSON.stringify(data.routes[selected],null,2):l[9]));
 let advanced=$('advancedTest');if(!advanced){advanced=node('section',null,'card test-card');advanced.id='advancedTest';$('view-activity').append(advanced);}advanced.replaceChildren(node('h2',l[3]),node('p',l[7]));
 for(const count of [1,2]){const b=node('button',count===1?l[4]:l[5],'secondary-button');b.disabled=advancedRunning||!!busy||!selected||!online||!data.signedIn||invalidPreference(selected,saved()).length>0;b.onclick=async()=>{if(isDirty())return noticeKey('目前模型有未儲存變更，請先回「模型與設定」儲存或復原。','error');if(!window.confirm(l[7]+' '+(count===1?l[4]:l[5])))return;advancedRunning=true;renderDiagnostics();try{const result=await api('advanced-test',{model:selected,parallel:count,confirmUsage:true});data=result;render();notice(JSON.stringify(result.tests));}catch(e){notice(e.message,'error');}finally{advancedRunning=false;renderDiagnostics();}};advanced.append(b);}
}



let plannedRequests=5,usageView='auto',usageSnapshot=null;
function usageWords(){
 return locale==='en'?{
  title:'Conversation usage',current:'Current conversation',all:'All usage',legacy:'Legacy unclassified',plan:'ChatGPT plan',
  input:'Recorded input',output:'Recorded output',requests:'Recorded requests',models:'Models used',breakdown:'Usage by model',recent:'Recent requests',
  noContext:'Open or start a conversation in Antigravity to see its own usage.',
  empty:'No recorded usage for this conversation yet. New completed requests will appear here automatically.',
  noLegacy:'No unclassified history is recorded.',legacyNote:'These older requests have no conversation identity. They are preserved here and are not assigned to a conversation.',
  legacyHidden:'older requests are preserved in Legacy unclassified and are not included here.',viewLegacy:'View old records',
  unavailable:'Usage temporarily unavailable. The original usage file is preserved. Model settings and connection features remain available.',
  cumulative:'Cumulative recorded usage across all models in this conversation, including attributed Swarm workers.',
  totalNote:'All recorded conversations and unclassified history. Model settings do not change these totals.',
  subset:'Cached input and reasoning output are subsets, not additional tokens.',cache:'Cached input',reasoning:'Reasoning output',unknown:'requests without complete usage',
  pending:'requests pending attribution. These totals are provisional; forecasts are paused until the parent conversation is known.',
  pendingOther:'other requests are pending attribution and are not included in this conversation.',
  unnamed:'Unnamed conversation',history:'Recorded conversations',open:'View data',back:'Back to all usage',noConversations:'No identified conversations have been recorded yet.',
  recentNote:'Available recent records only (up to 200 across LMUGPT). This list is not the cumulative ledger.',noRecent:'No recent request records for this view.',
  complete:'Completed',failed:'Not completed',timeUnknown:'Time unavailable',
  forecast:'Preview for the model selected in settings',planned:'Estimated next requests',samples:'matching samples',notEnough:'Not enough samples (need 3 matching successful requests).',
  estimateNote:'An estimate from matching recent requests, not a guarantee. Longer context and tool loops can use more.',
  disclaimer:'Local LMUGPT measurements, not remaining ChatGPT allowance or a monetary bill.',manage:'Manage ChatGPT usage'
 }:locale==='zh-CN'?{
  title:'对话用量',current:'当前对话',all:'全部用量',legacy:'未分类旧记录',plan:'ChatGPT 订阅',input:'已记录输入',output:'已记录输出',requests:'已记录请求',models:'使用模型',breakdown:'各模型用量',recent:'最近请求',
  noContext:'请在 Antigravity 打开或开始一段对话，即可查看它自己的用量。',empty:'此对话尚无已记录用量。新请求完成后会自动显示。',noLegacy:'目前没有未分类的旧记录。',legacyNote:'这些旧请求没有对话识别资料，仍完整保存在这里，不会自动算进任何对话。',legacyHidden:'笔旧请求保存在「未分类旧记录」，未计入此对话。',viewLegacy:'查看旧记录',
  unavailable:'用量暂不可用。原始用量文件已保留，模型设置与连接功能仍可使用。',cumulative:'此对话所有模型的累计已记录用量，包含已归属的 Swarm 子任务。',totalNote:'所有已记录对话与未分类旧记录的合计，不受模型设置选择影响。',subset:'缓存输入与推理输出是其中子集，不重复加总。',cache:'缓存输入',reasoning:'推理输出',unknown:'笔请求未完整报告用量',
  pending:'笔请求待归属。目前数值为暂存用量；确认父对话前暂停预估。',pendingOther:'笔其他请求待归属，尚未计入此对话。',unnamed:'未命名对话',history:'已记录对话',open:'查看数据',back:'返回全部用量',noConversations:'尚无可识别的对话记录。',recentNote:'仅显示 LMUGPT 最近最多 200 笔中仍保留的记录，并非累计账本。',noRecent:'此范围没有近期请求记录。',complete:'已完成',failed:'未完成',timeUnknown:'时间未记录',
  forecast:'设置中所选模型的用量预估',planned:'后续请求预估',samples:'笔匹配样本',notEnough:'样本不足：需 3 笔相同设置的成功请求。',estimateNote:'仅按近期匹配请求估算，不是保证；上下文变长或工具循环可能增加用量。',disclaimer:'这是 LMUGPT 本机记录，不是 ChatGPT 剩余额度或金额账单。',manage:'管理 ChatGPT 用量'
 }:{
  title:'對話用量',current:'目前對話',all:'全部用量',legacy:'未分類舊紀錄',plan:'ChatGPT 訂閱',input:'已記錄輸入',output:'已記錄輸出',requests:'已記錄請求',models:'使用模型',breakdown:'各模型用量',recent:'最近請求',
  noContext:'請在 Antigravity 開啟或開始一段對話，即可查看它自己的用量。',empty:'此對話尚無已記錄用量。新請求完成後會自動顯示。',noLegacy:'目前沒有未分類的舊紀錄。',legacyNote:'這些舊請求沒有對話識別資料，仍完整保存在這裡，不會自動算進任何對話。',legacyHidden:'筆舊請求保存在「未分類舊紀錄」，未計入此對話。',viewLegacy:'查看舊紀錄',
  unavailable:'用量暫不可用。原始用量檔已保留，模型設定與連線功能仍可使用。',cumulative:'此對話所有模型的累計已記錄用量，包含已歸屬的 Swarm 子任務。',totalNote:'所有已記錄對話與未分類舊紀錄的合計，不受模型設定選擇影響。',subset:'快取輸入與推理輸出是其中子集，不重複加總。',cache:'快取輸入',reasoning:'推理輸出',unknown:'筆請求未完整回報用量',
  pending:'筆請求待歸屬。目前數值為暫存用量；確認父對話前暫停預估。',pendingOther:'筆其他請求待歸屬，尚未計入此對話。',unnamed:'未命名對話',history:'已記錄對話',open:'查看數據',back:'返回全部用量',noConversations:'尚無可識別的對話紀錄。',recentNote:'僅顯示 LMUGPT 最近最多 200 筆中仍保留的紀錄，並非累計帳本。',noRecent:'此範圍沒有近期請求紀錄。',complete:'已完成',failed:'未完成',timeUnknown:'時間未記錄',
  forecast:'設定中所選模型的用量預估',planned:'後續請求預估',samples:'筆匹配樣本',notEnough:'樣本不足：需 3 筆相同設定的成功請求。',estimateNote:'僅按近期匹配請求估算，不是保證；上下文變長或工具循環可能增加用量。',disclaimer:'這是 LMUGPT 本機紀錄，不是 ChatGPT 剩餘額度或金額帳單。',manage:'管理 ChatGPT 用量'
 };
}
function usageLabel(value,fallback){
 // Internal identifiers are used only for matching, never as visible names.
 const text=typeof value==='string'?value.replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/ig,'').replace(/[\u0000-\u001f]/g,' ').trim():'';
 return text||fallback;
}
function renderUsage(){
 const words=usageWords();let host=$('usagePreview');if(!host){host=node('section',null,'card usage-card');host.id='usagePreview';$('view-models').prepend(host);}
 const current=hostConversation(),embedded=!!window.sidecar||location.protocol==='plugin:';
 const view=usageView==='auto'?(embedded||current?'current':'all'):usageView;
 const matchingScope=data.activeScope?.conversationId===current?data.activeScope:null;
 const currentRoot=matchingScope?.rootConversationId||current;
 const conversation=view==='current'?currentRoot:view==='conversation'?usageSnapshot:null;
 const groups=Array.isArray(data.usage?.groups)?data.usage.groups:[];
 const isLegacy=g=>!g.conversationId&&g.scopeStatus!=='pending';
 const legacy=groups.filter(isLegacy);
 const sum=(items,key)=>items.reduce((n,g)=>n+(Number.isFinite(g[key])&&g[key]>=0?g[key]:0),0);
 const scoped=view==='all'?groups:view==='legacy'?legacy:conversation?groups.filter(g=>g.conversationId===conversation):[];
 const names=new Map();for(const g of groups){if(!g.conversationId)continue;const previous=names.get(g.conversationId);const readable=usageLabel(g.title,'');if(!previous||readable)names.set(g.conversationId,readable||previous||'');}
 const conversationName=id=>usageLabel(names.get(id),words.unnamed+' '+(Array.from(names.keys()).indexOf(id)+1));
 const title=view==='current'?usageLabel(matchingScope?.title,names.get(conversation)||words.current):view==='conversation'?conversationName(conversation):view==='legacy'?words.legacy:words.all;
 const setView=(next,id=null)=>{usageView=next;usageSnapshot=id;renderUsage();};
 const previewWasOpen=!!host.querySelector('#usage-forecast')?.open;
 host.replaceChildren();const heading=node('div',null,'usage-heading');heading.append(node('h2',words.title),node('span',words.plan,'usage-badge'));host.append(heading);
 const tabs=node('nav',null,'usage-tabs');tabs.setAttribute('aria-label',words.title);
 for(const [key,label]of [['current',words.current],['all',words.all],['legacy',words.legacy]]){const button=node('button',label,'usage-view'+(view===key?' active':''));button.id='usage-view-'+key;button.type='button';button.setAttribute('aria-pressed',String(view===key));button.onclick=()=>setView(key);tabs.append(button);}host.append(tabs);
 const scopeHeader=node('div',null,'usage-scope-header'),scopeTitle=node('h3',title);scopeTitle.id='usage-title';scopeHeader.append(scopeTitle);
 if(view==='current')scopeHeader.append(node('span',words.current,'usage-live-label'));
 const projectName=usageLabel((view==='current'?matchingScope?.projectName:null)||scoped.find(g=>g.projectName)?.projectName,'');if(projectName&&(view==='current'||view==='conversation'))scopeHeader.append(node('p',projectName,'usage-project-name'));
 if(view==='conversation'){const back=node('button',words.back,'subtle-button');back.id='usage-back';back.onclick=()=>setView('all');scopeHeader.append(back);}host.append(scopeHeader);
 if(data.usage?.status==='unavailable'){const warning=node('p',words.unavailable,'usage-note');warning.setAttribute('role','status');host.append(warning);return;}
 if(view==='current'&&!current){const warning=node('p',words.noContext,'usage-note');warning.id='usage-no-context';host.append(warning);}
 const legacyRequests=sum(legacy,'requests');
 if((view==='current'||view==='conversation')&&legacyRequests){const note=node('div',null,'usage-legacy-notice');note.append(node('p',number(legacyRequests)+' '+words.legacyHidden));const button=node('button',words.viewLegacy,'subtle-button');button.id='usage-view-old-records';button.onclick=()=>setView('legacy');note.append(button);host.append(note);}
 host.append(node('p',view==='legacy'?words.legacyNote:view==='all'?words.totalNote:words.cumulative,'usage-caption'));
 const stats=node('div',null,'stats usage-stats');for(const [key,label]of [['inputTokens',words.input],['outputTokens',words.output],['requests',words.requests]]){const cell=node('div');cell.dataset.metric=key;cell.append(node('span',label),node('strong',number(sum(scoped,key))),node('small',key==='requests'?words.requests:'tokens'));stats.append(cell);}host.append(stats);
 if(!sum(scoped,'requests'))host.append(node('p',view==='legacy'?words.noLegacy:words.empty,'usage-empty'));
 const pending=sum(scoped.filter(g=>g.scopeStatus==='pending'),'requests'),outsidePending=sum(groups.filter(g=>g.scopeStatus==='pending'&&!scoped.includes(g)),'requests');
 if(pending)host.append(node('p',number(pending)+' '+words.pending,'usage-note'));
 if(outsidePending&&(view==='current'||view==='conversation'))host.append(node('p',number(outsidePending)+' '+words.pendingOther,'usage-note'));
 const modelGroups=new Map();for(const g of scoped){const aggregate=modelGroups.get(g.model)||[];aggregate.push(g);modelGroups.set(g.model,aggregate);}
 const modelName=id=>usageLabel(data.models.find(m=>m.id===id)?.name,id==='unknown'?(locale==='en'?'Unknown model':locale==='zh-CN'?'未知模型':'未知模型'):id);
 const breakdown=node('section',null,'usage-breakdown');breakdown.append(node('h4',words.breakdown+' · '+number(modelGroups.size)));
 const tableWrap=node('div',null,'usage-table-wrap'),table=node('table',null,'usage-model-table');table.id='usage-model-breakdown';
 const head=node('thead'),header=node('tr');for(const text of [words.models,words.input,words.output,words.requests]){const cell=node('th',text);cell.scope='col';header.append(cell);}head.append(header);table.append(head);
 const body=node('tbody');for(const [id,rows]of modelGroups){const row=node('tr');row.dataset.model=id;row.append(node('th',modelName(id)));for(const key of ['inputTokens','outputTokens','requests'])row.append(node('td',number(sum(rows,key))));body.append(row);}table.append(body);tableWrap.append(table);breakdown.append(tableWrap);host.append(breakdown);
 const subsets=node('p',words.cache+': '+number(sum(scoped,'cachedInputTokens'))+' · '+words.reasoning+': '+number(sum(scoped,'reasoningTokens'))+' · '+number(sum(scoped,'unknown'))+' '+words.unknown,'usage-caption');host.append(subsets,node('p',words.subset,'usage-caption'));
 if(view==='all'){
  const archive=node('section');archive.id='usage-conversations';archive.append(node('h4',words.history));const grid=node('div',null,'usage-conversation-grid');
  for(const id of names.keys()){const rows=groups.filter(g=>g.conversationId===id),button=node('button',null,'usage-conversation-card');button.type='button';button.dataset.conversation=id;button.append(node('strong',conversationName(id)),node('span',number(sum(rows,'requests'))+' '+words.requests),node('small',number(sum(rows,'inputTokens'))+' / '+number(sum(rows,'outputTokens'))+' tokens'),node('span',words.open,'usage-open'));button.onclick=()=>setView('conversation',id);grid.append(button);}archive.append(grid);if(!names.size)archive.append(node('p',words.noConversations,'usage-empty'));host.append(archive);
 }
 const recentSection=node('section',null,'usage-recent');recentSection.append(node('h4',words.recent),node('p',words.recentNote,'usage-caption'));const list=node('ol');list.id='usage-recent';
 const requestScope=row=>row.rootConversationId||row.conversationId;
 const recent=(data.history||[]).filter(row=>view==='all'?true:view==='legacy'?!requestScope(row):!!conversation&&requestScope(row)===conversation);
 // All usage includes all available diagnostics; the other views remain isolated.
 const shown=recent.slice(-8).reverse();
 for(const row of shown){const item=node('li'),time=new Date(row.at),date=Number.isFinite(time.getTime())?new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(time):words.timeUnknown;
 const counts=(Number.isFinite(row.inputTokens)?number(row.inputTokens):'—')+' / '+(Number.isFinite(row.outputTokens)?number(row.outputTokens):'—')+' tokens';
 item.append(node('strong',modelName(row.model)),node('span',date),node('span',counts),node('small',row.completed?words.complete:words.failed));list.append(item);}recentSection.append(list);if(!shown.length)recentSection.append(node('p',words.noRecent,'usage-empty'));host.append(recentSection);
 const preview=node('details',null,'usage-preview-details');preview.id='usage-forecast';preview.open=previewWasOpen;preview.append(node('summary',words.forecast),node('p',model()?.name||'—','usage-model'));
 const p=pref(),forecastScope=view==='all'?'all':view==='legacy'?'unknown':conversation||'unavailable';
 const estimate=usagePreview(data.history||[],{model:selected,effort:p.effort||'default',tier:p.tier||'default',planned:plannedRequests,conversationId:forecastScope});
 if(pending){estimate.forecast=null;estimate.sampleCount=0;}
 const planned=node('label',null,'usage-plan'),select=node('select');select.setAttribute('aria-label',words.planned);for(const n of [1,5,10,20]){const option=node('option',number(n));option.value=String(n);select.append(option);}select.value=String(plannedRequests);select.onchange=()=>{plannedRequests=Number(select.value);renderUsage();};planned.append(node('span',words.planned),select);preview.append(planned,node('strong',estimate.forecast?number(estimate.forecast.low)+' – '+number(estimate.forecast.high)+' tokens':words.notEnough,'usage-forecast'),node('p',number(estimate.sampleCount)+' '+words.samples,'usage-caption'),node('p',words.estimateNote,'usage-caption'));host.append(preview);
 host.append(node('p',words.disclaimer,'usage-note'));const link=node('a',words.manage,'secondary-button');link.href='https://chatgpt.com/settings/usage';link.target='_blank';link.rel='noopener noreferrer';host.append(link);
}
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.data?.type!=='lmugpt:context'||window.parent===window)return;
 const id=event.data.conversationId;
 if(id!==null&&!(typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))return;
 const next=id?.toLowerCase()||null,changed=!nativeContextReceived||nativeConversation!==next;
 nativeContextReceived=true;nativeConversation=next;
 if(changed){epoch++;renderUsage();if(!busy&&initialized)void boot();}
});
const probeContext=()=>{if(window.parent!==window&&location.protocol==='plugin:')window.parent.postMessage({type:'lmugpt:request-context'},'*');};
setInterval(probeContext,1000);probeContext();
applyLocale(locale);render();boot();
