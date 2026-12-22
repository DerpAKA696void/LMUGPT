// Chat Completions -> Responses, with Antigravity retaining tool execution.
// Count only consecutive assistant batches reading the built-in Swarm guides.
// Leave user content, tool results and tool-call pairing intact.
export function skillReadStreak(messages){
 let spawned=false, streak=0;
 for(const m of messages){
   if(m.role==='user'){streak=0;continue;}
   if(m.role!=='assistant')continue;
   const calls=m.tool_calls||[];
   if(calls.some(c=>c.function.name==='swarm' && /"action"\s*:\s*"add"/.test(c.function.arguments)))spawned=true;
   const reads=spawned && calls.length && calls.every(c=>{
     if(c.function.name!=='read_file')return false;
     try{
       const path=JSON.parse(c.function.arguments)?.Path;
       return typeof path==='string' && /(?:^|[\\/])builtin[\\/]skills[\\/](?:native_swarm|swarm_pane)[\\/]SKILL\.md$/i.test(path);
     }catch{return false;}
   });
   streak=reads?streak+1:0;
 }
 return messages.at(-1)?.role==='tool'?streak:0;
}
export function translate(body,diagnostic={}) {
  if (!body.model || !Array.isArray(body.messages)) throw new Error('Invalid chat request');
  const input = [];
  // Per request only. Keep the full version whenever the file changes, including a revert.
  const reads = new Map(), last = new Map();
  diagnostic.deduplicatedReads = diagnostic.savedReadBytes = 0;
  for (const m of body.messages) {
    if (m.role === 'tool') {
      let output=typeof m.content==='string'?m.content:JSON.stringify(m.content);
      const args=reads.get(m.tool_call_id);
      reads.delete(m.tool_call_id);
      if(args){
        const previous=last.get(args);
        if(typeof m.content!=='string'||output.length<2048) last.delete(args);
        else if(previous?.text===output){
          output='[read_file returned identical content. See the full result for call '+previous.id+'.]';
          diagnostic.deduplicatedReads++;
          diagnostic.savedReadBytes+=Buffer.byteLength(previous.text)-Buffer.byteLength(output);
        }else last.set(args,{text:output,id:m.tool_call_id});
      }
      input.push({type:'function_call_output',call_id:m.tool_call_id,output});
      continue;
    }
    if (m.content) {
      const role = m.role === 'system' ? 'developer' : m.role;
      const content = typeof m.content === 'string' ? m.content : m.content.map(p => {
        if(p.type==='text') return {type:role==='assistant'?'output_text':'input_text',text:p.text};
        if(p.type==='image_url') return {type:'input_image',image_url:p.image_url.url};
        throw new Error('Unsupported content type');
      });
      input.push({role,content});
    }
    for(const t of m.tool_calls||[]){
      const {name,arguments:args}=t.function;
      if(process.env.LMUGPT_DEDUP_READS!=='0' && m.role==='assistant' && name==='read_file' &&
         typeof args==='string' && typeof t.id==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(t.id)) reads.set(t.id,args);
      input.push({type:'function_call',call_id:t.id,name,arguments:args});
    }
  }
  diagnostic.skillReadStreak=skillReadStreak(body.messages);
  if(diagnostic.skillReadStreak>=3){
    input.push({role:'developer',content:'Swarm efficiency hint: several consecutive reads of the built-in Swarm guides were observed. Reuse the existing guide text when sufficient. Check available board tools for progress or wait for worker updates rather than polling with file reads. Keep all required checks and user instructions.'});
  }
  const out={model:body.model,input,stream:true,store:false};
  if(body.tools?.length) out.tools=[{type:'namespace',name:'antigravity',description:'Tools executed locally by Antigravity',tools:body.tools.map(t=>({type:'function',name:t.function.name,description:t.function.description,parameters:t.function.parameters,strict:false}))}];
  if(body.reasoning_effort) out.reasoning={effort:body.reasoning_effort};
  if(body.service_tier==='priority') out.service_tier='priority';
  return out;
}
export async function* sse(stream) {
  const decoder=new TextDecoder(); let buffer='';
  for await(const bytes of stream){
    buffer=(buffer+decoder.decode(bytes,{stream:true})).replace(/\r\n/g,'\n');
    let i;
    while((i=buffer.indexOf('\n\n'))>=0){
      const block=buffer.slice(0,i);buffer=buffer.slice(i+2);
      const data=block.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
      if(data && data!=='[DONE]') yield JSON.parse(data);
    }
    if(buffer.length>8*1024*1024) throw new Error('Oversized stream event');
  }
}
export function chatUsage(response) {
  const usage=response?.usage;
  if(!usage||typeof usage!=='object'||Array.isArray(usage))return undefined;
  const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  // Details are subsets of the aggregate counts, not additional billed tokens.
  // Missing service measurements remain unknown, including the total.
  return {prompt_tokens:count(usage.input_tokens),completion_tokens:count(usage.output_tokens),total_tokens:count(usage.total_tokens),
    prompt_tokens_details:{cached_tokens:count(usage.input_tokens_details?.cached_tokens)},
    completion_tokens_details:{reasoning_tokens:count(usage.output_tokens_details?.reasoning_tokens)}};
}
export function mapper(model) {
  const calls=new Map();let completed=false,hasOutput=false;
  return {get completed(){return completed;},event(e){
    const chunk=(delta,finish_reason=null)=>({id:'chatcmpl-bridge',object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model,choices:[{index:0,delta,finish_reason}]});
    if(e.type==='response.output_text.delta'){if(e.delta)hasOutput=true;return chunk({content:e.delta});}
    if(e.type==='response.reasoning_summary_text.delta')return chunk({reasoning_content:e.delta});
    if(e.type==='response.output_item.added' && e.item.type==='function_call'){
      const index=calls.size;calls.set(e.item.id,index);
      return chunk({tool_calls:[{index,id:e.item.call_id,type:'function',function:{name:e.item.name.replace(/^antigravity\./,''),arguments:e.item.arguments||''}}]});
    }
    if(e.type==='response.function_call_arguments.delta'){
      if(!calls.has(e.item_id))throw new Error('Unknown tool call');
      return chunk({tool_calls:[{index:calls.get(e.item_id),function:{arguments:e.delta}}]});
    }
    if(['response.failed','response.incomplete','error'].includes(e.type)){
      const error=new Error('Inference did not complete');error.code=e.type==='response.incomplete'?'INCOMPLETE_RESPONSE':'UPSTREAM_FAILED';
      const reason=e.response?.incomplete_details?.reason||e.response?.error?.code||e.error?.code;
      error.reason=['max_output_tokens','content_filter','server_error','rate_limit_exceeded','invalid_prompt','insufficient_quota','subscription_sharing_usage_limit_exceeded','subscription_sharing_usage_unavailable'].includes(reason)?reason:'unspecified';throw error;
    }
    if(e.type==='response.completed'){if(!hasOutput&&!calls.size){const error=new Error('Empty response');error.code='EMPTY_RESPONSE';throw error;}completed=true;return {...chunk({},calls.size?'tool_calls':'stop'),usage:chatUsage(e.response)};}
    return null;
  }};
}
