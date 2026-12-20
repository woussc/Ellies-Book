import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {advanceExpense,blankBudget,exampleBudget,totals,balanceProfile} from '../app/book/model.mjs';
import {addIncome} from '../app/book/income-model.mjs';
import {recordProjectActivity} from '../app/book/activity-model.mjs';
import {ledgerBaseId} from '../app/book/finance-id-model.mjs';
import {exportChecksum,folioMarkdown,folioSnapshot,folioTables,folioWorkbook,sha256Hex} from '../app/book/folio-export.mjs';

const cents=value=>Math.round(value*100);
const section=(md,title)=>{
 const body=md.split(`## ${title}`)[1];
 return body?.split('\n## ')[0]??'';
};
const tableRows=text=>text.split('\n').filter(line=>line.startsWith('| ')).slice(2).map(line=>line.slice(2,-2).split(' | '));
const unzipStored=bytes=>{
 const zip=Buffer.from(bytes),files={};
 for(let offset=0;zip.readUInt32LE(offset)===0x04034b50;){
  const nameLength=zip.readUInt16LE(offset+26),extraLength=zip.readUInt16LE(offset+28),size=zip.readUInt32LE(offset+18);
  const name=zip.subarray(offset+30,offset+30+nameLength).toString('utf8'),start=offset+30+nameLength+extraLength;
  files[name]=zip.subarray(start,start+size).toString('utf8');
  offset=start+size;
 }
 return files;
};


test('finance markdown exports audit-ready tables with exact control totals',()=>{
 const budget=advanceExpense(exampleBudget(),'internet');
 const before=structuredClone(budget),snapshot=folioSnapshot(budget,{id:'book-one',name:'Household book'}),md=folioMarkdown(snapshot);
 for(const title of ['Document control','Budget control totals','Category control totals','Entry ledger','Lifecycle audit trail','Statement reconciliation','Budget carryover','Relationships (IDs, not extra entries)','Exceptions and notes'])
  assert.ok(md.includes(`## ${title}`),title);
 assert.match(md,/\| Metric \| Amount cents \| Amount \| Control \|/);
 assert.match(md,/\| Entry ID \| Date \| Category ID \| Category \| Payee \| Description \| Stage \| Amount cents \| Currency \| Repeat ID \| Receipts \| Note \|/);
 const t=totals(budget),budgetRows=tableRows(section(md,'Budget control totals'));
 const metric=name=>Number(budgetRows.find(row=>row[0]===name)[1]);
 assert.equal(metric('Approved budget'),cents(budget.total));
 assert.equal(metric('Planned'),cents(budget.expenses.filter(e=>e.status==='planned').reduce((sum,e)=>sum+e.amount,0)));
 assert.equal(metric('Paid'),cents(t.spent));
 assert.equal(metric('Committed'),cents(t.committed));
 assert.equal(metric('Left to spend'),cents(t.left));
 assert.equal(metric('Left to spend'),metric('Approved budget')-metric('Paid')-metric('Committed'));
 assert.equal(metric('Forecast spend'),metric('Paid')+metric('Committed')+metric('Planned'));
 assert.deepEqual(budget,before,'export generation never mutates financial records');
 assert.match(md,/SHA-256 checksum \| [a-f0-9]{64}/);
 assert.ok(snapshot.Audit.length>=1,'advance event becomes audit evidence');
});

test('entry ledger sums tie exactly to project stream totals in integer cents',()=>{
 const budget=exampleBudget(),snapshot=folioSnapshot(budget),md=folioMarkdown(snapshot),rows=tableRows(section(md,'Entry ledger'));
 const sums={planned:0,committed:0,paid:0};
 for(const row of rows)sums[row[6]]+=Number(row[7]);
 assert.deepEqual(sums,{
  planned:cents(budget.expenses.filter(e=>e.status==='planned').reduce((s,e)=>s+e.amount,0)),
  committed:cents(budget.expenses.filter(e=>e.status==='committed').reduce((s,e)=>s+e.amount,0)),
  paid:cents(budget.expenses.filter(e=>e.status==='paid').reduce((s,e)=>s+e.amount,0)),
 });
 const controls=tableRows(section(md,'Budget control totals'));
 for(const stage of ['Planned','Committed','Paid'])assert.equal(Number(controls.find(row=>row[0]===stage)[1]),sums[stage.toLowerCase()]);
});

test('markdown table cells escape pipes markup and multiline notes without losing content',()=>{
 const budget=exampleBudget();
 budget.expenses[0].description='Rent | <office>';
 budget.expenses[0].notes='first line\nsecond | line';
 const md=folioMarkdown(folioSnapshot(budget));
 assert.ok(md.includes('Rent \\| &lt;office&gt;'));
 assert.ok(md.includes('first line<br>second \\| line'));
 for(const line of md.split('\n').filter(line=>line.includes('Rent \\|')))assert.ok(line.startsWith('| ')&&line.endsWith(' |'));
});

