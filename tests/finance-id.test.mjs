import test from 'node:test';
import assert from 'node:assert/strict';
import {blankBudget, editIdAlignment, exampleBudget, parseBook, serializeBook, totals} from '../app/book/model.mjs';
import {folioSnapshot} from '../app/book/folio-export.mjs';
import {openPeriod, saveRepeatingEntry} from '../app/book/repeat-model.mjs';
import {formatLedgerId, ledgerBaseId, nextLedgerId, observedLedgerIds, validateIdAlignment} from '../app/book/finance-id-model.mjs';

test('new expenditure and income references use compact type-aligned sequences',()=>{
 assert.equal(nextLedgerId('expense',[],undefined,'2026-11'),'EX0001');
 assert.equal(nextLedgerId('income',[],undefined,'2026-11'),'IN0001');
 assert.equal(nextLedgerId('expense',['EX0001','EX0002'],undefined,'2026-11'),'EX0003');
 const alignment={expensePrefix:'HOME',incomePrefix:'WORK',includePeriod:true,padding:4,separator:'-'};
 assert.equal(formatLedgerId('expense',7,alignment,'2026-11'),'HOME-202611-EX0007');
 assert.equal(formatLedgerId('income',3,alignment,'2026-11'),'WORK-202611-IN0003');
 assert.ok(formatLedgerId('expense',7,alignment,'2026-11').length<=32);
});

test('custom prefixes advance sequences without separators while edge-separator backups stay recoverable',()=>{
 const alignment={expensePrefix:'HOME',incomePrefix:'',includePeriod:false,padding:4,separator:''};
 assert.equal(nextLedgerId('expense',[],alignment,'2026-11'),'HOMEEX0001');
 assert.equal(nextLedgerId('expense',['HOMEEX0001'],alignment,'2026-11'),'HOMEEX0002');
 assert.equal(validateIdAlignment({...alignment,expensePrefix:'-HOME'}),true,'legacy edge-separator prefixes remain recoverable');
 assert.equal(formatLedgerId('expense',2,{...alignment,expensePrefix:'-HOME'},'2026-11'),'HOMEEX0002','edge separators are stripped before generating new IDs');
 assert.equal(validateIdAlignment({...alignment,expensePrefix:'HOME_'}),true);
});

test('deleted entry IDs are never reused because audit evidence remains in sequence input',()=>{
 const budget={expenses:[{id:'EX0001'}],events:[{before:{id:'EX0003',status:'paid',categoryId:'category-0'},after:null}]};
 assert.deepEqual(observedLedgerIds('expense',budget).sort(),['EX0001','EX0003']);
 assert.equal(nextLedgerId('expense',observedLedgerIds('expense',budget)),'EX0004');
});

test('notes mentioning ID-like text cannot poison or freeze expense sequence generation',()=>{
 const budget={expenses:[{id:'EX0001',notes:'EX12345678901234567890'}],events:[]};
 assert.deepEqual(observedLedgerIds('expense',budget),['EX0001']);
 assert.equal(nextLedgerId('expense',observedLedgerIds('expense',budget)),'EX0002');
 assert.equal(nextLedgerId('expense',['EX12345678901234567890','EX0001']),'EX0002','unsafe precision-length text is not treated as a sequence');
});

test('ID alignment validates strict portable patterns and round-trips without changing money',()=>{
 const budget=exampleBudget(),before=totals(budget);
 const alignment={expensePrefix:'HOME',incomePrefix:'WORK',includePeriod:true,padding:5,separator:'_'};
 const changed=editIdAlignment(budget,alignment);
 assert.equal(changed.idAlignment.padding,5);
 assert.deepEqual(totals(changed),before);
 assert.deepEqual(parseBook(serializeBook(changed)).idAlignment,changed.idAlignment);
 assert.equal(validateIdAlignment({...alignment,expensePrefix:'BAD PREFIX'}),false);
 assert.equal(validateIdAlignment({...alignment,padding:9}),false);
 assert.equal(validateIdAlignment({...alignment,separator:'/'}),false);
 assert.throws(()=>editIdAlignment(budget,{...alignment,expensePrefix:'BAD PREFIX'}),/ID prefixes/);
 assert.equal(editIdAlignment(blankBudget(),alignment).created,false,'alignment alone does not approve a budget');
});

