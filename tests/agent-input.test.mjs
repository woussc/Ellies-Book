import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleBudget} from '../app/book/model.mjs';
import {normalizeAiProviderProfile, validateAiEndpoint, validateAiProviderProfile, aiProviderRequest, aiProviderResponseText, callAiProvider} from '../app/book/ai-provider-model.mjs';
import {buildAgentInputRequest, compactAgentContext, generateAgentProposal, parseAgentOperations} from '../app/book/agent-input-model.mjs';

const profileInput={name:'Local model',kind:'local-http',endpoint:'http://127.0.0.1:11434',model:'test-model',visionEnabled:true};

test('provider profiles validate endpoints and never store secrets in profile data',()=>{
 const profile=normalizeAiProviderProfile(profileInput,'2026-11-20T00:00:00.000Z');
 assert.equal(profile.name,'Local model');
 assert.equal(profile.persistKey,false);
 assert.ok(!JSON.stringify(profile).includes('sk-test'));
 assert.equal(validateAiEndpoint('http://example.com','local-http').valid,false);
 assert.equal(validateAiEndpoint('https://example.com','openai-compatible').valid,true);
 assert.equal(validateAiEndpoint('https://user:pass@example.com','openai-compatible').valid,false);
 assert.equal(validateAiProviderProfile({...profileInput,customHeaders:{'bad\nname':'x'}}).valid,false);
 assert.equal(validateAiProviderProfile({...profileInput,customHeaders:{authorization:'Bearer hidden'}}).valid,false);
 assert.equal(validateAiProviderProfile({...profileInput,customHeaders:{Accept:'application/json'}}).valid,true);
 assert.equal(validateAiProviderProfile({...profileInput,customHeaders:{'OpenAI-Organization':'org-example'}}).valid,false);
});

test('provider requests normalize OpenAI-compatible v1 endpoints and parse responses',()=>{
 const profile=normalizeAiProviderProfile({...profileInput,kind:'openai-compatible',endpoint:'https://api.example.com/v1'},'2026-11-20T00:00:00.000Z');
 const request=aiProviderRequest(profile,'secret-key',[{role:'user',content:'hello'}],{json:true});
 assert.equal(request.url,'https://api.example.com/v1/chat/completions');
 assert.equal(request.init.headers.authorization,'Bearer secret-key');
 assert.equal(aiProviderResponseText(profile,{choices:[{message:{content:'ok'}}]}),'ok');
 const anthropic=normalizeAiProviderProfile({...profileInput,kind:'anthropic-compatible',endpoint:'https://api.anthropic.com'},'2026-11-20T00:00:00.000Z');
 assert.equal(aiProviderResponseText(anthropic,{content:[{type:'text',text:'answer'}]}),'answer');
});

test('compact generation context is token-bounded and notes are opt-in',()=>{
 const budget=exampleBudget();
 const summary=compactAgentContext(budget,'summary'),entries=compactAgentContext(budget,'entries'),notes=compactAgentContext(budget,'notes');
 assert.equal(summary.expenses,undefined);
 assert.ok(entries.expenses.length<=20);
 assert.ok(notes.projectNotes.includes('November intention'));
 const request=buildAgentInputRequest(budget,'Create a careful grocery plan','summary');
 assert.ok(request.payloadBytes<12000,`summary context stayed bounded: ${request.payloadBytes}`);
 assert.match(request.system,/Never delete/);
 assert.match(request.user,/Exact local context/);
});

test('mock provider generation returns a validated proposal and token metrics without writes',()=>{
 const budget=exampleBudget(),before=structuredClone(budget);
 const operations=[{type:'createPlannedExpense',description:'Weekly groceries',amount:120,date:'2026-11-21',categoryId:'category-1'}];
 const fetcher=async(url,init)=>{
  assert.equal(url,'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(init.headers.authorization,'Bearer secret-key');
  return {ok:true,status:200,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({operations})}}]})};
 };
 const provider=normalizeAiProviderProfile(profileInput,'2026-11-20T00:00:00.000Z');
 const result=generateAgentProposal({budget,prompt:'Plan groceries',scope:'summary',provider,key:'secret-key',fetcher});
 return result.then(({proposal,responseMetrics})=>{
  assert.equal(proposal.validation.valid,true,JSON.stringify(proposal.validation.errors));
  assert.equal(proposal.provider,'Local model');
  assert.equal(proposal.reviewState,'proposed');
  assert.ok(responseMetrics.requestBytes>0);
  assert.ok(responseMetrics.approxInputTokens<3000);
  assert.ok(!JSON.stringify(proposal).includes('secret-key'));
  assert.deepEqual(budget,before);
 });
});

test('proposal JSON parsing accepts fenced JSON but rejects prose',()=>{
 assert.deepEqual(parseAgentOperations('```json\n{"operations":[{"type":"createCategory","name":"Pets"}]}\n```'),[{type:'createCategory',name:'Pets'}]);
 assert.throws(()=>parseAgentOperations('I cannot help'),/not valid proposal JSON/);
});

test('new-board generation requires an explicit project shell operation',async()=>{
 const operations=[{type:'createCategory',name:'Pets',amount:20}];
 const fetcher=async()=>({ok:true,status:200,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({operations})}}]})});
 const provider=normalizeAiProviderProfile(profileInput,'2026-11-20T00:00:00.000Z');
 const result=await generateAgentProposal({budget:exampleBudget(),prompt:'new board',provider,key:'',fetcher,requireProjectShell:true});
 assert.equal(result.proposal.validation.valid,false);
 assert.match(JSON.stringify(result.proposal.validation.errors),/createProjectShell/);
});

test('provider responses are size-bounded and notes context is explicitly truncated',async()=>{
 const provider=normalizeAiProviderProfile(profileInput,'2026-11-20T00:00:00.000Z');
 await assert.rejects(()=>callAiProvider(provider,'',[{role:'user',content:'x'}],{},async()=>({ok:true,status:200,headers:new Headers({'content-length':'300000'}),text:async()=>'{}'})),/too large/);
 await assert.rejects(()=>callAiProvider(provider,'',[{role:'user',content:'x'}],{timeoutMs:5},async(url,init)=>({ok:true,status:200,headers:new Headers(),body:{getReader:()=>({read:()=>new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})))),cancel:async()=>{}})}})),/did not answer within/);
 const budget={...exampleBudget(),notes:'x'.repeat(5000)};
 const notes=compactAgentContext(budget,'notes');
 assert.ok(notes.projectNotes.length<4100);
 assert.equal(notes.notesTruncated,true);
});

test('notes scope includes truncated income notes for income AI assist',()=>{
 const budget={...exampleBudget(),incomeEntries:[{id:'IN0001',description:'Invoice',amount:500,date:'2026-11-20',status:'received',source:'Client',stream:'Freelance',notes:'x'.repeat(700)}]};
 const notes=compactAgentContext(budget,'notes');
 assert.equal(notes.incomeNotes.IN0001.length,500);
 assert.equal(compactAgentContext(budget,'entries').incomeNotes,undefined);
});
