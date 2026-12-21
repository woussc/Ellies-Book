import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blankBudget, exampleBudget} from '../app/book/model.mjs';
import {
 applyApprovedAgentProposal, budgetPeriodKey, normalizePeriodKey, reviewAgentProposal,
 validateAgentProposal, validateAndNormalizeAgentProposal,
} from '../app/book/agent-proposal-model.mjs';
import {clearAgentProposals, getAgentProposal, listAgentProposals, proposalSummary, saveAgentProposal} from '../app/book/agent-proposal-store.mjs';
import {createMcpAdapter} from '../app/book/ai-portal.mjs';

const now='2026-11-20T12:00:00.000Z';
const later='2026-11-20T12:05:00.000Z';
const validInput=operations=>({
 provider:'local-test-provider',model:'policy-fixture',inputHash:'a'.repeat(64),operations,
});
const memoryStorage=()=>{
 const map=new Map();
 return {map,storage:{
  getItem:key=>map.get(key)??null,
  setItem:(key,value)=>map.set(key,String(value)),
  removeItem:key=>{map.delete(key);},
  get length(){return map.size;},
  key:index=>[...map.keys()][index]??null,
 }};
};
const periodBudget=(period,startDate,endDate,base=exampleBudget())=>({
 ...base,period,startDate,endDate,created:true,
});
const approvedFor=(budget,operations)=>reviewAgentProposal(
 validateAndNormalizeAgentProposal(budget,validInput(operations),now),'approved','Shuai',later,
);
const exampleKey=budgetPeriodKey(exampleBudget());

test('budgetPeriodKey keeps ISO months and human period labels without requiring YYYY-MM',()=>{
 assert.equal(normalizePeriodKey('  November 2026  '),'2026-11');
 assert.equal(normalizePeriodKey('Q4 2026'),'Q4 2026');
 assert.equal(budgetPeriodKey(exampleBudget()),'2026-11|2026-11-01|2026-11-30');
 assert.equal(budgetPeriodKey(periodBudget('November 2026','2026-11-01','2026-11-30')),exampleKey);
 assert.equal(budgetPeriodKey(periodBudget('Q4 2026','2026-10-01','2026-12-31')),'Q4 2026|2026-10-01|2026-12-31');
 assert.equal(budgetPeriodKey(blankBudget('Household')),'');
 assert.equal(budgetPeriodKey({created:false,period:'',startDate:'',endDate:''}),'');
});

test('parseable month-year labels canonicalize to the same YYYY-MM key',()=>{
 for(const label of ['Nov 2026','November 2026','november 2026','NOV 2026','2026-11'])
  assert.equal(normalizePeriodKey(label),'2026-11',label);
 const keys=['Nov 2026','November 2026','november 2026','2026-11'].map(period=>budgetPeriodKey(periodBudget(period,'2026-11-01','2026-11-30')));
 assert.deepEqual([...new Set(keys)],[exampleKey]);
 const november=periodBudget('November 2026','2026-11-01','2026-11-30');
 const approved=approvedFor(periodBudget('Nov 2026','2026-11-01','2026-11-30'),[{type:'createCategory',name:'Gifts',amount:80}]);
 assert.equal(approved.periodKey,exampleKey);
 assert.equal(validateAgentProposal(november,approved).valid,true,JSON.stringify(validateAgentProposal(november,approved).errors));
});

test('same generic period labels with different dates never share a proposal key',()=>{
 const first=periodBudget('Q4','2026-10-01','2026-12-31');
 const second=periodBudget('Q4','2027-10-01','2027-12-31');
 const monthlyA=periodBudget('Monthly','2026-11-01','2026-11-30');
 const monthlyB=periodBudget('Monthly','2026-12-01','2026-12-31');
 assert.notEqual(budgetPeriodKey(first),budgetPeriodKey(second));
 assert.notEqual(budgetPeriodKey(monthlyA),budgetPeriodKey(monthlyB));
 const approved=approvedFor(first,[{type:'assignAllocation',categoryId:'category-1',amount:900}]);
 const before=structuredClone(second);
 assert.equal(validateAgentProposal(second,approved).valid,false);
 assert.throws(()=>applyApprovedAgentProposal(second,approved),/different budget period/);
 assert.deepEqual(second,before);
});

