import fs from 'node:fs';
import path from 'node:path';
import {message,normalizeLocale,supportedLanguages} from './locales.mjs';
export function capabilities(m,locale='zh-TW') {
  return {id:m.slug,name:m.display_name||m.slug,description:m.description||'',advice:modelAdvice(m,locale),guide:modelGuide(m,locale),contextWindow:m.context_window||null,
    efforts:(m.supported_reasoning_levels||[]).map(x=>typeof x==='string'?x:x.effort),
    defaultEffort:m.default_reasoning_level||'',tiers:[{id:'default',name:message('standard',locale)},...(m.service_tiers||[]).filter(x=>x.id==='priority').map(x=>({id:x.id,name:message('priority',locale),description:x.description}))]};
}
// Validate against the refreshed catalog without rewriting the user's selection.
export function preferenceIssues(model,p) {
  if(!p||typeof p!=='object'||Array.isArray(p))return ['format'];
  const c=capabilities(model),issues=[];
  if(p.effort!==''&&!c.efforts.includes(p.effort))issues.push('effort');
  if(!c.tiers.some(t=>t.id===p.tier))issues.push('tier');
  if(typeof p.enabled!=='boolean')issues.push('enabled');
  return issues;
}
export function validatePreference(model,p) {
  if(!p||typeof p!=='object'||Array.isArray(p))throw new Error('模型偏好設定格式無法辨識');
  const issues=preferenceIssues(model,p);
  if(issues.includes('effort'))throw new Error('這個模型不支援所選的思考強度；請重新選擇或使用模型預設並儲存設定');
  if(issues.includes('tier'))throw new Error('這個模型不支援所選的速度；請重新選擇或使用標準服務並儲存設定');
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
  data.language=supportedLanguages.includes(data.language)?data.language:'auto';
  const write=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));fs.renameSync(file+'.tmp',file);return structuredClone(data);};
  return {
    get data(){return structuredClone(data);},
    save(model,p){data.models[model.slug]=validatePreference(model,p);data.selectedModel=model.slug;return write();},
    saveLanguage(language){if(!supportedLanguages.includes(language))throw new Error('不支援所選的介面語言');data.language=language;return write();}
  };
}