test('sha256 checksum implementation matches platform vectors and changes with export facts',()=>{
 for(const text of ['', 'abc', 'hello world', 'a'.repeat(1000)])
  assert.equal(sha256Hex(text),crypto.createHash('sha256').update(text).digest('hex'));
 const budget=exampleBudget(),one=folioSnapshot(budget),two=folioSnapshot({...budget,total:budget.total+1});
 assert.equal(exportChecksum(one),exportChecksum(structuredClone(one)));
 assert.notEqual(exportChecksum(one),exportChecksum(two));
 const reordered={...budget,expenses:[...budget.expenses].reverse()};
 assert.equal(exportChecksum(one),exportChecksum(folioSnapshot(reordered)),'ledger input order does not change the canonical checksum');
 const originalLocaleCompare=String.prototype.localeCompare;
 String.prototype.localeCompare=()=>1;
 try{assert.equal(exportChecksum(one),exportChecksum(folioSnapshot(reordered)),'canonical ordering does not depend on locale');}
 finally{String.prototype.localeCompare=originalLocaleCompare;}
});


test('structured table exports include document control and checksum metadata',()=>{
 const snapshot=folioSnapshot(exampleBudget());
 for(const bytes of [folioTables(snapshot),folioWorkbook(snapshot)]){
  const text=Buffer.from(bytes).toString('utf8');
  assert.ok(text.includes('Control'),'control sheet is present');
  assert.ok(text.includes('fenu-finance-export/v1'),'schema is present');
  assert.ok(text.includes('SHA-256 checksum'),'checksum field is present');
 }
});

test('statement reconciliation and carryover evidence render as audit tables',()=>{
 const budget=exampleBudget();
 const entry=budget.expenses[0];
 budget.statementImports={accounts:[{id:'account-1',label:'Everyday account'}],batches:[{id:'batch-1',accountId:'account-1',period:'2026-11',at:'2026-11-30T12:00:00.000Z',excluded:0,undone:false,items:[{bankDescription:'LANDLORD TRANSFER',entryId:entry.id,projectId:budget.id,period:'2026-11',sourceId:'source-1',bankId:'bank-1',key:'key',kind:'match',before:null,after:entry}]}]};
 budget.budgetOrigins=[{id:'approval-1',at:'2026-11-01T00:00:00.000Z',source:{periodId:'2026-10',period:'2026-10',startDate:'2026-10-01',endDate:'2026-10-31',total:5000,signature:'sig'},baseTotal:4800,total:5000,rows:[{categoryId:'category-0',name:'Home & bills',sourceAllocation:2000,paid:1800,committed:0,room:200,base:1800,selected:true,carryover:200}]}];
 const snapshot=folioSnapshot(budget),md=folioMarkdown(snapshot);
 assert.equal(snapshot.Reconciliation.length,1);
 assert.equal(snapshot.Carryover.length,1);
 assert.ok(md.includes('LANDLORD TRANSFER'));
 assert.ok(md.includes(ledgerBaseId('carryover','approval-1')));
 assert.ok(md.includes('Carryover is a budget approval adjustment, not income or spending.'));
});

test('income ledger and balance control totals export separately from expenses',()=>{
 let budget=exampleBudget();
 budget=addIncome(budget,{source:'Employer',stream:'Salary',description:'November salary',amount:4200,status:'received',date:'2026-11-30'});
 budget=addIncome(budget,{source:'Client',stream:'Freelance',description:'December invoice',amount:800,status:'expected',date:'2026-11-28',notes:'Invoice | 42\nSecond line'});
 const before=structuredClone(budget),snapshot=folioSnapshot(budget,{id:'book-one',name:'Household book'}),md=folioMarkdown(snapshot);
 assert.ok(md.includes('## Income ledger'));
 assert.ok(md.includes('## Balance control totals'));
 assert.match(md,/\| Income ID \| Date \| Source \| Stream \| Description \| Status \| Amount cents \| Currency \| Repeat ID \| Note \|/);
 const incomeRows=tableRows(section(md,'Income ledger'));
 assert.equal(incomeRows.length,2);
 assert.equal(incomeRows.filter(row=>row[5]==='received').reduce((sum,row)=>sum+Number(row[6]),0),420000);
 assert.equal(incomeRows.filter(row=>row[5]==='expected').reduce((sum,row)=>sum+Number(row[6]),0),80000);
 assert.ok(md.includes('Invoice \\| 42<br>Second line'));
 const balanceRows=tableRows(section(md,'Balance control totals')),metric=name=>Number(balanceRows.find(row=>row[0]===name)[1]),balance=balanceProfile(budget);
 assert.equal(metric('Received income'),cents(balance.receivedIncome));
 assert.equal(metric('Expected income'),cents(balance.expectedIncome));
 assert.equal(metric('Paid expenditure'),cents(balance.paidSpend));
 assert.equal(metric('Cash position'),cents(balance.cashPosition));
 assert.equal(metric('Cash position'),metric('Received income')-metric('Paid expenditure'));
 assert.equal(metric('Projected position'),metric('Received income')+metric('Expected income')-metric('Paid expenditure')-metric('Committed expenditure')-metric('Planned expenditure'));
 assert.ok(snapshot.Audit.some(row=>/^IN(?:\d+|[A-Z0-9]{8})$/.test(row.recordId)),'income events resolve to compact income audit IDs');
 assert.ok(snapshot.Relationships.some(row=>row.type==='references-record'&&/^IN(?:\d+|[A-Z0-9]{8})$/.test(row.toId)),'income references are relationships, not duplicated ledger rows');
 assert.deepEqual(budget,before,'income export generation never mutates financial records');
});

