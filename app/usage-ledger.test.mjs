import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {usageLedger,resolveScope,identity} from './usage-ledger.mjs';import {usagePreview} from './ui/usage.js';
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',p='33333333-3333-3333-3333-333333333333';
function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lmugpt-scopes-'));try{fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
test('cumulative ledger separates projects/conversations/models and survives history rollover/restart',()=>fixture(dir=>{const file=path.join(dir,'ledger.json');let ledger=usageLedger(file,[{id:'old',model:'gpt-test',inputTokens:10,outputTokens:2}]);for(let i=0;i<250;i++)ledger.add({id:String(i),model:'gpt-test',projectId:p,conversationId:a,inputTokens:2,outputTokens:1,prompt:'NEVER SAVE'});ledger.add({id:'other',model:'gpt-test',projectId:p,conversationId:b,inputTokens:8,outputTokens:2});ledger=usageLedger(file);ledger.add({id:'0',model:'gpt-test',projectId:p,conversationId:a,inputTokens:2,outputTokens:1});const groups=ledger.list().groups;assert.equal(groups.find(g=>g.conversationId===a).inputTokens,500);assert.equal(groups.find(g=>g.conversationId===b).inputTokens,8);assert.equal(groups.find(g=>g.conversationId===null).inputTokens,10);assert.ok(!fs.readFileSync(file,'utf8').includes('NEVER SAVE'));}));
test('incomplete usage remains unknown and subsets are not added to totals',()=>fixture(dir=>{const ledger=usageLedger(path.join(dir,'l.json'));ledger.add({id:'x',model:'gpt-test',inputTokens:100,outputTokens:10,cachedInputTokens:80,reasoningTokens:5});ledger.add({id:'y',model:'gpt-test',inputTokens:null,outputTokens:null});const g=ledger.list().groups[0];assert.equal(g.inputTokens,100);assert.equal(g.outputTokens,10);assert.equal(g.unknown,1);}));
test('read-only native metadata associates child with root and inherited project',()=>fixture(dir=>{const file=path.join(dir,'native.db');const db=new DatabaseSync(file);db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT,title TEXT,project_id TEXT,parent_conversation_id TEXT)');const q=db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?)');q.run(a,'Main',p,'');q.run(b,'Worker','',a);db.close();const scope=resolveScope(b,null,file);assert.equal(scope.conversationId,b);assert.equal(scope.rootConversationId,a);assert.equal(scope.projectId,p);assert.equal(scope.title,'Main');assert.equal(identity('../private'),null);assert.equal(resolveScope(a,null,file+'.missing').projectId,null);}));
test('forecast samples follow selected scope instead of mixing projects',()=>{const rows=[{model:'gpt-test',projectId:p,rootConversationId:a,inputTokens:5,outputTokens:2},{model:'gpt-test',projectId:p,rootConversationId:b,inputTokens:100,outputTokens:10}];assert.equal(usagePreview(rows,{model:'gpt-test',projectId:p,conversationId:a}).inputTokens,5);} );

test('malformed and incomplete ledgers stay untouched while accounting reports unavailable',()=>fixture(dir=>{
 for(const [i,contents]of ['{"version":',JSON.stringify({version:1,groups:[],seen:[]}),JSON.stringify({version:2,startedAt:new Date().toISOString(),groups:[{}],pending:[],seen:[]})].entries()){
  const file=path.join(dir,`${i}.json`);fs.writeFileSync(file,contents);const ledger=usageLedger(file,[{id:'seed',model:'gpt-test',inputTokens:1,outputTokens:1}]);
  assert.equal(ledger.list().status,'unavailable');assert.equal(ledger.list().errorCode,'USAGE_LEDGER_INVALID');assert.deepEqual(ledger.list().groups,[]);
  assert.doesNotThrow(()=>ledger.add({id:'new',model:'gpt-test',inputTokens:10,outputTokens:2}));assert.equal(fs.readFileSync(file,'utf8'),contents);assert.ok(!fs.readdirSync(dir).some(name=>name.endsWith('.tmp')));
 }
}));

test('write failure disables accounting without throwing from add or list',()=>fixture(dir=>{
 const ledger=usageLedger(path.join(dir,'missing-directory','ledger.json'));
 assert.equal(ledger.list().status,'unavailable');assert.equal(ledger.list().errorCode,'USAGE_LEDGER_IO');assert.doesNotThrow(()=>ledger.add({id:'new'}));
}));

