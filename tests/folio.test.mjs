import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editIdAlignment,exampleBudget,serializeBook,parseBook,totals} from '../app/book/model.mjs';
import {boardLayout} from '../app/book/board-model.mjs';
import {nextLedgerId,observedLedgerIds} from '../app/book/finance-id-model.mjs';
import {changeFolio,folioView,sectionAdd,sectionAmount,sectionEntries,sourceId,categoryOverage} from '../app/book/folio-model.mjs';
import {saveRepeatingEntry} from '../app/book/repeat-model.mjs';
import {folioSnapshot,folioMarkdown,folioTables,folioWorkbook,folioCsv} from '../app/book/folio-export.mjs';
import {applyQuickAdd} from '../app/book/quick-add-model.mjs';
import {mergeFolioPlacement,restoreFolioRects,cascadeFolioRects,flowFolioRects,pushFolioRects,hydrateFolioRects,nearestFolioRow,folioTracks,folioCardHeight,folioNameOnly,folioMinimumRows,folioBudgetColumns,folioBudgetMinSpan,defaultFolioRects,fitFolioRects,editorFolioRects,commitFolioEdit} from '../app/book/folio-layout.mjs';
import {comparisonRows,displayAvailability,paidHistory,safeDisplay,signalData,signalDisplay,signalOptions,signalRects,signalRing,signalSegments,usableCardColor,plannedCardId} from '../app/book/signal-model.mjs';
import {savedFolioRects} from '../app/book/folio-layout.mjs';

test('legacy web arrangements seed tablet boards and stacks without changing saved desktop intent',()=>{
 const b=exampleBudget(),home=b.categories[0].id;
 const web=[{id:'budget',x:6,y:4,w:6,h:2,heightEdited:true},{id:home,x:0,y:7,w:6,h:3,heightEdited:false}];
 const stack=[{id:'planned',x:6,y:9,w:6,h:2,heightEdited:true}],layouts={web,'web:budget':stack},before=JSON.stringify(layouts);
 const tablet=savedFolioRects(layouts,'web:tablet');
 assert.deepEqual(tablet,web.map(r=>({...r,x:r.x*2/3,w:r.w*2/3})));
 assert.deepEqual(savedFolioRects(layouts,'web:tablet','budget'),stack.map(r=>({...r,x:4,w:4})));
 assert.equal(savedFolioRects(layouts,'phone'),undefined,'Phone never inherits desktop positions');
 assert.equal(JSON.stringify(layouts),before,'Compatibility reads do not migrate or mutate desktop metadata');
 const own=[{id:'budget',x:0,y:19,w:8,h:2}];
 assert.deepEqual(savedFolioRects({...layouts,'web:tablet':own},'web:tablet'),own,'Authored tablet layout wins');
 assert.deepEqual(savedFolioRects({...layouts,'web:tablet':[]},'web:tablet'),[],'An explicit empty layout is not legacy');
 b.board={...boardLayout(b),folio:{...folioView(b),layouts:{...layouts,'web:tablet':tablet}}};
 const after=parseBook(serializeBook(b));
 assert.deepEqual(after.board.folio.layouts.web,web);
 assert.deepEqual(after.board.folio.layouts['web:tablet'],tablet);
 assert.deepEqual(folioSnapshot(after),folioSnapshot({...after,board:undefined}));
});

const measures=(minH={},minW={},folded=[])=>({minH,minW,folded:new Set(folded)});
const at=(rects,id)=>rects.find(r=>r.id===id);
const clear=rects=>rects.every((a,i)=>rects.every((b,j)=>i===j||!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)));

test('Clear Signal derives displays from exact project and category facts',()=>{
 const b=exampleBudget(),[home,everyday]=b.categories;
 const row=(id,categoryId,date,amount,status,history=[status])=>({id,categoryId,date,amount,status,history,description:id});
 b.total=4800;b.startDate='2026-11-01';b.endDate='2026-11-30';
 b.expenses=[row('Deposit',home.id,'2026-11-03',180,'paid',['planned','committed','paid']),row('Open',home.id,'2026-11-10',1200,'committed'),
  row('Groceries',everyday.id,'2026-11-12',720,'paid'),row('Eating out',everyday.id,'2026-11-15',180,'paid'),
  row('Other',b.categories[2].id,'2026-11-15',770,'paid'),row('Estimate',home.id,'2026-11-19',650,'planned')];
 const project=signalData(b,'budget'), category=signalData(b,home.id);
 assert.deepEqual(project,{approved:4800,planned:650,committed:1200,paid:1850,exposure:3050,left:1750,count:6});
 assert.deepEqual(signalRing(project,true),{amount:1750,basis:4800});
 assert.deepEqual(signalRing(category,false),{amount:180,basis:1380});
 assert.deepEqual(signalSegments(project,true),{segments:[['paid',1850],['committed',1200],['left',1750]],max:4800,limit:null});
 assert.deepEqual(comparisonRows(b,everyday.id).map(({label,amount})=>[label,amount]),[['Groceries',720],['Eating out',180]]);
 assert.deepEqual(paidHistory(b,'budget'),{start:'2026-11-01',end:'2026-11-30',amount:1850,points:[
  {date:'2026-11-03',amount:180},{date:'2026-11-12',amount:900},{date:'2026-11-15',amount:1850},
 ]});
 assert.equal(paidHistory(b,home.id),null);
 assert.equal(paidHistory({...b,startDate:'2026-11-04'},'budget'),null);
 assert.equal(signalRing(signalData({...b,total:0},'budget'),true),null);
 assert.equal(signalSegments(signalData({...b,total:0},'budget'),true),null);
 assert.equal(signalData({...b,budgetSet:false},'budget').left,null);
 assert.equal(signalSegments(signalData({...b,total:2500},'budget'),true).limit,2500/3050);
 assert.equal(safeDisplay({...b,total:2500},'budget','ring'),'allocation');
 assert.equal(safeDisplay({...b,total:0},'budget','ring'),'values');
 assert.equal(safeDisplay(b,home.id,'history'),'values');
});

