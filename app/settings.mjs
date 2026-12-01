import fs from 'node:fs';
import path from 'node:path';
export function capabilities(m) {
  return {id:m.slug,name:m.display_name||m.slug,description:m.description||'',advice:modelAdvice(m),contextWindow:m.context_window||null,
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

export function modelAdvice(m){
 const id=m.slug||'';
 if(id.includes('astra'))return '建議：複雜除錯、架構取捨與需要反覆核對的專業工作。先用中等強度；難題再提高，搭配測試或可驗證資料。';
 if(id.includes('terra')&&id.includes('6.1'))return '建議：畫面理解、截圖分析與介面操作規劃。請提供清楚截圖；實際電腦操作仍需要 Antigravity 的工具與權限。';
 if(id.includes('terra'))return '建議：需要多步驟工具協作的程式開發，搭配明確驗收條件；可和帳號中的較新模型比較同一項任務。';
 if(id.includes('luna'))return '建議：短問答、整理文字、簡單改碼與重複性小任務，先用低強度。遇到多重約束或反覆出錯時，再提高強度或換模型。';
 if(id.includes('sol'))return '建議：日常開發、程式解說、一般除錯與文件撰寫。先用低或中等強度，並提供錯誤訊息、範例與預期結果。';
 return '依模型清單的定位與可用能力選用，先用短小且可驗證的任務確認效果。';
}
