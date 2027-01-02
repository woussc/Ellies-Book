import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceProfile,blankBudget,exampleBudget,incomeTotals,parseBook,serializeBook,totals,validateBudget} from '../app/book/model.mjs';
import {addIncome,advanceIncome,editIncome,prepareRepeatingIncome,removeIncome,stopRepeatingIncome} from '../app/book/income-model.mjs';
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


const monthly=()=>{
 const base={...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'};
 return addIncome(base,{id:'salary',description:'Salary',amount:3000,status:'received',date:'2026-11-25',repeat:'monthly'});
};

test('repeating income makes one Expected entry per period, idempotent on seriesId:date',()=>{
 const first=monthly(),row=first.incomeEntries[0];
 assert.equal(row.seriesId,'salary');
 assert.equal(row.repeat,'monthly');
 assert.equal(row.entryKind,'income');
 assert.equal(row.isNew,true);
 const december=openPeriod(first,'2026-12');
 const next=december.incomeEntries;
 assert.equal(next.length,1);
 assert.equal(next[0].status,'expected');
 assert.deepEqual(next[0].history,['expected']);
 assert.equal(next[0].date,'2026-12-25');
 assert.equal(next[0].seriesId,'salary');
 assert.equal(next[0].amount,3000);
 assert.equal(prepareRepeatingIncome(december),december,'a second call adds nothing and returns the same book');
 const again=openPeriod(openPeriod(december,'2026-11'),'2026-12');
 assert.equal(again.incomeEntries.length,1);
 const keys=[december,...(december.periods??[])].flatMap(p=>p.incomeEntries??[]).map(e=>`${e.seriesId}:${e.date}`);
 assert.equal(new Set(keys).size,keys.length);
});

test('repeating income never changes spending totals or Left to spend',()=>{
 const base={...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'};
 const before=totals(base),withIncome=openPeriod(monthly(),'2026-12');
 assert.deepEqual(totals(monthly()),before);
 assert.equal(withIncome.incomeEntries[0].status,'expected');
 assert.equal(incomeTotals(withIncome).received,0);
 assert.equal(incomeTotals(withIncome).expected,3000);
});

test('an occurrence can be received, removed for good, and a series can be stopped',()=>{
 let december=openPeriod(monthly(),'2026-12');
 const id=december.incomeEntries[0].id;
 december=advanceIncome(december,id);
 assert.equal(december.incomeEntries[0].status,'received');
 december=removeIncome(december,id);
 assert.equal(december.incomeEntries.length,0);
 assert.deepEqual(december.incomeSkipped,['salary:2026-12-25']);
 assert.equal(prepareRepeatingIncome(december).incomeEntries.length,0,'a removed occurrence is not made again');
 const january=openPeriod(december,'2027-01');
 assert.equal(january.incomeEntries[0].date,'2027-01-25');
 const stopped=stopRepeatingIncome(january,january.incomeEntries[0].id);
 assert.equal(stopped.incomeEntries[0].repeat,'none');
 assert.equal(openPeriod(stopped,'2027-02').incomeEntries.length,0);
 assert.match(stopped.events.at(-1).text,/Stopped repeating income Salary/);
});

test('fortnightly and quarterly income follow their own cadence',()=>{
 const base={...exampleBudget(),startDate:'2026-11-01',endDate:'2026-11-30'};
 const fortnight=openPeriod(addIncome(base,{id:'pay',description:'Pay',amount:500,status:'expected',date:'2026-11-03',repeat:'fortnightly'}),'2026-12');
 assert.deepEqual(fortnight.incomeEntries.map(e=>e.date),['2026-12-01','2026-12-15','2026-12-29']);
 const quarter=addIncome(base,{id:'dividend',description:'Dividend',amount:90,status:'expected',date:'2026-11-10',repeat:'quarterly'});
 assert.equal(openPeriod(quarter,'2026-12').incomeEntries.length,0);
 const feb=openPeriod(openPeriod(openPeriod(quarter,'2026-12'),'2027-01'),'2027-02');
 assert.deepEqual(feb.incomeEntries.map(e=>e.date),['2027-02-10']);
});

test('income can name the account it lands in, and Received money raises a balance',()=>{
 const owner={kind:'name',name:'Ellie'};
 const base={...exampleBudget(),sample:false,accounts:[{id:'bank',name:'Bank',type:'bank',balance:100,currency:'USD',owner}]};
 const expected=addIncome(base,{id:'i1',description:'Pay',amount:50,status:'expected',date:'2026-11-05',toAccountId:'bank'});
 assert.equal(expected.accounts[0].balance,100);
 const received=advanceIncome(expected,'i1');
 assert.equal(received.accounts[0].balance,150);
 assert.equal(removeIncome(received,'i1').accounts[0].balance,100);
 assert.throws(()=>addIncome(base,{description:'Pay',amount:50,status:'expected',date:'2026-11-05',toAccountId:'gone'}),/no longer exists/);
 assert.throws(()=>addIncome(base,{description:'Pay',amount:50,status:'expected',date:'2026-11-05',repeat:'daily'}),/how often/);
});

test('income notes use the book currency, not a fixed dollar sign',()=>{
 const sgd={...blankBudget('Household'),bookCurrency:'SGD',created:true,total:10,budgetSet:true,period:'2027-01'};
 const next=addIncome(sgd,{description:'Pay',amount:10,status:'expected',date:'2027-01-05'});
 assert.equal(removeIncome(next,next.incomeEntries[0].id).events.at(-1).text.includes('$'),false);
});
