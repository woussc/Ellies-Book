import test from 'node:test';
import assert from 'node:assert/strict';
import {blankBudget, exampleBudget} from '../app/book/model.mjs';
import {
 applyApprovedAgentProposal, budgetPeriodKey, normalizePeriodKey, reviewAgentProposal,
 validateAgentProposal, validateAndNormalizeAgentProposal,
} from '../app/book/agent-proposal-model.mjs';
import {getAgentProposal, listAgentProposals, proposalSummary, saveAgentProposal} from '../app/book/agent-proposal-store.mjs';

const now='2026-11-20T12:00:00.000Z';
const later='2026-11-20T12:05:00.000Z';
const validInput=operations=>({
 provider:'local-test-provider',model:'policy-fixture',inputHash:'a'.repeat(64),operations,
});
const memoryStorage=()=>{
 const map=new Map();
 return {map,storage:{getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value))}};
};
const periodBudget=(period,startDate,endDate,base=exampleBudget())=>({
 ...base,period,startDate,endDate,created:true,
});
const approvedFor=(budget,operations)=>reviewAgentProposal(
 validateAndNormalizeAgentProposal(budget,validInput(operations),now),'approved','Shuai',later,
);

test('budgetPeriodKey keeps ISO months and human period labels without requiring YYYY-MM',()=>{
 assert.equal(normalizePeriodKey('  November 2026  '),'November 2026');
 assert.equal(normalizePeriodKey('Q4 2026'),'Q4 2026');
 assert.equal(budgetPeriodKey(exampleBudget()),'2026-11');
 assert.equal(budgetPeriodKey(periodBudget('November 2026','2026-11-01','2026-11-30')),'November 2026');
 assert.equal(budgetPeriodKey(periodBudget('Q4 2026','2026-10-01','2026-12-31')),'Q4 2026');
 assert.equal(budgetPeriodKey(blankBudget('Household')),'');
 assert.equal(budgetPeriodKey({created:false,period:'',startDate:'',endDate:''}),'');
});

test('normalized proposals stamp the open budget period key',()=>{
 const budget=exampleBudget();
 const proposal=validateAndNormalizeAgentProposal(budget,validInput([{type:'assignAllocation',categoryId:'category-1',amount:950}]),now);
 assert.equal(proposal.validation.valid,true,JSON.stringify(proposal.validation.errors));
 assert.equal(proposal.periodKey,'2026-11');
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
  assert.equal(approved.periodKey,'2026-11');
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
 assert.equal(approved.periodKey,'November 2026');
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
 assert.equal(proposal.periodKey,'2027-01');
 assert.equal(proposal.budgetPeriod,'2027-01');
 const result=applyApprovedAgentProposal(shellBudget,reviewAgentProposal(proposal,'approved','Shuai',later));
 assert.equal(result.budget.created,true);
 assert.equal(result.budget.period,'2027-01');
 assert.equal(result.budget.categories.at(-1).name,'Equipment');
});

test('proposal storage isolates the same project across periods and rejects a mismatched save',()=>{
 const {storage}=memoryStorage();
 const projectId='project-period-isolation';
 const periodA=approvedFor(periodBudget('2026-11','2026-11-01','2026-11-30'),[{type:'assignAllocation',categoryId:'category-1',amount:900}]);
 const periodB=approvedFor(periodBudget('2026-12','2026-12-01','2026-12-31'),[{type:'createCategory',name:'Travel',amount:40}]);
 saveAgentProposal(storage,projectId,periodA,'2026-11');
 saveAgentProposal(storage,projectId,periodB,'2026-12');
 assert.deepEqual(listAgentProposals(storage,projectId,'2026-11').map(proposal=>proposal.id),[periodA.id]);
 assert.deepEqual(listAgentProposals(storage,projectId,'2026-12').map(proposal=>proposal.id),[periodB.id]);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,'2026-11')?.id,periodA.id);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,'2026-12'),null);
 assert.equal(getAgentProposal(storage,projectId,periodB.id,'2026-11'),null);
 assert.equal(proposalSummary(periodA).periodKey,'2026-11');
 assert.equal(proposalSummary(periodA).budgetPeriod,'2026-11');
 assert.throws(()=>saveAgentProposal(storage,projectId,periodA,'2026-12'),/does not match the open budget period/);
 assert.equal(getAgentProposal(storage,projectId,periodA.id,'2026-12'),null);

 const human=memoryStorage();
 const november=approvedFor(periodBudget('November 2026','2026-11-01','2026-11-30'),[{type:'attachNote',targetType:'project',note:'Keep November notes here'}]);
 const december=approvedFor(periodBudget('December 2026','2026-12-01','2026-12-31'),[{type:'attachNote',targetType:'project',note:'Keep December notes here'}]);
 saveAgentProposal(human.storage,projectId,november,'November 2026');
 saveAgentProposal(human.storage,projectId,december,'December 2026');
 assert.equal(listAgentProposals(human.storage,projectId,'November 2026').length,1);
 assert.equal(listAgentProposals(human.storage,projectId,'December 2026').length,1);
 assert.equal(getAgentProposal(human.storage,projectId,november.id,'December 2026'),null);
});

test('legacy two-argument store callers still read and write the v1 project bucket',()=>{
 const {map,storage}=memoryStorage();
 const proposal={id:'APLEGACY01',createdAt:now};
 saveAgentProposal(storage,'legacy-project',proposal);
 assert.equal([...map.keys()].some(key=>key==='ellies-book:agent-proposals:v1:legacy-project'),true);
 assert.equal(listAgentProposals(storage,'legacy-project')[0].id,'APLEGACY01');
 assert.equal(getAgentProposal(storage,'legacy-project','APLEGACY01')?.id,'APLEGACY01');
 assert.equal(listAgentProposals(storage,'legacy-project','2026-11').length,0);
});
