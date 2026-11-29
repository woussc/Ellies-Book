import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exampleBudget,serializeBook,parseBook,totals} from '../app/book/model.mjs';
import {changeFolio,folioView,sectionAmount,sectionEntries,sourceId} from '../app/book/folio-model.mjs';
import {folioSnapshot,folioMarkdown,folioTables,folioWorkbook,folioCsv} from '../app/book/folio-export.mjs';
import {hydrateFolioRects,fitFolioContent} from '../app/book/folio-layout.mjs';

test('pull out is idempotent; ordering, size and return preserve original records and money',()=>{
 let b=exampleBudget(),facts=JSON.stringify(b.expenses),before=totals(b);
 b=changeFolio(b,{type:'lift',owner:'budget',section:'planned'});
 b=changeFolio(b,{type:'lift',owner:'budget',section:'planned'});
 assert.equal(folioView(b).windows.length,1);
 b=changeFolio(b,{type:'lift',owner:'budget',section:'paid'});
 b=changeFolio(b,{type:'size',id:sourceId('budget','planned')});
 b=changeFolio(b,{type:'order',id:sourceId('budget','paid'),direction:-1});
 b=changeFolio(b,{type:'order',owner:'budget',id:'paid',direction:-1});
 assert.deepEqual(parseBook(serializeBook(b)),b);
 b=changeFolio(b,{type:'return',id:sourceId('budget','planned')});
 assert.equal(folioView(b).windows.length,1);assert.equal(JSON.stringify(b.expenses),facts);assert.deepEqual(totals(b),before);
});
test('live exports use one fact per entry and join references to real parents',()=>{
 let b=exampleBudget();b.expenses[0].notes='## Receipt\nA note\nsecond line';b.expenses[0].description='=SUM(A1)';
 b=changeFolio(b,{type:'lift',owner:b.categories[0].id,section:'entries'});
 const s=folioSnapshot(b,{id:'book-one',name:'My book'}),ids=new Set([...s.Nodes,...s.Entries].map(n=>n.id));
 assert.equal(s.Entries.length,b.expenses.length);assert.equal(new Set(s.Entries.map(e=>e.id)).size,b.expenses.length);
 for(const r of s.Relationships){assert.ok(ids.has(r.fromId));assert.ok(ids.has(r.toId));}
 assert.equal(s.Windows.length,1);assert.ok(ids.has(s.Windows[0].sourceNodeId));assert.ok(ids.has(s.Windows[0].parentId));
 assert.equal(s.Entries[0].amountCents,Math.round(b.expenses[0].amount*100));assert.equal(s.Entries[0].note,b.expenses[0].notes);
 for(const c of b.categories)assert.equal(s.Totals.find(t=>t.nodeId.endsWith('category:'+c.id)&&t.metric==='Allocation').valueCents,Math.round(c.amount*100));
 assert.equal(s.Nodes.find(n=>n.kind==='Project').period,b.period);
 assert.ok(folioMarkdown(s).includes('  second line'));assert.ok(folioCsv([{note:'=1+2'}],['note']).includes("'=1+2"));
 const initial=sectionAmount(b,'budget','paid');b.expenses[0].status='paid';assert.equal(folioSnapshot(b).Entries[0].stage,'paid');assert.ok(sectionAmount(b,'budget','paid')>=initial);
 for(const bytes of [folioTables(s),folioWorkbook(s)])assert.equal(new DataView(bytes.buffer).getUint32(0,true),0x04034b50);
});
test('unbudgeted exports keep Approved and Room left unset',()=>{
 const b=exampleBudget();b.budgetSet=false;const s=folioSnapshot(b);assert.equal(s.Totals.find(t=>t.metric==='Approved').valueCents,'');assert.equal(s.Totals.find(t=>t.metric==='Room left').valueCents,'');
});
test('malformed persisted window metadata is rejected',()=>{
 const b=changeFolio(exampleBudget(),{type:'lift',owner:'budget',section:'paid'});b.board.folio.windows[0].parentId='wrong';assert.throws(()=>serializeBook(b),/smart-stack/);
});
test('Spending excludes uncommitted estimates while Entries preserves every source record',()=>{
 const b=exampleBudget(),id=b.categories[0].id;
 b.expenses.push({...b.expenses[0],id:'planned-rent',status:'planned',amount:240,history:['planned']});
 assert.ok(!sectionEntries(b,id,'spending').some(e=>e.id==='planned-rent'));
 assert.ok(sectionEntries(b,id,'entries').some(e=>e.id==='planned-rent'));
 assert.equal(sectionAmount(b,id,'spending'),totals(b,id).spent+totals(b,id).committed);
});
test('adding a category to an occupied default slot preserves the saved card and exposes both controls',()=>{
 const saved=[{id:'budget',x:0,y:0,w:4,h:4}];
 const result=hydrateFolioRects(saved,[...saved,{id:'new-category',x:0,y:0,w:2,h:2}],4);
 assert.deepEqual(result[0],saved[0]);assert.equal(result[1].y,4);assert.equal(saved.length,1);
});
test('row peer stretching reserves its full height before placing the lower card',()=>{
 const rects=[{id:'tall',x:0,y:0,w:4,h:3},{id:'short',x:4,y:0,w:4,h:1},{id:'below',x:4,y:1,w:4,h:1}];
 const result=fitFolioContent(rects,{tall:3,short:1,below:1},12);
 const short=result.find(r=>r.id==='short'),below=result.find(r=>r.id==='below');
 assert.equal(short.h,3);assert.ok(below.y>=short.y+short.h);assert.equal(rects[1].h,1);
});