test('Clear Signal choices are validated viewport-scoped view metadata',()=>{
 const b=exampleBudget(),id=b.categories[0].id,source=sourceId(id,'paid');
 b.board={...boardLayout(b),folio:{...folioView(b),displays:{phone:{budget:'values',[source]:'history'},web:{budget:'ring'}}}};
 const after=parseBook(serializeBook(b));
 assert.deepEqual(after.board.folio.displays,b.board.folio.displays);
 assert.equal(signalDisplay(after,'phone','budget'),'values');
 assert.equal(signalDisplay(after,'web','budget'),'ring');
 assert.equal(signalDisplay(after,'phone',id,'paid',source),'history');
 assert.equal(signalDisplay(after,'web',id,'paid',source),'values');
 assert.deepEqual(signalOptions(id,'planned'),['values','comparison']);
 assert.deepEqual(folioSnapshot(after),folioSnapshot({...after,board:undefined}));
 assert.throws(()=>parseBook(serializeBook({...after,board:{...after.board,folio:{...after.board.folio,displays:{web:{budget:'pie'}}}}})),/display preferences/);
 assert.deepEqual(after.expenses,b.expenses);
 assert.equal(usableCardColor('#f47932'),false);
 assert.equal(usableCardColor('#b62d38'),false);
 assert.equal(usableCardColor('#287447'),false);
 assert.equal(usableCardColor('#7342b5'),true);
 const desktop=signalRects(['home','everyday','travel','together'],false,{budget:2,travel:3});
 assert.ok(clear(desktop));
 assert.deepEqual(desktop.map(({id,x,y,w})=>[id,x,y,w]),[['budget',0,0,6],['home',6,0,3],['everyday',9,0,3],['travel',0,2,4],['together',4,2,4]]);
 assert.equal(signalRects(['home'],true,{}).find(r=>r.id==='budget').w,4);
});

test('Signal Objects keep responsive source cards collision-free and saved views financially inert',()=>{
 const b=exampleBudget(),before=folioSnapshot(b);
 const ids=[...b.categories.map(c=>c.id),plannedCardId];
 b.board={...boardLayout(b),folio:{...folioView(b),layouts:{},hidden:[plannedCardId]}};
 for(const [profile,columns] of [['phone',4],['web:tablet',8],['web',12]]){
  const rects=signalRects(ids,columns===4,{budget:4,[ids[0]]:5,[plannedCardId]:3},columns);
  assert.ok(clear(rects),profile+' has no overlapping cards');
  assert.deepEqual(new Set(rects.map(r=>r.id)),new Set(['budget',...ids]));
  assert.ok(rects.every(r=>r.x>=0&&r.x+r.w<=columns),profile+' is in bounds');
  assert.ok(at(rects,plannedCardId).y>=at(rects,'budget').h,'Planned is a separate source card');
  b.board.folio.layouts[profile]=rects;
 }
 const restored=parseBook(serializeBook(b));
 assert.deepEqual(restored.board.folio,b.board.folio,'Tablet layouts and hidden source cards survive backup');
 assert.deepEqual(folioSnapshot(restored),before,'The layout never changes money or entries');
 assert.equal(signalDisplay(exampleBudget(),'web','budget'),'ring','The default instrument shows Left / Approved');
 assert.ok(clear(signalRects([],false,{})),'Empty books keep Budget');
});

test('Board income summary shares the Budget band above category cards',()=>{
 const ids=['home','everyday','travel',plannedCardId],heights={budget:3,home:2,everyday:4,travel:1};
 for(const columns of [4,8,12]){
  const rects=signalRects(ids,columns===4,heights,columns,true);
  assert.ok(clear(rects));
  assert.deepEqual(rects[0],{id:'budget',x:0,y:0,w:columns,h:3,heightEdited:false});
  assert.ok(rects.slice(1).every(rect=>rect.y>=3&&rect.x+rect.w<=columns));
  assert.deepEqual(rects.map(rect=>rect.id),['budget',...ids]);
 }
});

