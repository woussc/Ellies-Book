import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceProfile,blankBudget,exampleBudget,incomeTotals,parseBook,serializeBook,totals,validateBudget} from '../app/book/model.mjs';
import {addIncome,advanceIncome,editIncome,removeIncome} from '../app/book/income-model.mjs';
import {openPeriod} from '../app/book/repeat-model.mjs';
import {recordProjectActivity} from '../app/book/activity-model.mjs';

test('income entries are an explicit audited ledger separate from expenses',()=>{
 const original=exampleBudget(),expenseFacts=JSON.stringify(original.expenses),expenseTotals=totals(original);
 let budget=addIncome(original,{id:'salary-nov',source:'Employer',stream:'Salary',description:'November salary',amount:4200,status:'received',date:'2026-11-01',notes:'Net pay'});
 budget=addIncome(budget,{id:'invoice-nov',source:'Client',stream:'Studio',description:'Studio invoice',amount:800,status:'expected',date:'2026-11-25'});
 assert.equal(JSON.stringify(budget.expenses),expenseFacts);
 assert.deepEqual(totals(budget),expenseTotals,'income never changes expense lifecycle totals');
 assert.deepEqual(incomeTotals(budget),{expected:800,received:4200,count:2});
 assert.equal(budget.events.at(-1).after.id,'invoice-nov');
 const restored=parseBook(serializeBook(budget));
 assert.deepEqual(restored.incomeEntries,budget.incomeEntries);
 budget=advanceIncome(budget,'invoice-nov');
 assert.equal(budget.incomeEntries.find(e=>e.id==='invoice-nov').status,'received');
 assert.deepEqual(budget.incomeEntries.find(e=>e.id==='invoice-nov').history,['expected','received']);
 budget=editIncome(budget,'salary-nov',{amount:4300,stream:'Payroll'});
 assert.equal(budget.incomeEntries.find(e=>e.id==='salary-nov').amount,4300);
 assert.match(budget.events.at(-1).text,/Corrected income November salary/);
 budget=removeIncome(budget,'invoice-nov');
 assert.equal(incomeTotals(budget).count,1);
 assert.equal(budget.events.at(-1).after,null);
 assert.equal(budget.events.at(-1).before.id,'invoice-nov');
});

test('fractional-cent income is rejected when restoring a backup',()=>{
 const broken=exampleBudget();
 broken.incomeEntries=[{id:'fractional-income',description:'Broken income',amount:100.001,status:'expected',history:['expected'],date:'2026-11-01'}];
 assert.throws(()=>serializeBook(broken),/income history/);
 assert.throws(()=>validateBudget(broken),/income history/);
 broken.incomeEntries[0].amount=1.0000000001;
 assert.throws(()=>validateBudget(broken),/income history/);
});

test('large valid income cents restore without floating-point false rejection',()=>{
 const budget=exampleBudget();
 budget.incomeEntries=[{id:'large-income',description:'Large income',amount:10000000.03,status:'received',history:['received'],date:'2026-11-01'}];
 assert.equal(validateBudget(budget),budget);
 assert.throws(()=>addIncome(exampleBudget(),{description:'Dust',amount:1.0000000001,status:'expected',date:'2026-11-01'}),/income amount/);
});

test('balance profile keeps budget authority cash position and projection distinct',()=>{
 let budget=exampleBudget();
 budget=addIncome(budget,{description:'Salary',amount:4000,status:'received',date:'2026-11-01'});
 budget=addIncome(budget,{description:'Reimbursement',amount:500,status:'expected',date:'2026-11-20'});
 const balance=balanceProfile(budget),spending=totals(budget);
 assert.equal(balance.approvedBudget,budget.total);
 assert.equal(balance.allocatedBudget,spending.plan);
 assert.equal(balance.budgetRoom,spending.left);
 assert.equal(balance.cashPosition,4000-spending.spent);
 assert.equal(balance.projectedPosition,4000+500-spending.spent-spending.committed-balance.plannedSpend);
 assert.equal(balance.projectedPosition,2528.5);
 assert.notEqual(balance.cashPosition,balance.budgetRoom,'cash and approved budget room are separate measures');
});

test('old backups without income restore with an empty compatible ledger',()=>{
 const budget=exampleBudget();
 delete budget.incomeEntries;
 const restored=parseBook(serializeBook(budget));
 assert.equal(restored.incomeEntries,undefined);
 assert.deepEqual(incomeTotals(restored),{expected:0,received:0,count:0});
 const withIncome=addIncome(restored,{description:'Salary',amount:1000,status:'received',date:'2026-11-01'});
 assert.equal(withIncome.incomeEntries.length,1);
});