test('normalized proposals stamp the open budget period key',()=>{
 const budget=exampleBudget();
 const proposal=validateAndNormalizeAgentProposal(budget,validInput([{type:'assignAllocation',categoryId:'category-1',amount:950}]),now);
 assert.equal(proposal.validation.valid,true,JSON.stringify(proposal.validation.errors));
 assert.equal(proposal.periodKey,exampleKey);
 assert.equal(proposal.budgetPeriod,'2026-11');
});

test('an approved Period A allocation or category proposal is rejected on Period B and leaves Period B untouched',()=>{
 const periodA=periodBudget('2026-11','2026-11-01','2026-11-30');
 const periodB=periodBudget('2026-12','2026-12-01','2026-12-31');
 const before=structuredClone(periodB);
 for(const operations of [
  [{type:'assignAllocation',categoryId:'category-1',amount:950}],
  [{type:'createCategory',name:'Pet care',amount:120,owner:'Ari'}],
  [{type:'attachNote',targetType:'project',note:'November planning note'}],
 ]){
  const approved=approvedFor(periodA,operations);
  assert.equal(approved.periodKey,budgetPeriodKey(periodA));
  const validation=validateAgentProposal(periodB,approved);
  assert.equal(validation.valid,false);
  assert.match(JSON.stringify(validation.errors),/different budget period/);
  assert.throws(()=>applyApprovedAgentProposal(periodB,approved),/different budget period/);
  assert.deepEqual(periodB,before,'Period B stays untouched when a Period A proposal is refused');
 }
 const applied=applyApprovedAgentProposal(periodA,approvedFor(periodA,[{type:'assignAllocation',categoryId:'category-1',amount:950}]));
 assert.equal(applied.budget.categories.find(category=>category.id==='category-1').amount,950);
});

test('a legacy proposal missing periodKey is rejected on a created budget with a period',()=>{
 const budget=exampleBudget();
 const approved=approvedFor(budget,[{type:'assignAllocation',categoryId:'category-1',amount:950}]);
 const legacy={...approved};
 delete legacy.periodKey;
 const before=structuredClone(budget);
 const validation=validateAgentProposal(budget,legacy);
 assert.equal(validation.valid,false);
 assert.match(JSON.stringify(validation.errors),/different budget period/);
 assert.throws(()=>applyApprovedAgentProposal(budget,legacy),/different budget period/);
 assert.deepEqual(budget,before);
});

test('human period labels stay isolated the same way ISO months do',()=>{
 const november=periodBudget('November 2026','2026-11-01','2026-11-30');
 const december=periodBudget('December 2026','2026-12-01','2026-12-31');
 const approved=approvedFor(november,[{type:'createCategory',name:'Gifts',amount:80}]);
 assert.equal(approved.periodKey,budgetPeriodKey(november));
 assert.equal(validateAgentProposal(november,approved).valid,true);
 assert.equal(validateAgentProposal(december,approved).valid,false);
 const before=structuredClone(december);
 assert.throws(()=>applyApprovedAgentProposal(december,approved),/different budget period/);
 assert.deepEqual(december,before);
 const applied=applyApprovedAgentProposal(november,approved);
 assert.equal(applied.budget.categories.at(-1).name,'Gifts');
});

test('createProjectShell on an uncreated blank budget still applies and stamps the shell period',()=>{
 const shellBudget=blankBudget('Household');
 const input=validInput([
  {type:'createProjectShell',name:'Studio January',total:2400,period:'2027-01',startDate:'2027-01-01',endDate:'2027-01-31',profile:'Team'},
  {type:'createCategory',name:'Equipment',amount:500},
 ]);
 const proposal=validateAndNormalizeAgentProposal(shellBudget,input,now);
 assert.equal(proposal.validation.valid,true,JSON.stringify(proposal.validation.errors));
 assert.equal(proposal.periodKey,'2027-01|2027-01-01|2027-01-31');
 assert.equal(proposal.budgetPeriod,'2027-01');
 const result=applyApprovedAgentProposal(shellBudget,reviewAgentProposal(proposal,'approved','Shuai',later));
 assert.equal(result.budget.created,true);
 assert.equal(result.budget.period,'2027-01');
 assert.equal(result.budget.categories.at(-1).name,'Equipment');
});