test('generated repeat occurrences use the same compact expenditure ontology',()=>{
 const budget=blankBudget('Household');
 Object.assign(budget,{created:true,period:'2026-11',startDate:'2026-11-01',endDate:'2026-11-30',total:2000,idAlignment:{expensePrefix:'HOME',incomePrefix:'',includePeriod:true,padding:4,separator:'-'}});
 budget.categories[0].amount=2000;
 const entry={id:'rent-template',description:'Rent',amount:1450,categoryId:budget.categories[0].id,status:'paid',date:'2026-11-01',history:['paid']};
 const repeated=saveRepeatingEntry(budget,entry,{frequency:'monthly',startDate:'2026-11-01'});
 const december=openPeriod(repeated,'2026-12');
 assert.match(december.expenses[0].id,/^HOME-202612-EX\d{4}$/);
 assert.ok(!december.expenses[0].id.startsWith('repeat:'),'occurrence IDs do not concatenate series keys and dates');
});

test('repeat occurrences receive distinct ledger IDs across saved future periods',()=>{
 const budget=blankBudget('Household');
 Object.assign(budget,{created:true,period:'2026-11',startDate:'2026-11-01',endDate:'2026-11-30',total:2000});
 budget.categories[0].amount=2000;
 const entry={id:'rent-template',description:'Rent',amount:1450,categoryId:budget.categories[0].id,status:'paid',date:'2026-11-01',history:['paid']};
 const january=openPeriod(openPeriod(saveRepeatingEntry(budget,entry,{frequency:'monthly',startDate:'2026-11-01'}),'2026-12'),'2027-01');
 const december=(january.periods??[]).find(period=>period.periodId==='2026-12');
 assert.ok(december?.expenses.length);
 assert.ok(january.expenses.length);
 assert.notEqual(january.expenses[0].id,december.expenses[0].id);
});

test('audit references to deleted legacy entries reuse one stable compact alias',()=>{
 const budget=exampleBudget();
 const removed={id:'legacy-deleted-entry',status:'paid',categoryId:'category-0'};
 budget.events=[{at:'2026-11-01T00:00:00.000Z',text:'Removed legacy entry',before:removed,after:null},{at:'2026-11-02T00:00:00.000Z',text:'Corrected legacy audit note',before:removed,after:null}];
 const rows=folioSnapshot(budget).Audit.filter(row=>row.recordId);
 assert.ok(rows.length>=2);
 assert.equal(new Set(rows.map(row=>row.recordId)).size,1,'same deleted record keeps the same public reference');
});

test('exports use stable compact ontology references rather than concatenated UUID paths',()=>{
 const budget=exampleBudget();
 budget.id='2680fc53-31f8-41af-8b04-22c129e5a38f';
 const first=folioSnapshot(budget,{id:'9f6bb8e4-4cf0-4f9c-bb58-c4cf23e8d44d',name:'Household'});
 const second=folioSnapshot(structuredClone(budget),{id:'9f6bb8e4-4cf0-4f9c-bb58-c4cf23e8d44d',name:'Household'});
 assert.equal(first.Entries[0].id,second.Entries[0].id,'legacy aliases are deterministic');
 for(const row of [...first.Entries,...first.Income,...first.Audit,...first.Activity])assert.ok(row.id.length<=32,row.id);
 assert.ok(!first.Entries.some(row=>row.id.includes('project:')||row.id.includes('/entry:')),'entry IDs are not path concatenations');
 assert.match(first.Nodes.find(row=>row.kind==='Project').id,/^PR[A-Z0-9]{8}$/);
 assert.equal(ledgerBaseId('expense','HOME-202611-EX0007'),'HOME-202611-EX0007','custom generated IDs remain user-facing');
});