test('wide compact names get clean unsaved default groups rather than displaced singleton holes',()=>{
 const ids=['home','food','cloud','contractors','operations'],heights={budget:3,home:4,food:3,cloud:1,contractors:1,operations:1};
 const desktop=defaultFolioRects(ids,false,heights,2);
 assert.ok(clear(desktop));
 assert.deepEqual(desktop.filter(r=>['cloud','contractors','operations'].includes(r.id)).map(r=>[r.x,r.y,r.w]),[[10,0,2],[10,1,2],[10,2,2]],'Desktop compact sidebar is contiguous');
 const phone=defaultFolioRects(ids,true,heights,2);
 assert.ok(clear(phone));
 assert.deepEqual(phone.filter(r=>['cloud','contractors','operations'].includes(r.id)).map(r=>[r.x,r.y,r.w]),[[0,7,2],[2,7,2],[0,8,4]],'Phone compact pair fills the row and the trailing card uses full width');
});

test('two-column categories retain spending even with a prior compact marker',()=>{
 const legacy={id:'legacy',x:0,y:0,w:2,h:3},compact={...legacy,id:'compact',x:2,compact:true};
 assert.equal(folioNameOnly(legacy,2),false,'Existing amounts still fit and remain visible');
 assert.equal(folioNameOnly(compact,2),false,'Prior experimental compact markers cannot hide spending');
 assert.equal(folioNameOnly({...compact,w:3},2),false);
 assert.equal(folioNameOnly({...compact,w:1},2),true,'A true one-column card still keeps its name');
 const b=exampleBudget(),before=totals(b);
 b.board={...boardLayout(b),folio:{windows:[],orders:{},layouts:{web:[legacy,compact]}}};
 const restored=parseBook(serializeBook(b));
 assert.deepEqual(restored.board.folio.layouts.web,[legacy,compact]);
 assert.deepEqual(totals(restored),before);
});

test('full two-column summaries pack at 16px gaps without an unnecessary rounding row',()=>{
 const body={budget:272,home:304,food:184,cloud:184,contractors:184,operations:184};
 const heights=Object.fromEntries(Object.entries(body).map(([id,pixels])=>[id,folioMinimumRows(pixels,80)]));
 const rects=defaultFolioRects(['home','food','cloud','contractors','operations'],false,heights,2);
 const tracks=folioTracks(rects,body,80),starts=[0];for(const size of tracks)starts.push(starts.at(-1)+size+16);
 for(const [above,below] of [['cloud','contractors'],['contractors','operations'],['budget','food']])assert.equal(starts[at(rects,below).y]-starts[at(rects,above).y]-body[above],16);
 assert.equal(heights.home,4,'The taller first category keeps a separate row boundary');
});

test('ambiguous legacy heights are preserved; explicitly automatic heights stay content-sized',()=>{
 const minimum=folioMinimumRows(184,80);
 assert.equal(minimum,2);
 assert.equal(folioCardHeight(184,3,minimum,80),272,'An unmarked prior resize cannot silently shrink');
 assert.equal(folioCardHeight(184,3,minimum,80,false),184,'An explicitly automatic summary remains content-sized');
 assert.equal(folioCardHeight(184,3,minimum,80,true),272,'A deliberate new vertical resize is honored');
 assert.equal(folioCardHeight(184,4,minimum,80),368,'An unambiguously enlarged legacy card keeps its size');
});

test('new automatic spans and long-name sidebar bodies keep exact gaps without inflating wide peers',()=>{
 const ids=['home','food','cloud','contractors','operations'],body={budget:272,home:304,food:184,cloud:200,contractors:216,operations:224};
 const heights=Object.fromEntries(Object.entries(body).map(([id,pixels])=>[id,folioMinimumRows(pixels,80,ids.slice(2).includes(id))]));
 const rects=defaultFolioRects(ids,false,heights,2),tracks=folioTracks(rects,body,80),starts=[0];
 for(const h of tracks)starts.push(starts.at(-1)+h+16);
 for(const [above,below] of [['cloud','contractors'],['contractors','operations']])
  assert.equal(starts[at(rects,below).y]-starts[at(rects,above).y]-body[above],16);
 assert.equal(heights.home,4,'The approved wide-card minimum is unchanged');
 assert.ok(rects.every(r=>r.heightEdited===false),'Every new default explicitly records automatic height');
 const saved=[{id:'cloud',x:10,y:0,w:2,h:3,heightEdited:false}];
 assert.equal(fitFolioRects(saved,measures({cloud:2}),12)[0].h,2,'Marked automatic layout spans follow the measured minimum');
 assert.equal(fitFolioRects(saved,measures(),12)[0].h,3,'An unvisited profile preserves its last known span');
});

test('explicit height intent survives the real backup validator without changing money',()=>{
 const b=exampleBudget(),before=totals(b),rect={id:b.categories[0].id,x:0,y:0,w:2,h:3,heightEdited:true};
 b.board={...boardLayout(b),folio:{windows:[],orders:{},layouts:{web:[rect]}}};
 const restored=parseBook(serializeBook(b));
 assert.deepEqual(restored.board.folio.layouts.web,[rect]);
 assert.deepEqual(totals(restored),before);
 rect.heightEdited='yes';
 assert.throws(()=>serializeBook(b),/Folio height preference/);
});

