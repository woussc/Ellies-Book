import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exampleBudget,serializeBook,parseBook,totals} from '../app/book/model.mjs';
import {changeFolio,folioView,sectionAmount,sectionEntries,sourceId} from '../app/book/folio-model.mjs';
import {folioSnapshot,folioMarkdown,folioTables,folioWorkbook,folioCsv} from '../app/book/folio-export.mjs';
import {hydrateFolioRects,fitFolioContent,nearestFolioRow,alignFolioTracks,applyFolioEdit,folioCardHeight,folioBudgetColumns,defaultFolioRects,projectFolioRects} from '../app/book/folio-layout.mjs';

test('Budget figures use whole-currency columns at tablet widths as well as phone widths',()=>{
 assert.equal(folioBudgetColumns(350,15,false),1);
 assert.equal(folioBudgetColumns(632,15,false),2);
 assert.equal(folioBudgetColumns(350,9,true),2);
 assert.equal(folioBudgetColumns(280,9,true),1);
});

test('default overview columns place Everyday below Budget without waiting for Home',()=>{
 const heights={budget:3,home:4,everyday:2,travel:1,together:1};
 const web=defaultFolioRects(['home','everyday','travel','together'],false,heights);
 assert.equal(web.find(r=>r.id==='budget').h,3);
 assert.equal(web.find(r=>r.id==='home').h,4);
 assert.equal(web.find(r=>r.id==='everyday').y,3);
 const phone=defaultFolioRects(['home','everyday','travel','together'],true,heights);
 assert.equal(phone.find(r=>r.id==='home').y,phone.find(r=>r.id==='everyday').y);
 assert.equal(phone.find(r=>r.id==='everyday').h,2);
 assert.equal(phone.find(r=>r.id==='travel').y,7);
});

test('card bodies keep their own content height while row bands reserve the tallest peer',()=>{
 assert.equal(folioCardHeight(201,0,3,80),208);
 assert.equal(folioCardHeight(333,0,4,80),336);
 assert.equal(folioCardHeight(201,3,3,80),208);
 assert.equal(folioCardHeight(201,4,3,80),368);
 assert.equal(folioCardHeight(143,3,2,64),224);
});

test('a tablet Budget edit does not author responsive displacement of unrelated folded nodes',()=>{
 const authored=[{id:'budget',x:0,y:0,w:10,h:5},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],before=structuredClone(authored);
 const projected=[authored[0],{...authored[1],w:2},{...authored[2],x:10,y:1,w:2}];
 const result=applyFolioEdit(authored,projected,{...projected[0],h:6},12);
 assert.deepEqual(result.slice(1),authored.slice(1));assert.equal(result[0].h,6);assert.deepEqual(authored,before);
 assert.equal(applyFolioEdit(authored,projected,projected[0],12),authored);
 const fitted=fitFolioContent(projected,{budget:5,travel:1,together:1},12,new Set(['travel','together']));
 assert.equal(fitted.find(r=>r.id==='travel').h,1);
});
test('explicit folded-node edits author only their changed coordinates or dimensions and logical collisions',()=>{
 const authored=[{id:'budget',x:0,y:0,w:10,h:5},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],projected=[authored[0],{...authored[1],w:2},{...authored[2],x:10,y:1,w:2}];
 const moved=applyFolioEdit(authored,projected,{...projected[2],y:3},12);
 assert.deepEqual(moved[2],{...authored[2],y:3});assert.deepEqual(moved.slice(0,2),authored.slice(0,2));
 const wider=applyFolioEdit(authored,projected,{...projected[1],w:3},12);
 assert.equal(wider[1].w,3);assert.equal(wider[0].y,1);assert.equal(wider[2].y,1);
});

test('an explicit folded Move up displaces its visible collision instead of snapping back',()=>{
 for(const height of [1,2]){
  const authored=[{id:'budget',x:0,y:0,w:10,h:5},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],before=structuredClone(authored);
  const project=source=>projectFolioRects(source,{travel:height,together:height},{travel:2,together:2},12,new Set(['travel','together']));
  const projected=project(authored),selected=projected.find(r=>r.id==='together'),requested={...selected,y:selected.y-1};
  const result=applyFolioEdit(authored,projected,requested,12),visible=project(result);
  assert.equal(visible.find(r=>r.id==='together').y,requested.y);
  assert.ok(visible.find(r=>r.id==='travel').y>=requested.y+height);
  assert.deepEqual(result[0],authored[0]);assert.equal(result[1].w,1);assert.equal(result[2].w,1);assert.deepEqual(authored,before);
 }
});

