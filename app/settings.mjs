import fs from 'node:fs';
import path from 'node:path';
export function capabilities(m) {
  return {id:m.slug,name:m.display_name||m.slug,description:m.description||'',advice:modelAdvice(m),guide:modelGuide(m),contextWindow:m.context_window||null,
    efforts:(m.supported_reasoning_levels||[]).map(x=>typeof x==='string'?x:x.effort),
    defaultEffort:m.default_reasoning_level||'',tiers:[{id:'default',name:'標準'},...(m.service_tiers||[]).filter(x=>x.id==='priority').map(x=>({id:x.id,name:'快速',description:x.description}))]};
}
export function validatePreference(model,p) {
  const c=capabilities(model);
  if(p.effort!==''&&!c.efforts.includes(p.effort))throw new Error('這個模型不支援所選的思考強度');
  if(!c.tiers.some(t=>t.id===p.tier))throw new Error('這個模型不支援所選的速度');
  if(typeof p.enabled!=='boolean')throw new Error('模型啟用狀態不正確');
  return {effort:p.effort,tier:p.tier,enabled:p.enabled};
}
export function applyPreference(body,p,model) {
  const out={...body};
  if(p){validatePreference(model,p);out.reasoning_effort=p.effort||undefined;out.service_tier=p.tier==='default'?undefined:p.tier;}
  return out;
}
export function preferenceStore(dir){
  const file=path.join(dir,'preferences.json');
  let data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{models:{},selectedModel:''};
  return {get data(){return structuredClone(data);},save(model,p){data.models[model.slug]=validatePreference(model,p);data.selectedModel=model.slug;fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));fs.renameSync(file+'.tmp',file);return data;}};
}

// Translations are matched against the account catalog text, so a future change
// to a known model's positioning does not silently inherit an outdated claim.
const positions={
 'gpt-6.2-sol':['Fast, go-to model for coding and everyday work.','快速、適合日常程式開發與一般工作的常用模型。','coding'],
 'gpt-6.2-astra':['Our most capable model for complex coding and professional work.','主打複雜程式與專業工作；供應方定位為能力最強的模型。','complex'],
 'gpt-6.1-terra':['Efficient model that excels at visual understanding and computer use.','注重效率，擅長視覺理解與電腦操作。','visual'],
 'gpt-6.1-sol':['Previous generation model for coding and everyday work.','上一代模型，適合程式開發與一般工作。','coding'],
 'gpt-6-astra':['Previous generation model for complex coding and professional work.','上一代模型，面向複雜程式與專業工作。','complex'],
 'gpt-6-sol':['Legacy model for coding and everyday work.','較早期模型，面向程式開發與一般工作。','coding'],
 'gpt-6-luna':['Fast and affordable model for easier tasks.','快速、較經濟，適合較簡單的任務。','light'],
 'gpt-5.6-sol':['Legacy model for coding and everyday work.','較早期模型，面向程式開發與一般工作。','coding'],
 'gpt-5.6-terra':['Legacy balanced model for agentic coding.','較早期的均衡型模型，面向代理式程式開發。','agentic'],
 'gpt-5.6-luna':['Legacy fast model for simpler tasks.','較早期的快速模型，適合簡單任務。','light']
};
const guidance={
 coding:{category:'日常開發',scenarios:['程式解說','一般除錯','文件與測試'],promptTip:'附上相關程式、錯誤訊息與預期結果，並指定要修改的範圍。',effortTip:'先用模型預設；若涉及多個檔案或反覆除錯，再逐步提高強度。'},
 complex:{category:'複雜推理',scenarios:['架構取捨','跨模組除錯','專業分析'],promptTip:'交代限制、已有方案和驗收條件，要求說明取捨並提供可驗證的結果。',effortTip:'先用模型預設；多重約束或難題可提高強度，並預留較長等待時間。'},
 visual:{category:'視覺與操作',scenarios:['截圖理解','介面問題分析','操作流程規劃'],promptTip:'提供清楚截圖與目標畫面；實際操作仍需要 Antigravity 的工具支援與權限。',effortTip:'先用模型預設；多畫面比較或複雜操作規劃再考慮提高強度。'},
 agentic:{category:'多步驟開發',scenarios:['工具協作','分步實作','程式回歸檢查'],promptTip:'把需求拆成可驗收步驟，列出允許修改的檔案與應執行的測試。',effortTip:'先用模型預設；先改善任務拆分，再依難度調整強度。'},
 light:{category:'輕量任務',scenarios:['短問答','文字整理','簡單改碼'],promptTip:'一次給一個明確任務，指定輸出格式，必要時附一個範例。',effortTip:'優先使用模型預設或較低強度；若任務變複雜，可提高強度或改選模型。'}
};
export function modelGuide(m){
 const entry=positions[m.slug];
 if(entry&&m.description?.trim()===entry[0]){
   const g=guidance[entry[2]];
   return {summary:entry[1],...g,scenarios:[...g.scenarios],sourceLabel:'定位依帳號模型清單翻譯；使用建議由 LMUGPT 整理，非效能排名。'};
 }
 return {summary:m.description||'帳號模型清單尚未提供定位說明。',category:'依任務選用',scenarios:['小範圍試用','可驗證的任務'],promptTip:'提供明確輸入、預期輸出與驗收方式，先用小任務確認是否適合。',effortTip:'先使用模型預設；只選用此帳號模型清單提供的強度。',sourceLabel:'定位保留帳號模型清單原文；通用使用建議由 LMUGPT 整理。'};
}
export function modelAdvice(m){
 const g=modelGuide(m);return '建議：'+g.scenarios.join('、')+'。'+g.promptTip+' '+g.effortTip;
}