test('hiding then restoring a shortened automatic card does not falsely displace its neighbor',()=>{
 const authored=[{id:'a',x:0,y:0,w:2,h:3,heightEdited:false},{id:'b',x:0,y:2,w:2,h:2,heightEdited:false}];
 const before=fitFolioRects(authored,measures({a:2,b:2}),12);
 const hiddenSave=mergeFolioPlacement(authored,before,before);
 const visible=fitFolioRects(hiddenSave.filter(r=>r.id!=='a'),measures({b:2}),12);
 const all=hiddenSave.map(r=>at(visible,r.id)??r);
 const restored=restoreFolioRects(all,new Set(['a','b']),new Set(['a']),12,8);
 const saved=mergeFolioPlacement(hiddenSave,all,restored);
 assert.deepEqual([at(saved,'b').x,at(saved,'b').y],[0,2],'A two-row automatic card fits above its original neighbor');
 assert.equal(at(saved,'a').heightEdited,false,'Remembering its last measured span is not a manual resize');
});

test('Budget figures use measured currency so larger text stays whole at full phone width',()=>{
 assert.equal(folioBudgetColumns(350,9,true,168),1);
 assert.equal(folioBudgetColumns(350,9,true,90),2);
 assert.equal(folioBudgetColumns(350,17,true,90),2);
 assert.equal(folioBudgetColumns(650,9,false,300),1);
});

test('Budget width floor keeps two safe grid columns or the full phone width for larger text',()=>{
 assert.equal(folioBudgetMinSpan(350,90,true),2);
 assert.equal(folioBudgetMinSpan(350,145,true),4);
 assert.equal(folioBudgetMinSpan(272,90,true),4);
 assert.equal(folioBudgetMinSpan(1280,40,false),2);
 assert.equal(folioBudgetMinSpan(350,2000,true),4);
 for(const [width,currencyWidth] of [[350,90],[350,145],[272,90]]){
  const min=folioBudgetMinSpan(width,currencyWidth,true),authored=[{id:'budget',x:2,y:0,w:2,h:1}],m=measures({}, {budget:min});
  const projected=fitFolioRects(authored,m,4);
  assert.equal(projected[0].w,min);assert.ok(projected[0].x+min<=4);
  assert.deepEqual(authored,[{id:'budget',x:2,y:0,w:2,h:1}]);
 }
});

test('category overage uses paid plus open commitments, not estimates, and preserves source facts',()=>{
 const b=exampleBudget(),id=b.categories[0].id;b.total=24000;
 b.categories=[{...b.categories[0],amount:12000}];
 b.expenses=[{...b.expenses[0],categoryId:id,amount:9800,status:'paid',history:['paid']},{...b.expenses[0],id:'open',categoryId:id,amount:5600,status:'committed',history:['committed']},{...b.expenses[0],id:'estimate',categoryId:id,amount:60000,status:'planned',history:['planned']}];
 const before=structuredClone(b);
 assert.equal(categoryOverage(b,id),3400);assert.deepEqual(b,before);
 b.categories[0].amount=15400;assert.equal(categoryOverage(b,id),0);
 b.categories[0].amount=20000;assert.equal(categoryOverage(b,id),0);
 b.categories[0].amount=0;assert.equal(categoryOverage(b,id),15400);
 b.budgetSet=false;assert.equal(categoryOverage(b,id),0);
 b.budgetSet=true;b.categories[0].amount=.29;b.expenses=b.expenses.slice(0,2).map((e,i)=>({...e,amount:i?.2:.1}));
 assert.equal(categoryOverage(b,id),.01);
 b.expenses=b.expenses.map(e=>({...e,status:'planned',history:['planned']}));assert.equal(categoryOverage(b,id),0);
 assert.equal(categoryOverage(b,'budget'),0);assert.equal(categoryOverage(b,'missing'),0);
});

test('widening at the right edge saves an in-bounds rectangle that survives the real backup validator',()=>{
 for(const [profile,columns] of [['phone',4],['web',12]]){
  const b=changeFolio(exampleBudget(),{type:'reset'}),id=b.categories[0].id,before=structuredClone(b.expenses);
  const authored=[{id:'budget',x:0,y:0,w:2,h:1},{id,x:columns-1,y:1,w:1,h:1}],m=measures({}, {[id]:2},[id]);
  const next=commitFolioEdit(authored,m,columns,id,{w:3});
  b.board.folio.layouts={[profile]:next};
  assert.doesNotThrow(()=>serializeBook(b));
  assert.deepEqual(at(next,id),{id,x:columns-3,y:1,w:3,h:1});
  const restored=parseBook(serializeBook(b)),visible=fitFolioRects(restored.board.folio.layouts[profile],m,columns);
  assert.equal(at(visible,id).w,3);assert.equal(at(visible,id).x,columns-3);assert.deepEqual(restored.expenses,before);
 }
});

