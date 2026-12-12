import test from 'node:test';
import assert from 'node:assert/strict';
import {capabilities,modelGuide} from './settings.mjs';

const models=[
 ['gpt-6.2-sol','Fast, go-to model for coding and everyday work.'],
 ['gpt-6.3-astra','Our most capable and intuitive model.'],
 ['gpt-6.2-astra','Previous generation model for complex coding and professional work.'],
 ['gpt-6.1-terra','Efficient model that excels at visual understanding and computer use.'],
 ['gpt-6.1-sol','Previous generation model for coding and everyday work.'],
 ['gpt-6-astra','Previous generation model for complex coding and professional work.'],
 ['gpt-6-sol','Legacy model for coding and everyday work.'],
 ['gpt-6-luna','Fast and affordable model for easier tasks.'],
 ['gpt-5.6-sol','Legacy model for coding and everyday work.'],
 ['gpt-5.6-terra','Legacy balanced model for agentic coding.'],
 ['gpt-5.6-luna','Legacy fast model for simpler tasks.']
].map(([slug,description])=>({slug,description}));

test('all supported catalog descriptions have Chinese guidance and explicit source attribution',()=>{
 for(const model of models){
  const c=capabilities(model);
  assert.notEqual(c.guide.summary,model.description,model.slug);
  assert.match(c.guide.summary,/[\u4e00-\u9fff]/);
  assert.equal(c.description,model.description);
  assert.equal(typeof c.advice,'string');
  assert.ok(c.guide.scenarios.length>=2);
  assert.match(c.guide.sourceLabel,/非效能排名/);
 }
});

test('generation and specialized capabilities remain distinct',()=>{
 const byId=id=>modelGuide(models.find(m=>m.slug===id));
 assert.match(byId('gpt-6.1-sol').summary,/上一代/);
 assert.match(byId('gpt-6-sol').summary,/較早期/);
 assert.equal(byId('gpt-6.1-terra').category,'視覺與操作');
 assert.equal(byId('gpt-5.6-terra').category,'多步驟開發');
 assert.doesNotMatch(byId('gpt-5.6-terra').summary,/視覺/);
 assert.equal(byId('gpt-6.2-astra').category,'複雜推理');
 assert.equal(byId('gpt-6-luna').category,'輕量任務');
});

test('unknown models do not inherit abilities from their names',()=>{
 const guide=modelGuide({slug:'gpt-future-astra',description:'A new specialized model.'});
 assert.equal(guide.summary,'A new specialized model.');
 assert.equal(guide.category,'依任務選用');
 assert.match(guide.sourceLabel,/原文/);
});

test('changed source descriptions fall back to current source rather than stale positioning',()=>{
 const guide=modelGuide({slug:'gpt-6.1-terra',description:'Retired model; unavailable for new tasks.'});
 assert.equal(guide.summary,'Retired model; unavailable for new tasks.');
 assert.equal(guide.category,'依任務選用');
 assert.doesNotMatch(guide.promptTip,/截圖/);
});

test('missing descriptions and mutated response arrays do not invent or corrupt guidance',()=>{
 assert.match(modelGuide({slug:'gpt-6.2-sol'}).summary,/尚未提供/);
 const model=models[0],first=modelGuide(model);first.scenarios.push('unexpected');
 assert.ok(!modelGuide(model).scenarios.includes('unexpected'));
});