test('an uncreated blank budget rejects a Period A category proposal and a mismatched shell period key',()=>{
 const blank=blankBudget('Household');
 const approved=approvedFor(exampleBudget(),[{type:'createCategory',name:'Pet care',amount:120}]);
 const before=structuredClone(blank);
 assert.equal(validateAgentProposal(blank,approved).valid,false);
 assert.match(JSON.stringify(validateAgentProposal(blank,approved).errors),/project-shell proposal/);
 assert.throws(()=>applyApprovedAgentProposal(blank,approved),/project-shell proposal|Invalid proposals|different budget period/);
 assert.deepEqual(blank,before);
 const shell=validateAndNormalizeAgentProposal(blank,validInput([
  {type:'createProjectShell',name:'Studio January',total:2400,period:'2027-01',startDate:'2027-01-01',endDate:'2027-01-31'},
 ]),now);
 const mismatched={...shell,periodKey:exampleKey};
 assert.equal(validateAgentProposal(blank,mismatched).valid,false);
 assert.match(JSON.stringify(validateAgentProposal(blank,mismatched).errors),/different budget period/);
});

test('proposal storage isolates the same project across periods and rejects a mismatched save',()=>{
 const {storage}=memoryStorage();
 const projectId='project-period-isolation';
 const periodABudget=periodBudget('2026-11','2026-11-01','2026-11-30');
 const periodBBudget=periodBudget('2026-12','2026-12-01','2026-12-31');
 const periodA=approvedFor(periodABudget,[{type:'assignAllocation',categoryId:'category-1',amount:900}]);
 const periodB=approvedFor(periodBBudget,[{type:'createCategory',name:'Travel',amount:40}]);
 saveAgentProposal(storage,projectId,periodA,budgetPeriodKey(periodABudget));
 saveAgentProposal(storage,projectId,periodB,budgetPeriodKey(periodBBudget));
 assert.deepEqual(listAgentProposals(storage,projectId,budgetPeriodKey(periodABudget)).map(proposal=>proposal.id),[periodA.id]);
 assert.deepEqual(listAgentProposals(storage,projectId,budgetPeriodKey(periodBBudget)).map(proposal=>proposal.id),[periodB.id]);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,budgetPeriodKey(periodABudget))?.id,periodA.id);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,budgetPeriodKey(periodBBudget)),null);
 assert.equal(getAgentProposal(storage,projectId,periodB.id,budgetPeriodKey(periodABudget)),null);
 assert.equal(proposalSummary(periodA).periodKey,budgetPeriodKey(periodABudget));
 assert.equal(proposalSummary(periodA).budgetPeriod,'2026-11');
 assert.throws(()=>saveAgentProposal(storage,projectId,periodA,budgetPeriodKey(periodBBudget)),/does not match the open budget period/);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,budgetPeriodKey(periodBBudget)),null);

 const human=memoryStorage();
 const november=periodBudget('November 2026','2026-11-01','2026-11-30');
 const december=periodBudget('December 2026','2026-12-01','2026-12-31');
 const novemberProposal=approvedFor(november,[{type:'attachNote',targetType:'project',note:'Keep November notes here'}]);
 const decemberProposal=approvedFor(december,[{type:'attachNote',targetType:'project',note:'Keep December notes here'}]);
 saveAgentProposal(human.storage,projectId,novemberProposal,budgetPeriodKey(november));
 saveAgentProposal(human.storage,projectId,decemberProposal,budgetPeriodKey(december));
 assert.equal(listAgentProposals(human.storage,projectId,budgetPeriodKey(november)).length,1);
 assert.equal(listAgentProposals(human.storage,projectId,budgetPeriodKey(december)).length,1);
 assert.equal(getAgentProposal(human.storage,projectId,novemberProposal.id,budgetPeriodKey(december)),null);
});

test('an explicit empty period keeps uncreated-budget shell proposals in the same bucket',()=>{
 const {map,storage}=memoryStorage();
 const blank=blankBudget('Household');
 const proposal=validateAndNormalizeAgentProposal(blank,validInput([
  {type:'createProjectShell',name:'Studio January',total:2400,period:'2027-01',startDate:'2027-01-01',endDate:'2027-01-31'},
 ]),now);
 saveAgentProposal(storage,blank.id,proposal,budgetPeriodKey(blank));
 assert.equal([...map.keys()].some(key=>key===`ellies-book:agent-proposals:v1:${blank.id}`),true);
 assert.equal(listAgentProposals(storage,blank.id,budgetPeriodKey(blank))[0].id,proposal.id);
 assert.equal(getAgentProposal(storage,blank.id,proposal.id,budgetPeriodKey(blank))?.id,proposal.id);
 assert.equal(listAgentProposals(storage,blank.id,proposal.periodKey).length,0);

 const mcpStore=memoryStorage();
 const mcp=createMcpAdapter(blank,{proposalAccess:true,storage:mcpStore.storage});
 const created=mcp.callTool('create_board_proposal',{operations:[
  {type:'createProjectShell',name:'Studio January',total:2400,period:'January 2027',startDate:'2027-01-01',endDate:'2027-01-31'},
 ],agent:'connector-test',model:'agent-v1'}).structuredContent;
 assert.equal(created.stored,true,JSON.stringify(created.validation));
 const listed=mcp.callTool('list_proposals',{}).structuredContent.proposals;
 assert.equal(listed.length,1);
 assert.equal(listed[0].id,created.proposal.id);
 assert.equal(mcp.callTool('get_proposal',{id:created.proposal.id}).structuredContent.proposal.id,created.proposal.id);
});