test('late parent metadata merges pending Swarm totals exactly once across restarts',()=>fixture(dir=>{
 const dbfile=path.join(dir,'native.db'),file=path.join(dir,'ledger.json');const db=new DatabaseSync(dbfile);
 db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,project_id TEXT,parent_conversation_id TEXT)');const q=db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?)');q.run(b,'Worker','',a);
 const resolve=(id,project)=>resolveScope(id,project,dbfile);const firstScope=resolve(b);assert.equal(firstScope.scopeStatus,'pending');assert.equal(firstScope.rootConversationId,null);
 let ledger=usageLedger(file,[],{resolve});ledger.add({id:'first',model:'gpt-test',...firstScope,inputTokens:10,outputTokens:2});
 assert.equal(ledger.list().pendingRequests,1);assert.equal(ledger.list().groups[0].scopeStatus,'pending');assert.equal(ledger.list().groups[0].conversationId,b);
 ledger=usageLedger(file,[],{resolve});q.run(a,'Coordinator',p,'');
 ledger.add({id:'second',model:'gpt-test',...resolve(b),inputTokens:20,outputTokens:3});
 const result=ledger.list();assert.equal(result.pendingRequests,0);assert.equal(result.groups.length,1);assert.equal(result.groups[0].conversationId,a);assert.equal(result.groups[0].projectId,p);assert.equal(result.groups[0].inputTokens,30);assert.equal(result.groups[0].requests,2);
 ledger=usageLedger(file,[{id:'first',model:'gpt-test',...firstScope,inputTokens:10,outputTokens:2}],{resolve});ledger.add({id:'second',model:'gpt-test',...resolve(b),inputTokens:20,outputTokens:3});assert.equal(ledger.list().groups[0].requests,2);assert.equal(ledger.list().groups[0].inputTokens,30);db.close();
}));

test('polling reconciles pending aggregates without a new request and retains unknown measurements',()=>fixture(dir=>{
 let ready=false;const resolve=id=>({conversationId:id,rootConversationId:ready?a:null,scopeStatus:ready?'resolved':'pending',projectId:ready?p:null,title:'Root'});const file=path.join(dir,'ledger.json');let ledger=usageLedger(file,[],{resolve});
 for(let i=0;i<250;i++)ledger.add({id:`pending-${i}`,model:'gpt-test',conversationId:b,inputTokens:2,outputTokens:1,prompt:'SECRET'});
 ledger.add({id:'missing-usage',model:'gpt-test',conversationId:b});const stored=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(stored.pending.length,1);assert.equal(stored.pending[0].requests,251);assert.ok(!JSON.stringify(stored).includes('SECRET'));
 ready=true;assert.equal(ledger.list().groups[0].inputTokens,500);assert.equal(ledger.list().groups[0].unknown,1);assert.equal(ledger.list().pendingRequests,0);
 ledger=usageLedger(file,[],{resolve});assert.equal(ledger.list().groups[0].requests,251);
}));

test('v1 migration repairs previously split child totals without losing legacy unclassified usage',()=>fixture(dir=>{
 const group=(conversationId,inputTokens)=>({conversationId,projectId:null,model:'gpt-test',requests:1,measured:1,unknown:0,inputTokens,outputTokens:1,cachedInputTokens:0,reasoningTokens:0});
 const file=path.join(dir,'ledger.json');fs.writeFileSync(file,JSON.stringify({version:1,startedAt:new Date().toISOString(),groups:[group(b,10),group(a,20),group(null,40)],seen:['one','two','old']}));
 const resolve=id=>({conversationId:id,rootConversationId:a,scopeStatus:'resolved',projectId:p,title:'Root'});
 const ledger=usageLedger(file,[],{resolve});const groups=ledger.list().groups;assert.equal(groups.length,2);assert.equal(groups.find(g=>g.conversationId===a).inputTokens,30);assert.equal(groups.find(g=>g.conversationId===null).inputTokens,40);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).version,2);
}));

test('missing, cyclic and malformed ancestry remains pending instead of inventing a root',()=>fixture(dir=>{
 const file=path.join(dir,'native.db'),db=new DatabaseSync(file);db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,project_id TEXT,parent_conversation_id TEXT)');const q=db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?)');q.run(a,'A','',b);q.run(b,'B','',a);
 for(const id of [a,p]){const scope=resolveScope(id,null,file);assert.equal(scope.rootConversationId,null);assert.equal(scope.scopeStatus,'pending');}
 db.prepare('UPDATE conversation_summaries SET parent_conversation_id=? WHERE conversation_id=?').run('invalid',a);assert.equal(resolveScope(a,null,file).scopeStatus,'pending');assert.equal(resolveScope(null,null,file).scopeStatus,'unclassified');db.close();
}));


test('late native titles refresh existing conversation labels without changing usage or ledger bytes',()=>fixture(dir=>{
 const dbfile=path.join(dir,'native.db'),file=path.join(dir,'ledger.json'),db=new DatabaseSync(dbfile);
 db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,project_id TEXT,parent_conversation_id TEXT,workspace_uris TEXT)');
 db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?,?)').run(a,'',p,'','["file:///e:/Readable%20project"]');
 const resolve=(id,project)=>resolveScope(id,project,dbfile),ledger=usageLedger(file,[],{resolve});ledger.add({id:'one',model:'gpt-test',conversationId:a,inputTokens:42,outputTokens:7});
 assert.equal(ledger.list().groups[0].title,'');const before=fs.readFileSync(file,'utf8');
 db.prepare('UPDATE conversation_summaries SET title=? WHERE conversation_id=?').run('Conversation renamed later',a);
 const group=ledger.list().groups[0];assert.equal(group.title,'Conversation renamed later');assert.equal(group.projectName,'Readable project');assert.equal(group.conversationId,a);assert.equal(group.inputTokens,42);assert.equal(group.outputTokens,7);assert.equal(group.requests,1);assert.equal(fs.readFileSync(file,'utf8'),before);
 db.prepare('UPDATE conversation_summaries SET title=? WHERE conversation_id=?').run('Second title',a);assert.equal(ledger.list().groups[0].title,'Second title');assert.equal(fs.readFileSync(file,'utf8'),before);db.close();
}));
