import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleBudget} from '../app/book/model.mjs';
import {entriesByTimelineDate,spendingTimeline,statementEntryProvenance,timelineCalendarMonths,timelineDaySummary,timelineFilterEntries,reconciliationCandidates} from '../app/book/spending-timeline-model.mjs';

test('spending timeline groups exact entries by period date without changing money meaning',()=>{
 const budget=exampleBudget();
 budget.startDate='2026-11-01';budget.endDate='2026-11-30';
 const timeline=spendingTimeline(budget);
 assert.equal(timeline.length,30);
 assert.equal(timeline[0].date,'2026-11-01');
 assert.equal(timeline.at(-1).date,'2026-11-30');
 const rent=timeline.find(day=>day.entries.some(e=>e.description==='November rent'));
 assert.equal(rent.amounts.paid,1600);
 assert.equal(rent.impact,1600);
 const planned=timeline.find(day=>day.entries.some(e=>e.status==='planned'));
 assert.equal(planned.amounts.planned,180);
 assert.equal(planned.impact,0,'Planned estimates never become paid or committed impact');
 assert.equal(timelineFilterEntries(budget.expenses,'all',planned.date).length,planned.count);
 assert.equal(timelineFilterEntries(budget.expenses,'planned',planned.date).length,planned.count);
 assert.equal(timelineFilterEntries(budget.expenses,'paid',planned.date).length,0);
 assert.equal(spendingTimeline({...budget,startDate:'2026-02-31'}),null,'Impossible dates never produce a partial timeline');
});

test('timeline summaries preserve separate stage amounts and repeat markers',()=>{
 const entries=[
  {id:'a',date:'2026-11-02',amount:10,status:'planned',description:'a',categoryId:'c',history:['planned'],repeatId:'r'},
  {id:'b',date:'2026-11-02',amount:20,status:'committed',description:'b',categoryId:'c',history:['committed']},
  {id:'c',date:'2026-11-02',amount:30,status:'paid',description:'c',categoryId:'c',history:['paid']},
 ];
 assert.deepEqual(timelineDaySummary(entries),{count:3,amounts:{planned:10,committed:20,paid:30},impact:50,repeatCount:1});
 const grouped=entriesByTimelineDate([{...entries[0],date:'not-a-date'}]);
 assert.equal(grouped['not-a-date'],undefined);
});

test('calendar months align week cells to period and month boundaries',()=>{
 const budget=exampleBudget();
 budget.startDate='2026-11-01';budget.endDate='2026-11-30';
 const [month]=timelineCalendarMonths(budget);
 assert.equal(month.key,'2026-11');
 assert.equal(month.weeks.length,5);
 assert.equal(month.weeks[0][0].date,'2026-11-01');
 assert.equal(month.weeks[0][0].inMonth,true);
 assert.equal(month.weeks.at(-1).at(-1).date,'2026-12-05');
 assert.equal(month.weeks.at(-1).at(-1).inMonth,false);
 assert.equal(month.weeks.at(-1).at(-1).inPeriod,false);
 budget.startDate='2026-01-15';budget.endDate='2026-03-02';
 assert.deepEqual(timelineCalendarMonths(budget).map(m=>m.key),['2026-01','2026-02','2026-03']);
 budget.startDate='2026-01-01';budget.endDate='2027-02-04';
 assert.equal(spendingTimeline(budget).length,400,'Long periods keep every spending day');
 assert.equal(timelineCalendarMonths(budget).length,14,'Long periods keep every calendar month');
});

test('statement provenance exposes reviewed extraction without resurrecting undone batches',()=>{
 const budget=exampleBudget(),entry=budget.expenses[0];
 budget.statementImports={
  accounts:[{id:'account',label:'Everyday checking'}],
  batches:[
   {id:'kept',accountId:'account',period:budget.period,at:'2026-11-20T10:00:00Z',items:[{entryId:entry.id,projectId:budget.id,period:budget.period,sourceId:'a:1',key:'k',kind:'match',before:null,after:entry,bankDescription:'BANK RENT'}],excluded:0,undone:false},
   {id:'undone',accountId:'account',period:budget.period,at:'2026-11-21T10:00:00Z',items:[{entryId:budget.expenses[1].id,projectId:budget.id,period:budget.period,sourceId:'a:2',key:'k2',kind:'new',before:null,after:budget.expenses[1]}],excluded:0,undone:true},
  ],
 };
 assert.deepEqual(statementEntryProvenance(budget)[entry.id],{kind:'match',bankDescription:'BANK RENT',accountLabel:'Everyday checking',at:'2026-11-20T10:00:00Z'});
 assert.equal(statementEntryProvenance(budget)[budget.expenses[1].id],undefined);
 const paymentProject={...budget,id:'payment-project',expenses:[{...entry,id:'paid-elsewhere'}]};
 const destination={...budget,id:'destination',expenses:[],statementImports:{
  accounts:[{id:'account',label:'Everyday checking'}],
  batches:[{id:'cross',accountId:'account',period:budget.period,at:'2026-11-22T10:00:00Z',items:[{entryId:'paid-elsewhere',projectId:paymentProject.id,period:budget.period,sourceId:'a:3',key:'k3',kind:'link',before:null,after:null,bankDescription:'BANK PAYMENT'}],excluded:0,undone:false}],
 }};
 const copiedProject={...paymentProject,id:'copied-project'};
 const library={books:[{id:'book',name:'Book',projects:[paymentProject,destination,copiedProject]}],example:undefined,activeProjectId:paymentProject.id,profile:{name:'',plan:'Free'}};
 assert.equal(statementEntryProvenance(paymentProject,library)['paid-elsewhere'].bankDescription,'BANK PAYMENT');
 assert.equal(statementEntryProvenance(copiedProject,library)['paid-elsewhere'],undefined,'A copied entry id never inherits another project’s provenance');
});

test('reconciliation candidates surface near matches without changing them',()=>{
 const entries=[
  {id:'open',date:'2026-11-20',amount:65,status:'committed',description:'Internet bill',categoryId:'c',history:['committed']},
  {id:'paid',date:'2026-11-20',amount:65,status:'paid',description:'Internet payment',categoryId:'c',history:['paid']},
  {id:'far',date:'2026-11-29',amount:65,status:'committed',description:'Internet bill',categoryId:'c',history:['committed']},
 ];
 assert.deepEqual(reconciliationCandidates(entries,{date:'2026-11-21',amount:'65.00',description:'Different'},null).map(e=>e.id),['open','paid']);
 assert.deepEqual(reconciliationCandidates(entries,{date:'2026-11-21',amount:'1',description:'Internet bill'},null).map(e=>e.id),['open']);
 assert.deepEqual(reconciliationCandidates(entries,{date:'2026-11-21',amount:'65.00',description:'Different'},'open').map(e=>e.id),['paid']);
 assert.deepEqual(reconciliationCandidates(entries,{date:'bad',amount:'65.00',description:'Internet bill'},null),[]);
});
