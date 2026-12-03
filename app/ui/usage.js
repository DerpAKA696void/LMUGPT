// Observed tokens are not a currency or a ChatGPT quota conversion.
export function usagePreview(history=[],{model,effort='default',tier='default',planned=1,projectId='all',conversationId='all'}={}){
 const rows=history.filter(r=>r.model===model&&(projectId==='all'||(r.projectId||'unknown')===projectId)&&(conversationId==='all'||(r.rootConversationId||r.conversationId||'unknown')===conversationId)),known=rows.filter(r=>Number.isFinite(r.inputTokens)&&r.inputTokens>=0&&Number.isFinite(r.outputTokens)&&r.outputTokens>=0);
 const sum=k=>known.reduce((n,r)=>n+(Number.isFinite(r[k])&&r[k]>=0?r[k]:0),0);
 const samples=known.filter(r=>r.completed&&r.effort===effort&&r.requestedTier===tier).slice(-20);
 const count=Number.isInteger(planned)?Math.min(100,Math.max(1,planned)):1;
 const values=samples.map(r=>r.inputTokens+r.outputTokens).sort((a,b)=>a-b);
 return {requests:rows.length,measured:known.length,unknown:rows.length-known.length,inputTokens:sum('inputTokens'),outputTokens:sum('outputTokens'),cachedTokens:sum('cachedInputTokens'),reasoningTokens:sum('reasoningTokens'),sampleCount:samples.length,planned:count,forecast:samples.length>=3?{low:values[0]*count,high:values.at(-1)*count}:null,remainingQuota:null,money:null};
}