// Translations are matched against the account catalog text, so a future change
// to a known model's positioning does not silently inherit an outdated claim.
const positions={
 'gpt-6.2-sol':['Fast, go-to model for coding and everyday work.','快速、適合日常程式開發與一般工作的常用模型。','coding'],
 'gpt-6.3-astra':['Our most capable and intuitive model.','OpenAI 定位為能力最強、使用最直覺的模型。','complex'],
 'gpt-6.2-astra':['Previous generation model for complex coding and professional work.','上一代模型，適合複雜程式開發與專業工作。','complex'],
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
const simplifiedSummaries={
 'gpt-6.2-sol':'快速、适合日常程序开发与一般工作的常用模型。',
 'gpt-6.3-astra':'OpenAI 定位为能力最强、使用最直观的模型。',
 'gpt-6.2-astra':'上一代模型，适合复杂编程与专业工作。',
 'gpt-6.1-terra':'注重效率，擅长视觉理解与电脑操作。',
 'gpt-6.1-sol':'上一代模型，适合程序开发与一般工作。',
 'gpt-6-astra':'上一代模型，面向复杂编程与专业工作。',
 'gpt-6-sol':'较早期模型，面向程序开发与一般工作。',
 'gpt-6-luna':'快速、较经济，适合较简单的任务。',
 'gpt-5.6-sol':'较早期模型，面向程序开发与一般工作。',
 'gpt-5.6-terra':'较早期的均衡型模型，面向代理式编程。',
 'gpt-5.6-luna':'较早期的快速模型，适合简单任务。'
};
const englishGuidance={
 coding:{category:'Everyday development',scenarios:['Code explanations','Routine debugging','Documentation and tests'],promptTip:'Include the relevant code, error messages and expected outcome. Specify the scope of changes.',effortTip:'Start with the model default. Increase effort gradually for changes across files or repeated debugging.'},
 complex:{category:'Complex reasoning',scenarios:['Architecture trade-offs','Cross-module debugging','Professional analysis'],promptTip:'Describe constraints, existing approaches and acceptance criteria. Ask for trade-offs and verifiable results.',effortTip:'Start with the model default. Increase effort for difficult problems or multiple constraints, allowing more time.'},
 visual:{category:'Vision and interaction',scenarios:['Screenshot interpretation','Interface issue analysis','Interaction planning'],promptTip:'Provide clear screenshots and the intended result. Actual interaction still requires Antigravity tools and permissions.',effortTip:'Start with the model default. Consider higher effort for comparisons across screens or complex interaction planning.'},
 agentic:{category:'Multi-step development',scenarios:['Tool-assisted work','Step-by-step implementation','Code regression checks'],promptTip:'Break the task into verifiable steps. List the files that may be changed and the tests to run.',effortTip:'Start with the model default. Improve the task breakdown first, then adjust effort to its difficulty.'},
 light:{category:'Lightweight tasks',scenarios:['Short questions','Text organization','Simple code changes'],promptTip:'Give one clear task at a time. Specify the output format and include an example when helpful.',effortTip:'Prefer the model default or lower effort. For more complex tasks, increase effort or choose another model.'}
};
const simplifiedGuidance={
 coding:{category:'日常开发',scenarios:['代码解释','一般调试','文档与测试'],promptTip:'附上相关代码、错误信息与预期结果，并指定要修改的范围。',effortTip:'先用模型默认值；若涉及多个文件或反复调试，再逐步提高强度。'},
 complex:{category:'复杂推理',scenarios:['架构取舍','跨模块调试','专业分析'],promptTip:'说明限制、已有方案和验收条件，要求解释取舍并提供可验证的结果。',effortTip:'先用模型默认值；多重约束或难题可提高强度，并预留较长等待时间。'},
 visual:{category:'视觉与操作',scenarios:['截图理解','界面问题分析','操作流程规划'],promptTip:'提供清晰截图与目标画面；实际操作仍需要 Antigravity 的工具支持与权限。',effortTip:'先用模型默认值；多画面比较或复杂操作规划再考虑提高强度。'},
 agentic:{category:'多步骤开发',scenarios:['工具协作','分步实现','代码回归检查'],promptTip:'把需求拆成可验收步骤，列出允许修改的文件与应执行的测试。',effortTip:'先用模型默认值；先改善任务拆分，再依难度调整强度。'},
 light:{category:'轻量任务',scenarios:['短问答','文本整理','简单改码'],promptTip:'一次给一个明确任务，指定输出格式，必要时附一个示例。',effortTip:'优先使用模型默认值或较低强度；若任务变复杂，可提高强度或改选模型。'}
};
const guideLabels={
 'zh-TW':{missing:'帳號模型清單尚未提供定位說明。',category:'依任務選用',scenarios:['小範圍試用','可驗證的任務'],promptTip:'提供明確輸入、預期輸出與驗收方式，先用小任務確認是否適合。',effortTip:'先使用模型預設；只選用此帳號模型清單提供的強度。',source:'定位依帳號模型清單翻譯；使用建議由 LMUGPT 整理，非效能排名。',fallbackSource:'定位保留帳號模型清單原文；通用使用建議由 LMUGPT 整理。'},
 en:{missing:'The account model list has not provided a description.',category:'Choose by task',scenarios:['Small trial tasks','Verifiable work'],promptTip:'Provide clear inputs, expected outputs and acceptance criteria. Start with a small task to check suitability.',effortTip:'Start with the model default. Use only the effort levels offered in your account model list.',source:'Positioning comes from your account model list. Usage suggestions are by LMUGPT, not performance rankings.',fallbackSource:'The original account model description is preserved. General usage suggestions are by LMUGPT.'},
 'zh-CN':{missing:'账号模型列表尚未提供定位说明。',category:'依任务选用',scenarios:['小范围试用','可验证的任务'],promptTip:'提供明确输入、预期输出与验收方式，先用小任务确认是否适合。',effortTip:'先使用模型默认值；只选用此账号模型列表提供的强度。',source:'定位依账号模型列表翻译；使用建议由 LMUGPT 整理，非性能排名。',fallbackSource:'定位保留账号模型列表原文；通用使用建议由 LMUGPT 整理。'}
};
export function modelGuide(m,locale='zh-TW'){
 const language=normalizeLocale(locale),labels=guideLabels[language];
 const entry=positions[m.slug];
 if(entry&&m.description?.trim()===entry[0]){
   const g=(language==='en'?englishGuidance:language==='zh-CN'?simplifiedGuidance:guidance)[entry[2]];
   const summary=language==='en'?entry[0]:language==='zh-CN'?simplifiedSummaries[m.slug]:entry[1];
   return {summary,...g,scenarios:[...g.scenarios],sourceLabel:labels.source};
 }
 return {summary:m.description||labels.missing,category:labels.category,scenarios:[...labels.scenarios],promptTip:labels.promptTip,effortTip:labels.effortTip,sourceLabel:labels.fallbackSource};
}
export function modelAdvice(m,locale='zh-TW'){
 const language=normalizeLocale(locale),g=modelGuide(m,language);
 return (language==='en'?'Suggested uses: ':language==='zh-CN'?'建议：':'建議：')+g.scenarios.join(language==='en'?', ':'、')+(language==='en'?'. ':'。')+g.promptTip+' '+g.effortTip;
}
