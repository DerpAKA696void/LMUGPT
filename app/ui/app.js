const $=id=>document.getElementById(id);
const labels={none:'無',minimal:'最少',low:'低',medium:'中',high:'高',xhigh:'極高',max:'最高',ultra:'超高',default:'模型預設'};
let data={signedIn:false,models:[],preferences:{models:{}},activeRequests:0,lastRequest:null},selected='',busy='',online=false,initialized=false;
const drafts=new Map();
const help={
 subscription:['訂閱與帳號授權','LMUGPT 透過 OpenAI 的登入授權，使用你目前 ChatGPT 帳號可用的模型與訂閱額度。每個人使用自己的帳號授權。','授權以 Windows DPAPI 加密保存在這台電腦。模型清單與實際限制依帳號而定；登入狀態顯示「已授權」不等於還有可用額度。'],
 effort:['思考強度，真的有作用嗎？','有。儲存後，LMUGPT 會把選定強度傳到下一次此模型的推理請求。這不是只改變畫面上的滑桿。','低或中等強度適合一般任務；複雜推理可嘗試提高。更高強度可能增加等待時間與用量，不保證答案比較好。','「模型預設」表示不指定強度，由模型服務決定。連線與測試頁會分開顯示請求的設定與服務回報；服務未回報時，會明確標示。'],
 speed:['思考強度與服務速度有何不同？','思考強度決定要求模型投入多少推理；服務速度則是選擇服務層級。兩者可以分別設定。','快速模式會請求 priority 服務，可能提高訂閱用量。服務可能回退標準層級；目前帳號可選快速，不代表每次都會獲得加速。','請到「連線與測試」查看實際服務回報。單次延遲受任務、網路與服務負載影響，不能用一次測試判斷模型排名。'],
 sync:['儲存與同步的差別','「儲存設定」保存目前模型的思考強度與速度，下一次請求就會套用，不需要每次重新同步。','「同步原生模型選單」將已啟用的模型加入 Antigravity。調整可見狀態後，先儲存，再同步。','在這個面板選擇模型，是選擇要編輯的設定。開始對話前，仍須在 Antigravity 輸入框的模型選單選擇對應模型。'],
 metrics:['如何讀取效能數據','首段回覆：從橋接收到請求，到第一段文字或工具呼叫的時間。完成時間：直到服務確認整段回覆完成。兩者都包含網路與服務等待。','輸出 tokens 由服務回報；可能包含推理 token，並不等於畫面上的字數。未提供的數字顯示為「—」。','這裡是最近一次橋接請求的紀錄，可能來自另一個模型或原生對話。請先核對紀錄中的模型名稱。'],
 quota:['訂閱額度與 tokens','tokens 是單次請求的用量資訊，不是帳號剩餘額度，也不能直接換算成剩餘對話次數。','這個面板目前沒有提供剩餘額度、重置倒數或金額估算。請以 ChatGPT 帳號顯示的限制與用量為準。'],
 quickstart:['從選模型到開始工作','1. 連接 ChatGPT，更新模型清單。模型定位取自帳號清單；情境與提示範例是 LMUGPT 整理的建議。','2. 選擇模型，調整強度與速度，按「儲存設定」。切換模型會暫時保留未儲存變更；重新整理頁面前請先儲存。','3. 首次使用或更改模型可見狀態後，按「同步原生模型選單」。','4. 在 Antigravity 輸入框選擇尾端有「ChatGPT 訂閱」的模型。旁邊的「？」可查看模型資訊與上下文提示。']
};
function text(id,value){$(id).textContent=value??'';}
function node(tag,content,cls){const n=document.createElement(tag);if(content!=null)n.textContent=content;if(cls)n.className=cls;return n;}
function model(){return data.models.find(m=>m.id===selected);}
function saved(id=selected){return {effort:'',tier:'default',enabled:true,...data.preferences.models[id]};}
function pref(id=selected){return drafts.get(id)||saved(id);}
function isDirty(id=selected){return drafts.has(id);}
function change(patch){const next={...pref(),...patch},old=saved();if(['effort','tier','enabled'].some(k=>next[k]!==old[k]))drafts.set(selected,next);else drafts.delete(selected);renderPrefs();renderList();renderActions();}
function notice(message='',kind=''){text('noticeText',message);$('notice').hidden=!message;$('notice').className='notice'+(kind?' '+kind:'');}
async function api(action,payload={}){
 const fetcher=window.sidecar?.fetch?window.sidecar.fetch.bind(window.sidecar):window.fetch.bind(window);
 const csrf=document.querySelector('meta[name="bridge-csrf"]').content,headers={'Content-Type':'application/json'};
 if(csrf&&csrf!=='__CSRF__')headers['X-Bridge-CSRF']=csrf;
 const response=await fetcher('/api/'+action,{method:'POST',headers,body:JSON.stringify(payload)});
 const result=await response.json();if(!response.ok||result.error)throw new Error(result.error||'服務無法完成請求');return result;
}
function choose(id){if(busy||!data.models.some(m=>m.id===id))return;selected=id;render();}
function renderList(){
 const query=$('search').value.trim().toLowerCase();const list=$('modelList'),scroll=list.scrollTop;list.replaceChildren();
 const matches=data.models.filter(m=>[m.name,m.id,m.description,m.guide?.summary,...(m.guide?.scenarios||[])].join(' ').toLowerCase().includes(query));
 for(const m of matches){const b=node('button',null,'model-option'+(m.id===selected?' active':''));b.type='button';b.setAttribute('aria-pressed',String(m.id===selected));b.disabled=!!busy;
 const info=node('span');info.append(node('strong',m.name),node('small',m.guide?.category||m.id));b.append(info,node('span',isDirty(m.id)?'未儲存':m.id===selected?'✓':pref(m.id).enabled?'':'隱藏','model-check'));b.onclick=()=>choose(m.id);list.append(b);}
 if(!matches.length)list.append(node('p',data.models.length?'找不到符合的模型，試試名稱或用途。':initialized?'尚無模型。連接 ChatGPT 後更新清單。':'正在讀取模型…','empty'));list.scrollTop=scroll;
 $('modelSelect').replaceChildren(...data.models.map(m=>{const o=node('option',m.name+(isDirty(m.id)?' · 未儲存':''));o.value=m.id;return o;}));$('modelSelect').value=selected;$('modelSelect').disabled=!!busy||!data.models.length;
 text('count',data.models.length);text('enabledCount',data.models.filter(m=>saved(m.id).enabled).length+' 個模型已啟用');
}
function renderPrefs(){
 const m=model();$('controls').hidden=!m;$('modelEmpty').hidden=!!m;if(!m)return;const p=pref(),g=m.guide||{};
 text('modelName',m.name);text('modelId',m.id);text('modelCategory',g.category||'GPT 模型');text('contextSize',m.contextWindow?Math.round(m.contextWindow/1000)+'K 上下文':'');$('contextSize').hidden=!m.contextWindow;
 text('modelDescription',g.summary||m.description||'此模型尚未提供定位說明。');text('modelAdvice',g.effortTip||m.advice||'先使用可驗證的小任務確認效果。');text('promptTip',g.promptTip||'請說明你的目標、限制與驗收條件。');text('sourceNote',g.sourceLabel||'定位來自帳號清單，選用建議由 LMUGPT 整理。');
 $('scenarios').replaceChildren(...(g.scenarios||[]).map(x=>node('span',x,'chip')));
 const value=p.effort||m.defaultEffort,index=m.efforts.indexOf(value);text('effortName',(labels[value]||value||'預設')+(p.effort?'':' · 預設'));
 $('effort').max=Math.max(0,m.efforts.length-1);$('effort').value=Math.max(0,index);$('effort').setAttribute('aria-valuetext',(labels[value]||value||'模型預設'));$('effort').disabled=!!busy||!m.efforts.length;
 $('effortTicks').replaceChildren(...m.efforts.map(x=>node('span',labels[x]||x,x===value?'selected':'')));
 const tip=['none','minimal','low'].includes(value)?'適合快速問答與範圍明確的任務。':value==='medium'?'適合一般除錯與需要核對條件的任務。':'適合多重約束與難題，可能需要更久。';text('effortTip',m.efforts.length?tip:'此模型未提供可調整的思考級別。');
 $('enabled').checked=p.enabled;$('enabled').disabled=!!busy;$('reset').disabled=!!busy||!p.effort;
 $('tiers').replaceChildren();for(const tier of m.tiers){const b=node('button',null,'tier'+(p.tier===tier.id?' active':''));b.type='button';b.setAttribute('aria-pressed',String(p.tier===tier.id));b.disabled=!!busy;const desc=node('span');desc.append(node('strong',tier.id==='priority'?'快速':'標準'),node('small',tier.id==='priority'?'需服務支援 · 用量可能增加':'預設服務層級'));b.append(desc,node('span',null,'tier-check'));b.onclick=()=>change({tier:tier.id});$('tiers').append(b);}
 text('speedNote',p.tier==='priority'?'已選擇請求快速服務；是否生效，請查看服務實際回報。':'標準服務適合日常使用。需要加速時，可依帳號權限選擇快速。');
 if(m.tiers.length===1)text('speedNote','帳號清單目前僅提供標準服務。');
}
function renderActions(){
 const m=model(),dirty=isDirty(),blocked=!!busy||!online||!data.signedIn||!m;
 text('saveState',dirty?'有尚未儲存的變更':'設定已儲存');text('saveHint',dirty?'僅儲存目前模型；切換模型會保留其他草稿。':'下一次此模型請求會使用已儲存的設定。');document.querySelector('.savebar').classList.toggle('dirty',dirty);
 $('save').disabled=blocked||!dirty;$('discard').disabled=!!busy||!dirty;text('save',busy==='settings'?'儲存中…':'儲存設定');
 for(const id of ['sync','mobileSync']){$(id).disabled=blocked;text(id,busy==='sync'?'同步中…':'同步原生模型選單');}
 for(const id of ['refresh','mobileRefresh'])$(id).disabled=!!busy;
 $('test').disabled=blocked||data.activeRequests>0;text('test',busy==='test'?'正在測試…':'測試連線');text('testModel',m?.name||'目前模型');$('login').disabled=!!busy;
}
function renderActivity(){
 const r=data.lastRequest,sec=v=>v==null?'—':(v/1000).toFixed(2)+' s';text('ttft',sec(r?.ttftMs));text('duration',sec(r?.durationMs));text('tokens',r?.outputTokens==null?'—':r.outputTokens.toLocaleString());
 text('activityStatus',data.activeRequests>0?'處理 '+data.activeRequests+' 個請求':'待命');text('resultStatus',r?r.completed?'已完成':'未完成':'尚無紀錄');$('resultStatus').classList.toggle('good',!!r?.completed);
 text('requestModel',r?(data.models.find(m=>m.id===r.model)?.name||r.model):'尚未發出請求');text('requestEffort',r?(labels[r.effort]||r.effort||'模型預設'):'—');text('actualEffort',r?(r.actualEffort?(labels[r.actualEffort]||r.actualEffort):'服務未回報'):'—');
 let tier='—';if(r){tier=r.actualTier?(r.actualTier==='priority'?'快速':r.actualTier==='default'?'標準':r.actualTier):'服務未回報';if(r.requestedTier==='priority')tier+=' · 已請求快速';}text('resultTier',tier);text('requestTime',r?new Date(r.at).toLocaleString('zh-TW'):'—');
 const notes=[];if(r&&!r.completed)notes.push(r.error||'請求未完成，請重新測試或檢查連線。');if(r?.requestedTier==='priority'&&r.actualTier&&r.actualTier!=='priority')notes.push('快速請求未生效，本次使用服務回報的層級。');if(r?.testReply)notes.push('測試回覆：'+r.testReply);text('resultDetail',notes.join(' '));
}
function render(){
 text('connection',!initialized?'正在連線':!online?'連線中斷':data.signedIn?'ChatGPT 已授權':'尚未授權');$('connection').classList.toggle('offline',!online||!data.signedIn);text('version','v'+(data.version||'0.4.0')+' · Windows');
 if(!data.signedIn&&initialized)$('accountBanner').hidden=false;
 text('accountTitle',data.signedIn?'管理 ChatGPT 授權':'連接你的 ChatGPT 訂閱');text('accountHint',data.signedIn?'重新登入後請更新模型清單。':'使用自己的帳號授權，開始選擇模型。');text('login',data.signedIn?'重新授權':'連接 ChatGPT');
 if(!model())selected=data.models.find(m=>m.id===data.preferences.selectedModel)?.id||data.models[0]?.id||'';
 renderList();renderPrefs();renderActivity();renderActions();
}
async function run(action,payload={}){
 if(busy)return;busy=action;render();notice(action==='test'?'正在等待模型回覆，請稍候…':'正在處理…','pending');
 try{const result=await api(action,payload);online=true;if(result.models){data=result;if(action==='settings')drafts.delete(payload.model);}notice(result.message||'已完成');return result;}
 catch(e){notice(e.message||'連線失敗，請稍後重試。','error');}
 finally{busy='';render();}
}
function synchronize(){if(drafts.size)return notice('還有 '+drafts.size+' 個模型的設定未儲存。請先儲存或復原，再同步。','error');run('sync');}
function showView(view){for(const name of ['models','activity']){$('view-'+name).hidden=name!==view;const b=$('tab-'+name);b.classList.toggle('active',name===view);b.setAttribute('aria-selected',String(name===view));if(name===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}renderActivity();}
function showHelp(key){const [title,...paragraphs]=help[key]||help.quickstart;text('helpTitle',title);$('helpBody').replaceChildren(...paragraphs.map(t=>node('p',t)));if(key==='subscription'){const button=node('button','管理登入','secondary-button');button.onclick=()=>{$('helpDialog').close();$('accountBanner').hidden=false;$('login').focus();};$('helpBody').append(button);}$('helpDialog').showModal();}
document.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>showHelp(b.dataset.help));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));
$('closeHelp').onclick=$('helpDone').onclick=()=>$('helpDialog').close();$('helpDialog').onclick=e=>{if(e.target===$('helpDialog')){const r=$('helpDialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('helpDialog').close();}};
$('dismissNotice').onclick=()=>notice();$('search').oninput=renderList;$('modelSelect').onchange=e=>choose(e.target.value);
$('effort').oninput=()=>{const m=model();if(m)change({effort:m.efforts[Number($('effort').value)]});};$('reset').onclick=()=>change({effort:''});$('enabled').onchange=e=>change({enabled:e.target.checked});
$('discard').onclick=()=>{drafts.delete(selected);render();notice('已復原目前模型的未儲存變更。');};$('save').onclick=()=>run('settings',{model:selected,preference:{...pref()}});
$('refresh').onclick=$('mobileRefresh').onclick=()=>run('models');$('sync').onclick=$('mobileSync').onclick=synchronize;
$('test').onclick=()=>{if(isDirty())return notice('目前模型有未儲存變更，請先回「模型與設定」儲存或復原。','error');run('test',{model:selected});};
$('login').onclick=async()=>{if(busy)return;try{const b=await api('login');const a=$('loginLink');a.href=b.url;a.hidden=false;a.click();notice('請在 OpenAI 頁面完成登入，回來後按更新模型。');}catch(e){notice(e.message,'error');}};
window.addEventListener('beforeunload',e=>{if(drafts.size){e.preventDefault();e.returnValue='';}});
async function boot(){try{data=await api('state');online=true;initialized=true;render();if(data.signedIn&&!data.models.length)await run('models');}catch(e){initialized=true;online=false;render();notice('無法連接本機服務。請使用 LMUGPT 捷徑啟動，或重新開啟 Antigravity。','error');}}
boot();setInterval(async()=>{if(busy||!initialized)return;try{const next=await api('state');const changed=next.signedIn!==data.signedIn||JSON.stringify(next.models)!==JSON.stringify(data.models)||JSON.stringify(next.preferences)!==JSON.stringify(data.preferences);data=next;online=true;if(changed)render();else{renderActivity();renderActions();text('connection',data.signedIn?'ChatGPT 已授權':'尚未授權');$('connection').classList.toggle('offline',!data.signedIn);}}catch{online=false;text('connection','連線中斷');$('connection').classList.add('offline');renderActions();}},10000);