test('Budget stays at its requested row after moving right beside two adaptively widened folded cards',()=>{
 const authored=[{id:'budget',x:4,y:0,w:6,h:1},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],before=structuredClone(authored);
 const m=measures({budget:3,travel:2,together:2},{travel:2,together:2},['travel','together']);
 const next=commitFolioEdit(authored,m,12,'budget',{x:5}),content=fitFolioRects(next,m,12);
 assert.deepEqual([at(content,'budget').x,at(content,'budget').y,at(content,'budget').h],[5,0,3]);
 for(const selected of ['budget','travel','together']){
  const editor=editorFolioRects(content,selected,1);
  assert.equal(at(editor,'budget').y,0);assert.ok(clear(editor));
  assert.equal(at(editor,selected).y,at(content,selected).y);
 }
 assert.equal(at(next,'budget').h,1);assert.equal(at(next,'travel').w,1);assert.deepEqual(authored,before);
});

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
 const m=measures({}, {travel:2,together:2},['travel','together']),projected=fitFolioRects(authored,m,12);
 const result=commitFolioEdit(authored,m,12,'budget',{h:6}),visible=fitFolioRects(result,m,12);
 assert.equal(at(visible,'budget').h,6);assert.equal(at(visible,'travel').h,1);assert.deepEqual(authored,before);
 for(const id of ['travel','together'])assert.deepEqual(at(visible,id),at(projected,id));
 assert.equal(commitFolioEdit(authored,m,12,'budget',projected[0]),authored);
});
test('explicit folded-node edits author only their changed coordinates or dimensions and logical collisions',()=>{
 const authored=[{id:'budget',x:0,y:0,w:10,h:5},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],m=measures({}, {travel:2,together:2},['travel','together']);
 const moved=fitFolioRects(commitFolioEdit(authored,m,12,'together',{y:3}),m,12);
 assert.equal(at(moved,'together').y,3);
 const wider=commitFolioEdit(authored,m,12,'travel',{w:3}),visible=fitFolioRects(wider,measures({}, {travel:2,together:2},['together']),12);
 assert.equal(at(visible,'travel').w,3);assert.equal(at(visible,'travel').y,0);assert.ok(clear(visible));
 for(const id of ['budget','together'])for(const key of ['x','w','h'])assert.equal(at(wider,id)[key],at(authored,id)[key]);
});

test('an explicit folded Move up displaces its visible collision instead of snapping back',()=>{
 for(const height of [1,2]){
  const authored=[{id:'budget',x:0,y:0,w:10,h:5},{id:'travel',x:10,y:0,w:1,h:1},{id:'together',x:11,y:0,w:1,h:1}],before=structuredClone(authored);
  const m=measures({travel:height,together:height},{travel:2,together:2},['travel','together']),project=source=>fitFolioRects(source,m,12);
  const projected=project(authored),selected=projected.find(r=>r.id==='together'),requested={...selected,y:selected.y-1};
  const result=commitFolioEdit(authored,m,12,'together',{y:requested.y}),visible=project(result);
  assert.equal(visible.find(r=>r.id==='together').y,requested.y);
  assert.ok(visible.find(r=>r.id==='travel').y>=requested.y+height);
  assert.deepEqual(result[0],authored[0]);assert.equal(result[1].w,1);assert.equal(result[2].w,1);assert.deepEqual(authored,before);
 }
});

test('narrowing an adaptively widened folded card cannot unfold its one-column source',()=>{
 const authored=[{id:'travel',x:10,y:0,w:1,h:1}],before=structuredClone(authored);
 for(const width of [2,3]){
  const m=measures({}, {travel:width},['travel']);
  const narrowed=commitFolioEdit(authored,m,12,'travel',{w:width-1});
  assert.equal(narrowed,authored);
  const widened=commitFolioEdit(authored,m,12,'travel',{w:width+1});
  assert.equal(widened[0].w,width+1);
 }
 assert.deepEqual(authored,before);
});

test('an explicit move saves content collision pushes, never edit-handle-only pushes',()=>{
 for(const [height,otherY,expected] of [[1,1,1],[2,2,2],[2,1,2]]){
  const authored=[{id:'budget',x:0,y:0,w:4,h:1},{id:'other',x:4,y:otherY,w:4,h:1}],before=structuredClone(authored);
  const m=measures({budget:height}),content=fitFolioRects(authored,m,12),editor=editorFolioRects(content,'budget',1);
  assert.ok(at(editor,'other').y>=at(content,'other').y);
  const result=commitFolioEdit(authored,m,12,'budget',{x:1}),visible=fitFolioRects(result,m,12);
  assert.equal(at(visible,'other').y,expected);assert.equal(result[0].h,1);assert.equal(result[0].x,1);assert.deepEqual(authored,before);
 }
});