test('income validation rejects malformed money dates duplicate ids and expense overlap',()=>{
 const base=exampleBudget(),valid={description:'Salary',amount:1000,status:'received',date:'2026-11-01'};
 for(const patch of [{amount:0},{amount:-1},{date:'2026-02-30'},{status:'paid'}])assert.throws(()=>addIncome(base,{...valid,...patch}));
 let budget=addIncome(base,{...valid,id:'income-1'});
 assert.throws(()=>serializeBook({...budget,incomeEntries:[...budget.incomeEntries,{...budget.incomeEntries[0]}]}),/income history/);
 assert.throws(()=>serializeBook({...budget,incomeEntries:[{...budget.incomeEntries[0],id:budget.expenses[0].id}]}),/income history/);
 assert.throws(()=>serializeBook({...budget,incomeEntries:[{...budget.incomeEntries[0],history:['received','expected']}]}),/income history/);
});
test('balance profile keeps approved budget and room unknown until budget approval',()=>{
 const budget={...blankBudget('Household'),created:true,budgetSet:false};
 const balance=balanceProfile(budget);
 assert.equal(balance.approvedBudget,null);
 assert.equal(balance.budgetRoom,null);
 assert.equal(balance.cashPosition,0);
 assert.equal(balance.projectedPosition,0);
});
test('income dated outside the open period is rejected instead of counted in the wrong month',()=>{
 const budget={...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'};
 assert.throws(()=>addIncome(budget,{description:'December invoice',amount:800,status:'expected',date:'2026-12-05'}),/inside the open budget period/);
 const income=addIncome(budget,{id:'salary-nov',description:'November salary',amount:4200,status:'received',date:'2026-11-15'});
 assert.throws(()=>editIncome(income,'salary-nov',{date:'2026-12-01'}),/inside the open budget period/);
});

test('income entries remain period-scoped when navigating budget periods',()=>{
 let budget=addIncome({...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'},{id:'salary-nov',description:'November salary',amount:4200,status:'received',date:'2026-11-15'});
 const december=openPeriod(budget,'2026-12');
 assert.equal(december.incomeEntries.length,0);
 const back=openPeriod(december,'2026-11');
 assert.equal(back.incomeEntries.length,1);
 assert.equal(back.incomeEntries[0].id,'salary-nov');
});
test('income edits produce visible Income activity rather than only project events',()=>{
 const beforeBook=exampleBudget();
 const afterBook=addIncome(beforeBook,{id:'salary-nov',source:'Employer',description:'November salary',amount:4200,status:'received',date:'2026-11-01'});
 const activity=recordProjectActivity(beforeBook,afterBook,'Avery').activity.events.at(-1);
 assert.equal(activity.category,'Income');
 assert.equal(activity.verb,'added');
 assert.match(activity.after,/November salary · Received · \$4,200\.00 · Employer/);
 const received=advanceIncome(addIncome(beforeBook,{id:'invoice',description:'Invoice',amount:800,status:'expected',date:'2026-11-02'}),'invoice');
 const changed=recordProjectActivity(beforeBook,received,'Avery').activity.events.at(-1);
 assert.equal(changed.category,'Income');
 assert.match(changed.after,/Received · \$800\.00/);
});

test('income outside narrowed dates can still change status when its date is unchanged',()=>{
 const received=addIncome({...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'},{id:'late-invoice',description:'Late invoice',amount:800,status:'expected',date:'2026-11-28'});
 const narrowed={...received,startDate:'2026-11-01',endDate:'2026-11-20'};
 const updated=advanceIncome(narrowed,'late-invoice');
 assert.equal(updated.incomeEntries.find(entry=>entry.id==='late-invoice').status,'received');
 assert.throws(()=>editIncome(narrowed,'late-invoice',{date:'2026-11-25'}),/inside the open budget period/);
});

test('income outside the implicit budget month is rejected when no explicit dates exist',()=>{
 const budget=exampleBudget();
 delete budget.startDate;
 delete budget.endDate;
 assert.throws(()=>addIncome(budget,{description:'December invoice',amount:800,status:'expected',date:'2026-12-05'}),/inside the open budget period/);
 assert.equal(addIncome(budget,{description:'November invoice',amount:800,status:'expected',date:'2026-11-05'}).incomeEntries.length,1);
});