test('narrowing an adaptively widened folded card cannot unfold its one-column source',()=>{
 const authored=[{id:'travel',x:10,y:0,w:1,h:1}],before=structuredClone(authored);
 for(const width of [2,3]){
  const visible=[{...authored[0],x:12-width,w:width}];
  const narrowed=applyFolioEdit(authored,visible,{...visible[0],w:width-1},12);
  assert.equal(narrowed[0].w,1);assert.deepEqual(narrowed,authored);
  const widened=applyFolioEdit(authored,visible,{...visible[0],w:width+1},12);
  assert.equal(widened[0].w,width+1);
 }
 assert.deepEqual(authored,before);
});

test('an explicit move saves content collision pushes, never edit-handle-only pushes',()=>{
 for(const [height,otherY,expected] of [[1,1,1],[2,2,2],[2,1,2]]){
  const authored=[{id:'budget',x:0,y:0,w:4,h:1},{id:'other',x:4,y:otherY,w:4,h:1}],before=structuredClone(authored);
  const content=projectFolioRects(authored,{budget:height},{},12),editor=projectFolioRects(authored,{budget:height+1},{},12);
  const result=applyFolioEdit(authored,editor,{...editor[0],x:1},12,content);
  assert.equal(result[1].y,expected);assert.equal(result[0].h,1);assert.equal(result[0].x,1);assert.deepEqual(authored,before);
 }
});

test('content-sized row tracks keep every boundary on the eight-pixel rhythm',()=>{
 const tracks=alignFolioTracks([57.6,57.6,57.6,57.6,57.6]);
 assert.ok(tracks.every(n=>n>=0&&n%8===0));
 const budgetHeight=tracks.reduce((a,b)=>a+b,0)+4*16;
 assert.equal(budgetHeight,352);
 assert.equal(tracks.reduce((a,b)=>a+b+16,0)-budgetHeight,16);
});

test('folded row peers reserve their longest label without stretching to full cards',()=>{
 const result=fitFolioContent([{id:'budget',x:0,y:0,w:10,h:5},{id:'long',x:10,y:0,w:1,h:2},{id:'short',x:11,y:0,w:1,h:1},{id:'below',x:11,y:1,w:1,h:1}],{budget:5,long:2,short:1,below:1},12);
 assert.equal(result.find(r=>r.id==='short').h,2);
 assert.ok(result.find(r=>r.id==='below').y>=2);
});

test('pointer snapping follows content-sized row boundaries, not a fixed pixel pitch',()=>{
 const starts=[0,56,112,168];
 assert.equal(nearestFolioRow(starts,97,80),2);
 assert.equal(nearestFolioRow(starts,60,80),1);
 assert.equal(nearestFolioRow(starts,-30,80),0);
 assert.equal(nearestFolioRow(starts,248,80),4);
 assert.deepEqual(starts,[0,56,112,168]);
});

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
test('Markdown preserves project dates, ownership and relationship joins without copying source entries',()=>{
 const b=exampleBudget();b.period='2026-11';b.startDate='2026-11-01';b.endDate='2026-11-30';b.categories[0].owner='Ari';b.categories[0].glCode='6100';
 const snapshot=folioSnapshot(b,{id:'book-one',name:'My book'}),before=structuredClone(snapshot),md=folioMarkdown(snapshot);
 for(const line of ['ID: book:book-one','Period: 2026-11','Start date: 2026-11-01','End date: 2026-11-30','Owner: Ari','Code: 6100'])assert.ok(md.includes(line),line);
 for(const r of snapshot.Relationships)assert.ok(md.includes(`| ${r.fromId} | ${r.toId} | ${r.type} |`));
 for(const e of snapshot.Entries)assert.equal(md.split(`  ID: ${e.id}\n`).length-1,1);
 assert.deepEqual(snapshot,before);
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
test('content growth pushes the card below, not a different column into a taller span',()=>{
 const rects=[{id:'tall',x:0,y:0,w:4,h:3},{id:'short',x:4,y:0,w:4,h:1},{id:'below',x:4,y:1,w:4,h:1}];
 const result=fitFolioContent(rects,{tall:3,short:1,below:1},12);
 const short=result.find(r=>r.id==='short'),below=result.find(r=>r.id==='below');
 assert.equal(short.h,1);assert.equal(below.y,1);
 const grown=fitFolioContent(result,{tall:3,short:2,below:1},12);
 assert.equal(grown.find(r=>r.id==='short').h,2);assert.equal(grown.find(r=>r.id==='below').y,2);assert.deepEqual(grown[0],rects[0]);assert.equal(rects[1].h,1);
});