test('income statement provenance reconciles to income records rather than expense records',()=>{
 const budget=exampleBudget();
 budget.incomeEntries=[{id:'income-1',source:'Acme',description:'ACME PAYROLL',amount:1200,status:'received',date:'2026-11-05',history:['received']}];
 budget.statementImports={accounts:[{id:'account-1',label:'Everyday account'}],batches:[{id:'batch-income',accountId:'account-1',period:'2026-11',at:'2026-11-30T12:00:00.000Z',excluded:0,undone:false,items:[{bankDescription:'ACME PAYROLL',entryId:'income-1',projectId:budget.id,period:'2026-11',sourceId:'source-income',key:'key',kind:'income',before:null,after:budget.incomeEntries[0]}]}]};
 const snapshot=folioSnapshot(budget);
 assert.equal(snapshot.Reconciliation[0].entryId,ledgerBaseId('income','income-1'));
 assert.equal(snapshot.Reconciliation[0].kind,'income');
 assert.ok(snapshot.Income.some(row=>row.id===ledgerBaseId('income','income-1')));
});


test('saved activity exports actor before and after values',()=>{
 const before=exampleBudget();
 const changed={...before,categories:before.categories.map((category,index)=>index===0?{...category,amount:category.amount+25}:category)};
 const audited=recordProjectActivity(before,changed,'Shuai');
 const snapshot=folioSnapshot(audited),md=folioMarkdown(snapshot);
 assert.ok(snapshot.Activity.length>=1);
 assert.ok(snapshot.Activity.some(row=>row.actor==='Shuai'&&row.after));
 assert.ok(md.includes('## Saved activity audit'));
 assert.match(md,/\| Activity ID \| At \| Actor \| Category \| Subject \| Verb \| Before \| After \| Detail \|/);
});

test('statement reconciliation follows entries linked from another project export',()=>{
 const target=exampleBudget();target.id='target-project';
 const entry=target.expenses[0];
 const other={...exampleBudget(),id:'other-project',statementImports:{accounts:[{id:'account-1',label:'Everyday account'}],batches:[{id:'batch-cross',accountId:'account-1',period:'2026-11',at:'2026-11-30T12:00:00.000Z',excluded:0,undone:false,items:[{bankDescription:'PAYROLL MATCH',entryId:entry.id,projectId:target.id,period:'2026-11',sourceId:'source-cross',bankId:'bank-cross',key:'key',kind:'match',before:null,after:entry}]}]}};
 target.statementImports={accounts:[],batches:[]};
 const book={id:'book-one',name:'Household book',projects:[target,other]};
 const snapshot=folioSnapshot(target,book),originSnapshot=folioSnapshot(other,book);
 assert.equal(snapshot.Reconciliation.length,1);
 assert.equal(originSnapshot.Reconciliation.length,1);
 assert.equal(snapshot.Reconciliation[0].id,originSnapshot.Reconciliation[0].id);
 assert.equal(snapshot.Reconciliation[0].id,'SR0001');
 assert.equal(snapshot.Reconciliation[0].batchProjectId,ledgerBaseId('project','other-project'));
 assert.equal(snapshot.Reconciliation[0].entryProjectId,ledgerBaseId('project',target.id));
 assert.equal(snapshot.Reconciliation[0].entryPeriod,'2026-11');
 assert.ok(folioMarkdown(snapshot).includes('PAYROLL MATCH'));
});