test('content-sized rows leave exactly 16px below Budget without stretching it to Home',()=>{
 const rects=[{id:'home',x:0,y:0,w:4,h:4},{id:'budget',x:4,y:0,w:6,h:3},{id:'everyday',x:4,y:3,w:6,h:3}];
 const tracks=folioTracks(rects,{home:368,budget:272,everyday:208},80);
 assert.deepEqual(tracks,[80,80,80,80,48,48]);
 assert.equal(tracks.slice(0,3).reduce((a,b)=>a+b+16,0)-272,16);
 assert.deepEqual(folioTracks([{id:'a',x:0,y:0,w:1,h:1},{id:'b',x:0,y:3,w:1,h:1}],{a:72,b:80},80),[72,80,80,80]);
});

test('folded cards keep their own height beside a taller folded peer',()=>{
 for(const authoredHeight of [1,4]){
  const result=fitFolioRects([{id:'budget',x:0,y:0,w:10,h:5},{id:'long',x:10,y:0,w:1,h:authoredHeight},{id:'short',x:11,y:0,w:1,h:1},{id:'below',x:11,y:1,w:1,h:1}],measures({budget:5,long:2,short:1,below:1},{},['long','short','below']),12);
  assert.equal(result.find(r=>r.id==='long').h,Math.max(2,authoredHeight),'Own natural minimum and authored size are honored');
  assert.equal(result.find(r=>r.id==='short').h,1,'A valid one-row drop stays one row beside natural or authored tall peers');
  assert.equal(result.find(r=>r.id==='below').y,1);
 }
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
 for(const c of b.categories){const nodeId=s.Nodes.find(n=>n.kind==='Category'&&n.name===c.name)?.id;assert.equal(s.Totals.find(t=>t.nodeId===nodeId&&t.metric==='Allocation').valueCents,Math.round(c.amount*100));}
 assert.equal(s.Nodes.find(n=>n.kind==='Project').period,b.period);
 assert.ok(folioMarkdown(s).includes('second line'));assert.ok(folioCsv([{note:'=1+2'}],['note']).includes("'=1+2"));
 const initial=sectionAmount(b,'budget','paid');b.expenses[0].status='paid';assert.equal(folioSnapshot(b).Entries[0].stage,'paid');assert.ok(sectionAmount(b,'budget','paid')>=initial);
 for(const bytes of [folioTables(s),folioWorkbook(s)])assert.equal(new DataView(bytes.buffer).getUint32(0,true),0x04034b50);
});
test('finance exports preserve a new expense ID with a custom prefix and no separator',()=>{
 const budget=editIdAlignment(exampleBudget(),{expensePrefix:'TEAM',incomePrefix:'',includePeriod:false,padding:4,separator:''});
 const id=nextLedgerId('expense',observedLedgerIds('expense',budget),budget.idAlignment,budget.period);
 const saved=applyQuickAdd(budget,{id,label:'Team supplies',amount:12.50,categoryId:budget.categories[0].id});
 const snapshot=folioSnapshot(saved);
 assert.equal(snapshot.Entries.find(row=>row.description==='Team supplies')?.id,'TEAMEX0001');
 assert.ok(snapshot.Audit.some(row=>row.recordId==='TEAMEX0001'));
 assert.match(folioMarkdown(snapshot),/\| TEAMEX0001 \|[^\n]*\| Team supplies \|/);
});
test('unbudgeted exports keep Approved and Left to spend unset',()=>{
 const b=exampleBudget();b.budgetSet=false;const s=folioSnapshot(b);assert.equal(s.Totals.find(t=>t.metric==='Approved').valueCents,'');assert.equal(s.Totals.find(t=>t.metric==='Left to spend').valueCents,'');
});
test('Markdown preserves project dates, ownership and relationship joins without copying source entries',()=>{
 const b=exampleBudget();b.period='2026-11';b.startDate='2026-11-01';b.endDate='2026-11-30';b.categories[0].owner='Ari';b.categories[0].glCode='6100';
 const snapshot=folioSnapshot(b,{id:'book-one',name:'My book'}),before=structuredClone(snapshot),md=folioMarkdown(snapshot);
 const bookId=snapshot.Nodes.find(n=>n.kind==='Book').id;
 for(const line of [bookId,'2026-11','2026-11-01','2026-11-30','Ari','6100'])assert.ok(md.includes(line),line);
 for(const r of snapshot.Relationships)assert.ok(md.includes(`| ${r.fromId} | ${r.toId} | ${r.type} |`));
 for(const e of snapshot.Entries)assert.ok(md.includes(e.id));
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
 const hydrated=hydrateFolioRects(saved,[{id:'new-category',x:0,y:0,w:2,h:2},...saved]);
 assert.equal(hydrated.rects[1].y,0,'hydration does not pack');
 assert.deepEqual([...hydrated.unsaved],['new-category']);
 const result=fitFolioRects(hydrated.rects,measures(),4,hydrated.unsaved);
 assert.equal(at(result,'budget').y,0);assert.equal(at(result,'new-category').y,4);assert.equal(saved.length,1);
});
test('content growth pushes the card below, not a different column into a taller span',()=>{
 const rects=[{id:'tall',x:0,y:0,w:4,h:3},{id:'short',x:4,y:0,w:4,h:1},{id:'below',x:4,y:1,w:4,h:1}];
 const result=fitFolioRects(rects,measures({tall:3,short:1,below:1}),12);
 const short=result.find(r=>r.id==='short'),below=result.find(r=>r.id==='below');
 assert.equal(short.h,1);assert.equal(below.y,1);
 const grown=fitFolioRects(rects,measures({tall:3,short:2,below:1}),12);
 assert.equal(grown.find(r=>r.id==='short').h,2);assert.equal(grown.find(r=>r.id==='below').y,2);assert.equal(grown[0].y,rects[0].y);assert.equal(rects[1].h,1);
});


