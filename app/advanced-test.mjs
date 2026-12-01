import {sse} from './protocol.mjs';
import {randomUUID} from 'node:crypto';
// Only a fixed, local echo tool is executed. No model-selected commands or files.
export async function toolChain(call,model){
 const parentId=randomUUID(),ids=[];
 const tools=[{type:'function',function:{name:'lmugpt_echo',description:'Return the fixed connectivity marker.',parameters:{type:'object',properties:{},additionalProperties:false}}}];
 async function turn(messages){
  const response=await call({model,messages,tools,stream:true},parentId);ids.push(response.headers.get('x-request-id'));
  if(!response.ok)throw new Error('HTTP '+response.status);
  let text='',done=false;const calls=[];
  for await(const event of sse(response.body)){
   if(event.error)throw new Error(event.error.code||'STREAM_ERROR');
   for(const choice of event.choices||[]){if(choice.finish_reason)done=true;const delta=choice.delta||{};text+=delta.content||'';
    for(const c of delta.tool_calls||[]){calls[c.index]??={id:c.id,type:'function',function:{name:c.function?.name,arguments:''}};calls[c.index].function.arguments+=c.function?.arguments||'';}
   }
  }
  if(!done)throw new Error('INCOMPLETE_RESPONSE');return {text,calls};
 }
 try{
  const messages=[{role:'user',content:'Call lmugpt_echo once with {}. After receiving its result, reply exactly LMUGPT_TOOL_OK.'}];
  const first=await turn(messages);
  if(first.calls.length!==1||first.calls[0].function.name!=='lmugpt_echo'||JSON.stringify(JSON.parse(first.calls[0].function.arguments))!=='{}')throw new Error('TOOL_CALL_MISMATCH');
  messages.push({role:'assistant',content:first.text,tool_calls:first.calls},{role:'tool',tool_call_id:first.calls[0].id,content:'LMUGPT_TOOL_OK'});
  const final=await turn(messages);if(final.calls.length||final.text.trim()!=='LMUGPT_TOOL_OK')throw new Error('FINAL_RESPONSE_MISMATCH');
  return {parentId,ids,passed:true};
 }catch(error){return {parentId,ids,passed:false,code:/^(HTTP \d{3}|[A-Z_]+)$/.test(error.message)?error.message:'TEST_FAILED'};}
}