test('legacy two-argument store callers still read and write the v1 project bucket',()=>{
 const {map,storage}=memoryStorage();
 const proposal={id:'APLEGACY01',createdAt:now};
 saveAgentProposal(storage,'legacy-project',proposal);
 assert.equal([...map.keys()].some(key=>key==='ellies-book:agent-proposals:v1:legacy-project'),true);
 assert.equal(listAgentProposals(storage,'legacy-project')[0].id,'APLEGACY01');
 assert.equal(getAgentProposal(storage,'legacy-project','APLEGACY01')?.id,'APLEGACY01');
 assert.equal(listAgentProposals(storage,'legacy-project',exampleKey).length,0);
});

test('v2 lists drop unstamped proposals and ignore budgetPeriod when matching periodKey',()=>{
 const {storage}=memoryStorage();
 const budget=exampleBudget(),key=budgetPeriodKey(budget);
 const bucket=`ellies-book:agent-proposals:v2:${encodeURIComponent(budget.id)}:${encodeURIComponent(key)}`;
 storage.setItem(bucket,JSON.stringify([
  {id:'APSTAMPED1',createdAt:now,periodKey:key,budgetPeriod:'2026-11'},
  {id:'APUNSTAMP1',createdAt:now,budgetPeriod:key},
  {id:'APWRONGKEY',createdAt:now,periodKey:'2026-12|2026-12-01|2026-12-31',budgetPeriod:key},
 ]));
 assert.deepEqual(listAgentProposals(storage,budget.id,key).map(proposal=>proposal.id),['APSTAMPED1']);
 assert.equal(normalizePeriodKey('x'.repeat(200)).length,128);
});

test('clearAgentProposals removes both v1 and v2 buckets for a project',()=>{
 const {map,storage}=memoryStorage();
 const budget=exampleBudget(),key=budgetPeriodKey(budget);
 saveAgentProposal(storage,'example',{id:'APV1CLEAR',createdAt:now});
 saveAgentProposal(storage,'example',{id:'APV2CLEAR',createdAt:now,periodKey:key},key);
 saveAgentProposal(storage,'other',{id:'APKEEPME',createdAt:now,periodKey:key},key);
 clearAgentProposals(storage,'example');
 assert.equal(listAgentProposals(storage,'example').length,0);
 assert.equal(listAgentProposals(storage,'example',key).length,0);
 assert.equal(getAgentProposal(storage,'other','APKEEPME',key)?.id,'APKEEPME');
 assert.equal([...map.keys()].some(item=>item.includes('example')),false);
});

test('agent input sheet and page callers reset proposal state when the period key changes',()=>{
 const sheet=readFileSync(new URL('../app/book/agent-input-sheet.tsx',import.meta.url),'utf8');
 const app=readFileSync(new URL('../app/book/budget-app.tsx',import.meta.url),'utf8');
 const mcp=readFileSync(new URL('../scripts/ellies-book-mcp.mjs',import.meta.url),'utf8');
 assert.match(sheet,/const periodKey = budgetPeriodKey\(budget\)/);
 assert.match(sheet,/\[budget\.id, periodKey, configureOnly\]/);
 assert.match(sheet,/refresh\(\);\s*const interval = window\.setInterval\(refresh, 1500\)/);
 assert.match(sheet,/useState<Generated \| null>\(null\)/);
 assert.match(app,/<AgentInputSheet budget=\{budget\} key=\{`\$\{budget\.id\}:\$\{budgetPeriodKey\(budget\)\}`\}/);
 assert.match(app,/book\.captureDraft\(\{kind:"agent",proposal\}, \[\], budget\.id, periodId\(budget\)\)/);
 assert.match(mcp,/periodKey: budgetPeriodKey\(snapshot\)/);
});