test('resize cascades flow into dense reading-order space instead of deep holes',()=>{
 const rects=[
  {id:'budget',x:0,y:0,w:6,h:5},{id:'home',x:6,y:0,w:3,h:5},{id:'food',x:9,y:0,w:3,h:5},
  {id:'getting',x:0,y:5,w:4,h:3},{id:'family',x:4,y:5,w:4,h:3},{id:'little',x:8,y:5,w:4,h:3},{id:'planned',x:0,y:8,w:4,h:3},
 ];
 const target={...rects[1],w:4,h:6};
 const pushed=pushFolioRects(rects,target,12,30),flowed=cascadeFolioRects(rects,target,12,30);
 assert.equal(at(pushed,'food').x,9);assert.equal(at(pushed,'little').y,11,'nearest-slot pushes leave the scattered baseline this replaces');
 assert.deepEqual(['food','getting','family','little','planned'].map(id=>[at(flowed,id).x,at(flowed,id).y]),[[0,5],[3,6],[7,6],[3,9],[7,9]]);
 assert.ok(clear(flowed));assert.equal(at(flowed,'home').x,6);assert.equal(at(flowed,'home').w,4);
 assert.deepEqual(flowFolioRects(rects,target,12,30),flowed,'resize flow is deterministic');
});

test('move cascades use the same dense flow while preserving the dragged destination',()=>{
 const rects=[
  {id:'budget',x:0,y:0,w:6,h:5},{id:'home',x:6,y:0,w:3,h:5},{id:'food',x:9,y:0,w:3,h:5},
  {id:'getting',x:0,y:5,w:4,h:3},{id:'family',x:4,y:5,w:4,h:3},{id:'little',x:8,y:5,w:4,h:3},{id:'planned',x:0,y:8,w:4,h:3},
 ];
 const target={...rects[1],x:0,y:5},next=cascadeFolioRects(rects,target,12,30);
 assert.deepEqual(['food','getting','family','little','planned'].map(id=>[at(next,id).x,at(next,id).y]),[[6,0],[3,5],[7,5],[3,8],[7,8]]);
 assert.deepEqual([at(next,'home').x,at(next,'home').y],[0,5]);assert.ok(clear(next));
});

test('resize without a collision keeps untouched peers exactly in place',()=>{
 const rects=[{id:'a',x:0,y:0,w:2,h:2},{id:'b',x:6,y:0,w:2,h:2}];
 const next=cascadeFolioRects(rects,{...rects[0],h:3},12,10);
 assert.deepEqual(at(next,'b'),rects[1]);
});

test('display availability explains empty chart choices without hiding available values',()=>{
 const b=exampleBudget(),home=b.categories[0].id,empty=b.categories[2].id;
 assert.equal(displayAvailability(b,'budget','history'),null);
 assert.equal(displayAvailability(b,home,'history'),'Needs two paid dates');
 assert.equal(displayAvailability(b,empty,'ring'),'Needs spending');
 assert.equal(displayAvailability(b,empty,'comparison'),'Needs a paid entry');
 assert.equal(displayAvailability(b,empty,'values'),null);
 const family=b.categories[3].id,plannedOnly={...b,expenses:b.expenses.filter(e=>e.categoryId!==family||e.status==='planned')};
 assert.ok(plannedOnly.expenses.some(e=>e.categoryId===family&&e.status==='planned'),'The fixture keeps a Planned estimate');
 assert.equal(displayAvailability(plannedOnly,family,'comparison','planned'),null);
 assert.equal(safeDisplay(plannedOnly,family,'comparison','planned'),'comparison');
 const noPlanned={...plannedOnly,expenses:plannedOnly.expenses.filter(e=>e.status!=='planned')};
 assert.equal(displayAvailability(noPlanned,family,'comparison','planned'),'Needs a planned entry');
 assert.equal(safeDisplay(noPlanned,family,'comparison','planned'),'values');
});