test('oversized workbook text is preserved through chunked LongText rows',()=>{
 let budget=exampleBudget();
 const note=`START${'x'.repeat(40000)}END`;
 budget=addIncome(budget,{source:'Employer',stream:'Salary',description:'November salary',amount:4200,status:'received',date:'2026-11-30',notes:note});
 const text=Buffer.from(folioWorkbook(folioSnapshot(budget))).toString('utf8');
 assert.ok(text.includes('See LongText Income:2:note'));
 assert.ok(text.includes('<sheet name="LongText"'),'workbook includes a LongText sheet');
 assert.equal((text.match(/Income:2:note/g)||[]).length,3,'reference plus two preserved chunks');
 assert.ok(text.includes('STARTxxxx'),'first chunk starts the note');
 assert.ok(text.includes('xxxxEND'),'last chunk ends the note');
 const decodeXml=value=>value.replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
 const cells=[...text.matchAll(/<t xml:space="preserve">([\s\S]*?)<\/t>/g)].map(match=>decodeXml(match[1]).length);
 assert.ok(Math.max(...cells)<=32767,'no inline cell exceeds the Excel character limit');
});

test('workbook chunks do not split Unicode surrogate pairs',()=>{
 let budget=exampleBudget();
 const note=`${'x'.repeat(32766)}😀${'y'.repeat(100)}`;
 budget=addIncome(budget,{source:'Employer',stream:'Salary',description:'Unicode salary note',amount:4200,status:'received',date:'2026-11-30',notes:note});
 const files=unzipStored(folioWorkbook(folioSnapshot(budget))),xml=Object.values(files).filter(file=>file.includes('<worksheet')).join('\n');
 assert.ok(xml.includes('😀'),'the emoji remains intact');
 assert.ok(!xml.includes('\ufffd'),'no replacement characters are emitted');
});

test('removing an empty category keeps remaining category and entry export IDs stable',()=>{
 const budget=blankBudget('Team');
 budget.name='Team Q4';
 budget.period='2026-11';
 budget.created=true;
 budget.total=10000;
 budget.categories[3].name='Active events';
 budget.categories[3].amount=3000;
 budget.categories.push({id:'7f31e2c4-5d0a-4a92-9f44-9b963d9a8c11',name:'Offsite',amount:1500,owner:'',glCode:''});
 budget.expenses=[
  {id:'EX0001',categoryId:budget.categories[3].id,description:'Venue deposit',amount:1200,status:'committed',date:'2026-11-10',history:['committed']},
  {id:'EX0002',categoryId:'7f31e2c4-5d0a-4a92-9f44-9b963d9a8c11',description:'Catering',amount:450,status:'paid',date:'2026-11-12',history:['paid']},
 ];
 const before=folioSnapshot(budget,{id:'book-team',name:'Team book'});
 const beforeCsv=unzipStored(folioTables(before));
 const removed=budget.categories[1];
 const afterBudget={...budget,categories:budget.categories.filter(c=>c.id!==removed.id)};
 const after=folioSnapshot(afterBudget,{id:'book-team',name:'Team book'});
 const afterCsv=unzipStored(folioTables(after));
 const afterMd=folioMarkdown(after);

 const beforeEvents=before.Nodes.find(n=>n.kind==='Category'&&n.name==='Active events');
 const afterEvents=after.Nodes.find(n=>n.kind==='Category'&&n.name==='Active events');
 assert.ok(beforeEvents&&afterEvents);
 assert.equal(afterEvents.id,beforeEvents.id,'Active events keeps its category node ID after an earlier category is deleted');
 assert.match(afterEvents.id,/^ND[A-Z0-9]{8}$/);
 assert.equal(after.Entries[0].categoryId,before.Entries[0].categoryId,'Active events entry keeps the same categoryId');
 assert.equal(after.Entries[0].categoryId,afterEvents.id);
 assert.ok(afterCsv['Nodes.csv'].includes(`"${afterEvents.id}"`));
 assert.ok(afterCsv['Entries.csv'].includes(`"EX0001","${after.Entries[0].projectId}","${afterEvents.id}"`));
 assert.ok(afterMd.includes(`| ${afterEvents.id} | Active events |`));
 assert.ok(!afterCsv['Nodes.csv'].includes(`"${removed.name}"`),'removed category is omitted from Nodes.csv');

 for(const surviving of afterBudget.categories){
  const prevNode=before.Nodes.find(n=>n.kind==='Category'&&n.name===surviving.name);
  const nextNode=after.Nodes.find(n=>n.kind==='Category'&&n.name===surviving.name);
  assert.equal(nextNode.id,prevNode.id,`surviving category ${surviving.name} keeps its export ID`);
  assert.ok(beforeCsv['Nodes.csv'].includes(`"${prevNode.id}"`));
  assert.ok(afterCsv['Nodes.csv'].includes(`"${nextNode.id}"`));
 }
 for(const kind of ['Budget','Income ledger']){
  assert.equal(after.Nodes.find(n=>n.kind===kind).id,before.Nodes.find(n=>n.kind===kind).id,`${kind} node keeps its export ID`);
 }
});

