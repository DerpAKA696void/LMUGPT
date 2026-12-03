import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {historyStore} from './diagnostics.mjs';
import {usageLedger,resolveScope} from './usage-ledger.mjs';
import {usagePreview} from './ui/usage.js';
// Isolate server module initialization from the user's account and usage files.
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-history-attribution-'));
const previous=process.env.LOCALAPPDATA;process.env.LOCALAPPDATA=temporary;
const {attributedHistory}=await import('./server.mjs');
if(previous===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=previous;
after(()=>{const resolved=path.resolve(temporary);if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep))throw Error('Unsafe fixture');fs.rmSync(resolved,{recursive:true,force:true});});
const parent='11111111-1111-1111-1111-111111111111',child='22222222-2222-2222-2222-222222222222',project='33333333-3333-3333-3333-333333333333';

test('late Swarm parent updates recent and forecast attribution exactly once without rewriting diagnostics',()=>{
 const database=path.join(temporary,'native.db'),file=path.join(temporary,'history.json'),db=new DatabaseSync(database);
 try{
  db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,project_id TEXT,parent_conversation_id TEXT)');
  const insert=db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?)');insert.run(child,'Private worker title','',parent);
  const resolve=(id,p)=>resolveScope(id,p,database),history=historyStore(file),ledger=usageLedger(path.join(temporary,'late-ledger.json'),[],{resolve});
  for(let i=0;i<3;i++){const row={id:'late-'+i,model:'gpt-test',conversationId:child,rootConversationId:null,projectId:null,inputTokens:10,outputTokens:2,completed:true,effort:'low',requestedTier:'default',prompt:'PRIVATE PROMPT'};history.add(row);ledger.add(row);}
  const original=fs.readFileSync(file,'utf8');
  const pending=attributedHistory(history.list(),{resolve});assert.ok(pending.every(row=>row.rootConversationId===null));assert.equal(ledger.list().pendingRequests,3);
  insert.run(parent,'Private root title',project,'');
  let calls=0;const rows=attributedHistory(history.list(),{resolve:(id,p)=>{calls++;return resolve(id,p);}});
  assert.equal(calls,1);assert.equal(rows.length,3);assert.equal(new Set(rows.map(row=>row.id)).size,3);assert.ok(rows.every(row=>row.conversationId===child&&row.rootConversationId===parent&&row.projectId===project));
  assert.equal(rows.filter(row=>(row.rootConversationId||row.conversationId)===parent).length,3);
  const preview=usagePreview(rows,{model:'gpt-test',effort:'low',conversationId:parent});assert.equal(preview.inputTokens,30);assert.equal(preview.sampleCount,3);assert.deepEqual(preview.forecast,{low:12,high:12});
  const usage=ledger.list();assert.equal(usage.pendingRequests,0);assert.equal(usage.groups.length,1);assert.equal(usage.groups[0].requests,3);assert.equal(usage.groups[0].inputTokens,preview.inputTokens);
  assert.deepEqual(attributedHistory(history.list(),{resolve}),rows);assert.equal(fs.readFileSync(file,'utf8'),original);assert.ok(history.list().every(row=>row.rootConversationId===null));assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|Private|title/);
 }finally{db.close();}
});

test('unresolved metadata preserves established scope and cannot invent or expose attribution',()=>{
 const rows=[{id:'known',conversationId:child,rootConversationId:parent,projectId:project,model:'gpt-test',inputTokens:4,outputTokens:1,prompt:'SECRET'}, {id:'legacy',model:'gpt-test',inputTokens:8,outputTokens:2}];
 const original=structuredClone(rows);
 for(const resolve of [()=>{throw Error('unavailable');},()=>({scopeStatus:'pending',rootConversationId:project,title:'SECRET'}),()=>({scopeStatus:'resolved',rootConversationId:'invalid',title:'SECRET'})]){
  const result=attributedHistory(rows,{resolve});assert.equal(result.length,2);assert.equal(result[0].rootConversationId,parent);assert.equal(result[0].projectId,project);assert.equal(result[1].rootConversationId,undefined);assert.doesNotMatch(JSON.stringify(result),/SECRET|prompt|title/);
 }
 assert.deepEqual(rows,original);
});