test('fixed-seed content-space edits preserve intent, peer facts, and deterministic row spacing',()=>{
 let seed=7,edits=0;
 const rnd=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return (seed>>12)%n;};
 for(let run=0;run<40000;run++){
  const columns=rnd(2)?12:4,n=2+rnd(6),ids=['budget',...'abcdefg'.slice(0,n-1)];
  const authored=ids.map(id=>{const w=Math.min(columns,id==='budget'?2+rnd(columns-1):1+rnd(columns));return {id,x:rnd(columns-w+1),y:rnd(6),w,h:1+rnd(2)};}),before=structuredClone(authored);
  const m=measures(Object.fromEntries(ids.map(id=>[id,1+rnd(4)])),Object.fromEntries(ids.map(id=>[id,1+rnd(3)])),authored.filter(r=>r.id!=='budget'&&r.w===1).map(r=>r.id));
  const unsaved=new Set(ids.filter(id=>id!=='budget'&&rnd(4)===0)),content=fitFolioRects(authored,m,columns,unsaved);
  assert.ok(clear(content));
  const saved=authored.filter(r=>!unsaved.has(r.id)),alone=fitFolioRects(saved,m,columns);
  for(const r of alone){
   assert.ok(at(content,r.id).y>=r.y);
   if(![...unsaved].some(id=>m.folded.has(id)))assert.equal(at(content,r.id).y,r.y,'new categories leave saved cards in place');
  }
  const id=ids[rnd(n)],seen=at(content,id),editor=editorFolioRects(content,id,1);
  assert.ok(clear(editor));assert.equal(at(editor,id).y,seen.y);
  for(const r of editor){const c=at(content,r.id);assert.ok(r.y>=c.y&&r.x===c.x&&r.w===c.w);}
  assert.equal(commitFolioEdit(authored,m,columns,id,{...seen},unsaved),authored);
  const kind=rnd(4),delta=kind===0?{x:Math.max(0,Math.min(columns-seen.w,seen.x+(rnd(2)?1:-1)))}:kind===1?{y:Math.max(0,seen.y+(rnd(2)?1:-1))}:kind===2?{w:Math.min(columns,seen.w+1)}:{h:seen.h+1};
  const next=commitFolioEdit(authored,m,columns,id,delta,unsaved),after=fitFolioRects(next,m,columns);
  assert.ok(next.every(r=>r.x>=0&&r.x+r.w<=columns),'saved rectangles fit their profile, not only their projection');
  assert.deepEqual(authored,before);
  const body=Object.fromEntries(content.map(r=>[r.id,r.h*96-16-8*rnd(9)])),tracks=folioTracks(content,body,80),lines=[0];
  tracks.forEach(v=>lines.push(lines.at(-1)+v+16));
  for(const r of content){assert.equal(lines[r.y]%8,0);assert.ok(lines[r.y+r.h]-lines[r.y]>=body[r.id]+16);}
  for(let k=1;k<lines.length;k++){
   const ends=content.filter(r=>r.y+r.h===k);
   if(ends.length)assert.equal(Math.min(...ends.map(r=>lines[k]-lines[r.y]-body[r.id])),16);
  }
  if(next===authored)continue;
  edits++;
  const want={...seen,...delta};want.x=Math.min(want.x,columns-want.w);
  assert.deepEqual([at(after,id).x,at(after,id).y,at(after,id).w],[want.x,want.y,want.w]);
  if(kind===3)assert.ok(at(after,id).h>=want.h);
  assert.ok(clear(after));
  for(const r of after)if(r.id!==id){const c=at(content,r.id);assert.ok(r.y>=c.y&&r.x===c.x&&r.w===c.w);}
  if(kind!==3)assert.equal(at(next,id).h,at(authored,id).h);
  if(kind!==2)assert.equal(at(next,id).w,at(authored,id).w);
  for(const r of next)if(r.id!==id)for(const key of ['x','w','h'])assert.equal(r[key],at(authored,r.id)[key]);
 }
 assert.ok(edits>30000);
});

test('adding from a category Planned section produces a Planned entry in that category', () => {
  const budget = exampleBudget();
  const categoryId = 'category-3';
  const action = sectionAdd('planned', categoryId);
  assert.deepEqual(action, { mode: 'form', status: 'planned', categoryId, label: 'Plan a spend' });
  assert.deepEqual(sectionAdd('committed', categoryId), { mode: 'form', status: 'committed', categoryId, label: 'Add a bill' });
  assert.deepEqual(sectionAdd('paid', categoryId), { mode: 'quick-add', status: 'paid', categoryId, label: 'Add a spend' });
  const saved = saveRepeatingEntry(budget, {
    id: 'train',
    categoryId: action.categoryId,
    description: 'Train fare',
    amount: 18,
    status: action.status,
    date: '2026-11-28',
    history: [action.status],
  }, { frequency: 'none', startDate: '2026-11-28' });
  const entry = saved.expenses.find(item => item.id === 'train');
  assert.equal(entry.status, 'planned');
  assert.equal(entry.categoryId, categoryId);
  assert.deepEqual(entry.history, ['planned']);
  assert.ok(sectionEntries(saved, categoryId, 'planned').some(item => item.id === 'train' && item.description === 'Train fare'));
  assert.equal(sectionEntries(saved, categoryId, 'paid').some(item => item.id === 'train'), false);
  assert.equal(sectionEntries(saved, categoryId, 'committed').some(item => item.id === 'train'), false);
});
