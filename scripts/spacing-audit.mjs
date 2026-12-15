// Cross-page UI quality gate. See docs/UI-QUALITY.md for scope and manual checks.
import {chromium,webkit} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as m from '../app/book/model.mjs';
import * as lm from '../app/book/library-model.mjs';
import {boardLayout} from '../app/book/board-model.mjs';
import {prepareRepeats,openPeriod} from '../app/book/repeat-model.mjs';
import {carryoverFixture} from './carryover-fixtures.mjs';
import {newProjectActivity} from '../app/book/activity-model.mjs';
import {setEntryReceipts} from '../app/book/receipt-model.mjs';
import {receiptHash,createReceiptBackup} from '../app/book/receipt-files.mjs';
if (process.argv.includes('--agent-native')) {
 const {auditAgentNative} = await import('./agent-native-spacing.mjs');
 await auditAgentNative();
 process.exit(process.exitCode ?? 0);
}
const receiptBytes=await fs.readFile(new URL('../tests/fixtures/receipt-local.jpg',import.meta.url));
const receiptBlob=new Blob([receiptBytes],{type:'image/jpeg'}),receiptSha=await receiptHash(receiptBlob);
const root=process.env.SPACING_OUT||'artifacts/spacing';
const base=process.env.BASE_URL||'http://localhost:3000/';
await fs.mkdir(root,{recursive:true});
const template=m.exampleBudget();
template.sample=false;
template.categories[0].name='Home, bills and long-term improvements';
const longCategory='Home, bills and long-term improvement reserves for the next renovation';
const labelFitsSelect=label=>label.evaluate(el=>{
 const text=el.getBoundingClientRect(),select=el.previousElementSibling.getBoundingClientRect();
 return el.scrollWidth<=el.clientWidth && text.top>=select.top && text.bottom<=select.bottom;
});
template.expenses=Array.from({length:5},(_,i)=>({
 ...template.expenses[0],id:'spacing-entry-'+i,
 description:i===0?'A longer spending entry with a receipt and project details':'Spending entry '+(i+1),
 amount:i===4?999999999.99:125.5+i,notes:'## Receipt\nA note attached to this entry. [[Home, bills and long-term improvements]] #home'
}));
const modes=['Household','Just me','Team'],widths=[320,390,430,768,1440];
let library=lm.emptyLibrary();
for(const [i,profile] of modes.entries()){
 let b=structuredClone(template);b.id='spacing-'+i;b.name=profile+' November project';b.profile=profile;b.total=[1200,3000,10000][i];b.notes='Existing project note for spacing review.';
 b.categories=b.categories.map(c=>({...c,owner:profile==='Team'?'SHUAI':'',glCode:profile==='Team'?'001230':''}));
 b.expenses=b.expenses.map((e,j)=>{const status=['planned','committed','paid','paid','paid'][j];return {...e,status,history:[status]};});
 b.period='2026-11';b.startDate='2026-11-01';b.endDate='2026-11-30';
 b.incomeEntries=[
  {id:'spacing-income-received',description:'Payment received',amount:1500,status:'received',date:b.startDate,history:['received']},
  {id:'spacing-income-expected',description:'Payment expected',amount:850,status:'expected',date:b.startDate,history:['expected']},
 ];
 const repeatEntry=b.expenses.at(-1),repeatId='spacing-repeat-'+i;
 repeatEntry.repeatId=repeatId;repeatEntry.occurrenceDate='2026-11-01';repeatEntry.date='2026-11-01';
 b.repeatRules=[{id:repeatId,frequency:'monthly',startDate:'2026-11-01',description:repeatEntry.description,amount:repeatEntry.amount,categoryId:repeatEntry.categoryId,skipped:[]}];
 const photos=[0,1].map(j=>({id:`00000000-0000-4000-8000-${String(i*2+j).padStart(12,'0')}`,entryId:repeatEntry.id,name:'Receipt photo',type:'image/jpeg',size:receiptBlob.size,sha256:receiptSha,addedAt:'2026-11-21T10:48:00.000Z'}));
 b=setEntryReceipts(b,repeatEntry.id,photos.map(a=>a.id),photos);
 b=setEntryReceipts(b,repeatEntry.id,[photos[0].id]);
 b.autoSortRules=[{id:'spacing-payee-'+i,payee:'Netflix',categoryId:b.categories[1].id,profile,paused:false},{id:'spacing-payee-long-'+i,payee:'A very long merchant payee name with extra receipt references and project details',categoryId:b.categories[0].id,profile,paused:true},{id:'spacing-payee-missing-'+i,payee:'Old category payee',categoryId:'missing-category',profile,paused:false}];
 b=prepareRepeats(b);
 library=lm.changeLibrary(library,{type:'book',name:profile+' book',project:b});
 library=lm.changeLibrary(library,{type:'member',bookId:library.books.at(-1).id,name:'Avery Reynolds',role:'Viewer'});
 const activityBookId=library.books.at(-1).id;
 library=lm.changeLibrary(library,{type:'plan',plan:'Pro'});
 library=lm.changeLibrary(library,{type:'customize',projectId:b.id,values:{
  budget:{code:'ROOT',color:'#223344'},[`category:${b.categories[0].id}`]:{code:'HOME',color:'#112233'}
 }});
 library=lm.changeLibrary(library,{type:'plan',plan:'Free'});
 for (const number of [1,2]) {
  const project={...m.blankBudget(profile),id:`spacing-general-${i}-${number}`,name:'General',created:true};
  library=lm.changeLibrary(library,{type:'project',bookId:activityBookId,project});
  library=lm.changeLibrary(library,{type:'update',project:{...project,
   events:[{text:`General project ${number} activity`,at:'2026-11-22T12:00:00.000Z'}]}});
 }
 const audited={...m.blankBudget(profile),id:`spacing-audit-${i}`,name:'Audit example',created:true,
  ...newProjectActivity('Avery Reynolds','Audit example')};
 audited.categories[0].name=longCategory;
 const entry={id:'audit-plumber',description:'Plumber booking',categoryId:audited.categories[0].id,amount:42,status:'committed',date:'2026-11-01',history:['committed']};
 library=lm.changeLibrary(library,{type:'project',bookId:activityBookId,project:{...audited,expenses:[entry]}});
 library=lm.changeLibrary(library,{type:'update',project:m.editExpense(lm.activeBudget(library),entry.id,{status:'paid'})});
 const negative={...structuredClone(b),id:'spacing-currency-'+i,name:'Long currency '+profile,total:1.11};
 negative.expenses=negative.expenses.map((e,j)=>{const status=j===0?'committed':j===1?'paid':'planned';return {...e,amount:j<2?99999999.99+j/100:.01,status,history:[status]};});
 library=lm.changeLibrary(library,{type:'book',name:'Long currency '+profile+' book',project:negative});
 const half={...structuredClone(b),id:'spacing-half-currency-'+i,name:'Half width currency '+profile,total:1200};
 half.expenses=half.expenses.map((e,j)=>{const status=j===0?'paid':'planned';return {...e,amount:j===0?1000:.01,status,history:[status]};});
 half.board={...boardLayout(half),folio:{windows:[],orders:{},layouts:{phone:[{id:half.categories[0].id,x:0,y:1,w:2,h:1,heightEdited:false}]}}};
 library=lm.changeLibrary(library,{type:'book',name:'Half width currency '+profile+' book',project:half});
 const compact={...structuredClone(half),id:'spacing-compact-budget-'+i,name:'Compact budget '+profile,total:8,expenses:[],incomeEntries:[],
  board:{...boardLayout(half),folio:{windows:[],orders:{},layouts:{phone:[{id:'budget',x:2,y:0,w:2,h:1}]}}}};
 library=lm.changeLibrary(library,{type:'book',name:compact.name+' book',project:compact});
 const signal={...m.blankBudget(profile),id:'spacing-clear-signal-'+i,name:'Clear Signal QA '+profile,total:4800,budgetSet:true,created:true,period:b.period,startDate:b.startDate,endDate:'2027-01-31'};
 const everyday=signal.categories[1];
 signal.expenses=[
  {...half.expenses[1],categoryId:everyday.id,date:'2026-11-03',amount:650},
  {...b.expenses[1],categoryId:everyday.id,date:'2026-11-05',amount:1200},
  ...[720,180,2950].map((amount,j)=>({...b.expenses[2+j],categoryId:j===2?signal.categories[2].id:everyday.id,date:['2026-11-10','2026-11-17','2026-11-20'][j],amount})),
 ].map(({categoryId,date,description,amount,status},j)=>({categoryId,date,description,amount,status,id:`signal-qa-entry-${j}`,history:[status]}));
 const historyDisplays={budget:'ring',['category:'+everyday.id]:'history','budget/section:paid':'history'};
 signal.board={...boardLayout(signal),folio:{windows:[],orders:{},displays:{phone:historyDisplays,web:historyDisplays},
  layouts:{phone:[{id:everyday.id,x:0,y:1,w:2,h:1,heightEdited:false}]}}};
 library=lm.changeLibrary(library,{type:'book',name:signal.name+' book',project:signal});
 const future={...openPeriod(structuredClone(b),'2026-12',{startDate:'2026-12-01',endDate:'2026-12-31'}),id:'spacing-future-'+i,name:'Future '+profile};
 library=lm.changeLibrary(library,{type:'book',name:'Future '+profile+' book',project:future});
 const empty={...m.blankBudget(profile),id:'spacing-empty-'+i,name:'Empty '+profile,total:100,created:true,categories:[],startDate:'2026-11-01',endDate:'2026-11-30'};
 library=lm.changeLibrary(library,{type:'book',name:'Empty '+profile+' book',project:empty});
 for(const variant of ['unset','adjusted','empty'])library=lm.changeLibrary(library,{type:'book',name:`Carryover ${variant} ${profile}`,project:carryoverFixture(profile,variant)});
}
library=lm.changeLibrary(library,{type:'select',id:'spacing-0'});
await fs.writeFile(root+'/fixtures.md',lm.serializeLibrary(library));
await fs.writeFile(root+'/fixtures.fennuma',await createReceiptBackup(library,async()=>receiptBlob));
let rows=[];
const engines=process.env.ENGINES?.split(',')||['chromium','webkit'];
const selectedWidths=process.env.WIDTHS?process.env.WIDTHS.split(',').map(Number):widths;
const selectedModes=process.env.MODES?process.env.MODES.split(','):modes;
const bottomTabStates=new Set(['board','entries-add','entries-edit','entries-filter','income','books','activity','profile-free',
 'setup-book','budget-settings','allocations','carryover-review','statement-source-choice','report','report-pro-customization','future-report']);
for(const engine of engines){
 const browser=await ({chromium,webkit}[engine]).launch({headless:true,...(engine==='chromium'&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:1,...(engine==='webkit'?{isMobile:true}:{})});
 let p=await context.newPage();p.setDefaultTimeout(8000);
 const runtimeErrors=[];
 p.on('pageerror',e=>runtimeErrors.push(String(e)));
 const settle=()=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const click=async n=>{
  if(n==='Open budget details'){
   const details=p.getByRole('button',{name:'Budget details & settings',exact:true});
   if(!await details.isVisible())await p.locator('[data-folio-content="budget"] .folio-grid-open').click();
   await details.click();
  } else if(n==='Import statement'){
   const capture=p.getByRole('dialog',{name:'Capture',exact:true});
   if(!await capture.isVisible()){
    await p.getByRole('button',{name:'Add a spend',exact:true}).click();
    await p.getByRole('button',{name:'Statement',exact:true}).click();
   } else await capture.getByRole('button',{name:/^Statement file/}).click();
  } else await p.getByRole('button',{name:n,exact:true}).click();
 };
 const dismissToast=async()=>{const dismiss=p.getByRole('button',{name:'Dismiss notification',exact:true});if(await dismiss.count())await dismiss.click();else if(await p.locator('.toast').count())await p.locator('.toast').waitFor({state:'detached'});};
 const nav=async n=>{
  if(n==='Profile')await click('Open your profile');
  else if(n==='Books'){
   const books=p.locator('.library-backup');
   if(await books.isVisible())return;
   const browse=p.getByRole('button',{name:'Browse books',exact:true});
   if(await browse.isVisible())await browse.click();
   else {
    const back=p.getByRole('button',{name:'Back to project',exact:true});
    if(await back.isVisible())await back.click();
    await p.getByRole('button',{name:/^Switch book or project:/}).click();await click('Manage books');
   }
   await books.waitFor();
  }
  else {const mobile=p.locator('.mobile-nav');const bar=await mobile.isVisible()?mobile:p.locator('.product-topbar nav');await bar.getByRole('button',{name:n,exact:true}).click();}
  // Match the screenshot driver's navigation contract: go() hands focus to
  // H1 on the next task. Do not let that handoff interrupt a field edit.
  await p.waitForFunction(()=>document.activeElement?.tagName==='H1');
 };
 const getLibrary=async()=>{const s=await p.evaluate(()=>localStorage.getItem('ellies-book:library:v1.md'));return s?lm.parseLibrary(s):lm.emptyLibrary();};
 const openProject=async name=>{
  await nav('Books');
  const book=(await getLibrary()).books.find(b=>b.projects.some(project=>project.name===name));
  await click('Select book: '+book.name);
  await click('Open '+name);
  await p.waitForFunction(()=>document.activeElement?.tagName==='H1');
 };
 const openReport=async()=> {
  const current=await getLibrary(),book=current.books.find(b=>b.projects.some(project=>project.id===current.activeProjectId));
  await nav('Books');
  const section=p.locator('.library-book').filter({has:p.getByRole('heading',{name:book.name,exact:true})});
  await section.getByRole('button',{name:'Exports',exact:true}).click();
  const active=lm.activeBudget(current);
  await section.locator('.project-exports').filter({has:p.getByRole('heading',{name:active.name,exact:true})})
   .getByRole('button',{name:'Report',exact:true}).click();
  await p.waitForFunction(()=>document.activeElement?.tagName==='H1');
 };
 const finances=l=>JSON.stringify(l.books.flatMap(b=>b.projects).map(b=>{const x=structuredClone(b);delete x.board;return x;}).sort((a,b)=>a.id.localeCompare(b.id)));
 async function checkBottomTabClearance(state,tabExtra=0){
  const data=await p.evaluate(async tabExtra=>{
   const nav=document.querySelector('.mobile-nav'),main=document.querySelector('main'),doc=document.scrollingElement;
   const {scrollTop,scrollLeft}=doc,originalPadding=nav.style.paddingBottom;
   try{
    if(tabExtra)nav.style.paddingBottom=(parseFloat(getComputedStyle(nav).paddingBottom)+tabExtra)+'px';
    scrollTo(scrollLeft,doc.scrollHeight);
    await new Promise(requestAnimationFrame);
    const viewportHeight=Math.min(doc.clientHeight,visualViewport?.height??doc.clientHeight);
    const atMax=Math.abs(Math.max(0,doc.scrollHeight-viewportHeight)-doc.scrollTop)<1;
    const bar=nav.getBoundingClientRect(),mainStyle=getComputedStyle(main);
    const gap=bar.top-(main.getBoundingClientRect().bottom-parseFloat(mainStyle.paddingBottom));
    const obscured=[];
    const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT),range=document.createRange();
    let node;
    while((node=walker.nextNode())){
     const parent=node.parentElement,closed=parent.closest('details:not([open])');
     if(!node.textContent.trim()||getComputedStyle(parent).visibility==='hidden'||closed&&!closed.querySelector('summary')?.contains(parent))continue;
     range.selectNodeContents(node);
     if([...range.getClientRects()].some(rect=>rect.width>0&&rect.height>0&&rect.bottom>bar.top&&rect.top<bar.bottom))obscured.push(node.textContent.trim());
    }
    return {atMax,gap,obscured,barOffset:Math.abs(bar.bottom-viewportHeight)};
   }finally{
    nav.style.paddingBottom=originalPadding;
    scrollTo(scrollLeft,scrollTop);
   }
  },tabExtra);
  const label=state+(tabExtra?' with taller bottom tabs':'');
  assert.equal(data.atMax,true,label+' must be checked at maximum scroll');
  assert.ok(data.barOffset<=1,label+' needs visible bottom tabs at maximum scroll; offset '+data.barOffset);
  assert.deepEqual(data.obscured,[],label+' has content behind the bottom tabs');
  assert.ok(data.gap>=15,label+' needs a 16px bottom tab gap; got '+data.gap);
 }
 let baseline=null;
 async function snap(state,md,w,{shot=true}={}){
  // Sample final geometry, not a content reflow's FLIP transition.
  await settle();
  if(w===390&&bottomTabStates.has(state)&&!await p.locator('dialog:modal').count())await checkBottomTabClearance(state);
  const data=await p.evaluate((state)=>{
   const modal=document.querySelector('dialog[open],.ai-sheet');
   const visible=e=>{let r=e.getBoundingClientRect();const closed=e.closest('details:not([open])');return (!closed||closed.querySelector('summary')?.contains(e))&&r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&(!modal||modal.contains(e));};
   const rr=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   const text=e=>(e.getAttribute('aria-label')||e.textContent||e.getAttribute('name')||e.type||'').trim().replace(/\s+/g,' ').slice(0,110);
   const fields=[...document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=radio]):not([type=checkbox]),textarea,select')].filter(visible).map(e=>{
    const label=e.closest('label'),r=rr(e),l=label?rr(label):null;
    return {name:text(label||e),type:e.type,rect:r,label:l,overflow:l?Math.max(0,r.right-l.right,l.x-r.x):0,appearance:getComputedStyle(e).appearance};
   });
   const controls=[...document.querySelectorAll('main button,main summary,dialog button,.ai-sheet button')].filter(visible);
   const small=controls.filter(e=>{let r=rr(e);return r.w<43.5||r.h<43.5;}).map(e=>({name:text(e),rect:rr(e)}));
   const overlaps=[];
   for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){
    const a=controls[i],b=controls[j];if(a.contains(b)||b.contains(a))continue;
    if((a.classList.contains('signal-card-log')&&b.classList.contains('signal-card-details'))||(b.classList.contains('signal-card-log')&&a.classList.contains('signal-card-details')))continue;
    const x=rr(a),y=rr(b),iw=Math.min(x.right,y.right)-Math.max(x.x,y.x),ih=Math.min(x.bottom,y.bottom)-Math.max(x.y,y.y);
    if(iw>1&&ih>1)overlaps.push({a:text(a),b:text(b),width:iw,height:ih});
   }
   const dates=fields.filter(e=>e.type==='date');
   const dateOverlap=[];
   for(let i=0;i<dates.length;i++)for(let j=i+1;j<dates.length;j++){
    const a=dates[i].rect,b=dates[j].rect;if(Math.min(a.right,b.right)>Math.max(a.x,b.x)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.y,b.y)+1)dateOverlap.push([dates[i].name,dates[j].name]);
   }
   const crossings=[];
   const headings=[...document.querySelectorAll('.garden-section-label h2')].filter(visible);
   for(const path of document.querySelectorAll('.garden-links path')){
    const matrix=path.getScreenCTM();if(!matrix)continue;
    for(const h of headings){
     const range=document.createRange();range.selectNodeContents(h);const boxes=[...range.getClientRects()];
     let found=false;for(let n=0;n<path.getTotalLength();n+=1){let pt=path.getPointAtLength(n).matrixTransform(matrix);if(boxes.some(r=>pt.x>r.left&&pt.x<r.right&&pt.y>r.top&&pt.y<r.bottom)){found=true;break;}}
     if(found)crossings.push({heading:h.textContent,path:path.getAttribute('data-relationship')});
    }
   }
   const fills=[...document.querySelectorAll('.garden-entry-open,.account-avatar')].filter(visible).map(e=>({name:text(e),background:getComputedStyle(e).backgroundColor,appearance:getComputedStyle(e).appearance}));
   const spacingIssues=[];
   const idAlignment=document.querySelector('.id-alignment-form');
   if(idAlignment&&visible(idAlignment)){
    const controls=idAlignment.querySelectorAll('input:not([type=checkbox]),select,button');
    if([...controls].some(control=>rr(control).h<44))spacingIssues.push('Entry ID controls need 44px targets');
    const row=idAlignment.querySelector('.check-row'),checkbox=rr(row.querySelector('input'));
    const labelText=document.createRange();
    labelText.selectNode(row.lastChild);
    const label=labelText.getBoundingClientRect(),gap=label.left-checkbox.right;
    if(rr(row).h<44||checkbox.w>24||checkbox.h>24||gap<7.5||gap>8.5)spacingIssues.push('The budget period needs a compact checkbox beside its label and a 44px row target');
   }
   const mobileNav=document.querySelector('.mobile-nav');
   if(mobileNav&&visible(mobileNav)){
    const nav=rr(mobileNav),tabs=[...mobileNav.querySelectorAll('button:not(.quick-add-launch)')].map(rr);
    const controls=[...mobileNav.querySelectorAll('button')].map(rr);
    if(tabs.length!==4||tabs.some(tab=>tab.w<43.5||tab.h<43.5||Math.abs(tab.w-tabs[0].w)>1||Math.abs(tab.y-tabs[0].y)>1||Math.abs(tab.bottom-tabs[0].bottom)>1))spacingIssues.push('Phone tabs need four aligned targets');
    if(controls.some((control,i)=>i>0&&control.x-controls[i-1].right<7.5))spacingIssues.push('Phone nav controls need 8px gaps');
    const addButton=mobileNav.querySelector('.quick-add-launch');
    if(addButton){
     const add=rr(addButton);
     if(add.w<43.5||add.h<43.5||add.y>=tabs[0]?.y||Math.abs(add.x+add.w/2-nav.x-nav.w/2)>1)spacingIssues.push('Phone Add needs a raised, centered target');
    }
    if(tabs.length&&(tabs[0].x-nav.x<15.5||nav.right-tabs.at(-1).right<15.5))spacingIssues.push('Phone tabs need 16px side insets');
   }
   const color=document.querySelector('.custom-color input'),resetColor=document.querySelector('.custom-color button');
   if(color&&resetColor&&visible(color)&&visible(resetColor)){
    const a=rr(color),b=rr(resetColor);
    if(Math.abs(a.y-b.y)>1||Math.abs(a.h-b.h)>1||b.x-a.right<7.5)spacingIssues.push('Card color field/action alignment');
   }
   const actionContentInsets=[];
   for(const button of document.querySelectorAll('.expense-row>.text-button')){
    if(!visible(button))continue;
    const b=rr(button),range=document.createRange(),walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
    const content=[];let node;
    while((node=walker.nextNode()))if(node.textContent.trim()){range.selectNodeContents(node);content.push(...range.getClientRects());}
    content.push(...[...button.querySelectorAll('svg')].map(e=>e.getBoundingClientRect()));
    if(!content.length)continue;
    const insets={name:text(button),left:Math.min(...content.map(r=>r.left))-b.x,right:b.right-Math.max(...content.map(r=>r.right))};
    actionContentInsets.push(insets);
    if(insets.left<15.5||insets.right<15.5)spacingIssues.push('Entry stage action needs 16px text/icon insets');
   }
   for(const card of document.querySelectorAll('.expense-row')){
    if(!visible(card))continue;
    const style=getComputedStyle(card);
    if(parseFloat(style.borderTopLeftRadius)<16||parseFloat(style.paddingLeft)<16||parseFloat(style.paddingRight)<16||parseFloat(style.borderTopWidth)<1)spacingIssues.push('Entry needs a rounded bordered card with 16px insets');
    const stage=card.querySelector('.garden-stage');
    if(!stage?.querySelector('svg'))spacingIssues.push('Entry stage needs its visible mark');
   }
   const addCategory=document.querySelector('.add-category');
   if(addCategory&&visible(addCategory)){
    const input=addCategory.querySelector('input'),button=addCategory.querySelector('button');
    const a=rr(input),b=rr(button),range=document.createRange();
    const content=[...button.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim()).map(n=>{range.selectNode(n);return range.getBoundingClientRect();});
    content.push(button.querySelector('svg').getBoundingClientRect());
    const insets={name:text(button),left:Math.min(...content.map(r=>r.left))-b.x,right:b.right-Math.max(...content.map(r=>r.right))};
    actionContentInsets.push(insets);
    if(insets.left<15.5||insets.right<15.5)spacingIssues.push('Category action needs 16px content insets');
    const shareRow=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1;
    const gap=shareRow?b.x-a.right:b.y-a.bottom;
    if(gap<7.5)spacingIssues.push('Category field/action need an 8px gap');
    if(Math.abs(a.h-b.h)>1||(shareRow&&Math.abs(a.bottom-b.bottom)>1))spacingIssues.push('Category field/action alignment');
    const style=getComputedStyle(input);
    if(Math.min(parseFloat(style.paddingLeft),parseFloat(style.paddingRight))<16)spacingIssues.push('Category input needs 16px text insets');
   }
   const listSpacing=[];
   for(const list of document.querySelectorAll('.ai-sheet ul')){
    if(!visible(list))continue;
    const context=document.createElement('canvas').getContext('2d');
    const items=[...list.children].map(li=>{
     const range=document.createRange();range.selectNodeContents(li);
     const style=getComputedStyle(li);context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
     return {name:text(li),rect:rr(li),textRight:range.getBoundingClientRect().right,markerAdvance:context.measureText('• ').width};
    });
    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
     const a=items[i],b=items[j];
     if(Math.min(a.rect.bottom,b.rect.bottom)>Math.max(a.rect.y,b.rect.y)+1&&a.rect.x<b.rect.x){
      const gap=b.rect.x-b.markerAdvance-a.textRight;
      listSpacing.push({from:a.name,to:b.name,axis:'horizontal',gap});
      if(gap<11.5)spacingIssues.push('AI list text needs 12px before the next marker');
     }else if(Math.abs(a.rect.x-b.rect.x)<1&&b.rect.y>=a.rect.bottom){
      const gap=b.rect.y-a.rect.bottom;
      listSpacing.push({from:a.name,to:b.name,axis:'vertical',gap});
      if(gap<7.5)spacingIssues.push('AI list rows need an 8px gap');
     }
    }
   }
   const context=document.createElement('canvas').getContext('2d');
   for(const input of document.querySelectorAll('.input-wrap input[type=number]')){
    if(!visible(input))continue;
    const style=getComputedStyle(input);
    context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const contentWidth=input.getBoundingClientRect().width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-parseFloat(style.borderLeftWidth)-parseFloat(style.borderRightWidth);
    if(contentWidth<context.measureText('0.00').width+16)spacingIssues.push('Currency input text clearance');
   }
   for(const select of document.querySelectorAll('select')){
    if(!visible(select))continue;
    const style=getComputedStyle(select),height=select.getBoundingClientRect().height;
    const contentHeight=height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-parseFloat(style.borderTopWidth)-parseFloat(style.borderBottomWidth);
    if(contentHeight<parseFloat(style.lineHeight)-1||style.appearance!=='none'||parseFloat(style.fontSize)<16)spacingIssues.push('Native select text clearance');
   }
   if(state==='entries-action-clearance'){
    const nav=document.querySelector('.mobile-nav'),remove=document.querySelector('.remove-entry');
    if(nav&&remove&&visible(nav)&&visible(remove)&&(rr(remove).bottom>rr(nav).y||rr(remove).y<0))spacingIssues.push('Remove action hidden by phone navigation');
   }
   for(const f of fills)if(f.appearance!=='none')spacingIssues.push('Native button appearance: '+f.name);
   for(const selector of ['.garden-detail-actions','.garden-dialog .garden-toolbar']){
    const group=document.querySelector(selector);if(!group||!visible(group))continue;
    const buttons=[...group.querySelectorAll('button')].map(rr);
    if(buttons.length===2){
     const [a,b]=buttons,overlapY=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);
     const gap=overlapY>1?Math.max(b.x-a.right,a.x-b.right):Math.max(b.y-a.bottom,a.y-b.bottom);
     if(gap<7.5)spacingIssues.push('Related actions need an 8px gap');
     if(Math.abs(a.h-b.h)>1)spacingIssues.push('Related action heights differ');
    }
   }
   const amount=document.querySelector('.spending-form .form-pair .input-wrap');
   const select=document.querySelector('.spending-form .form-pair select');
   if(amount&&select&&visible(amount)&&visible(select)){
    const a=rr(amount),b=rr(select);
    const shareRow=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1;
    if(Math.abs(a.h-b.h)>1||(shareRow&&Math.abs(a.bottom-b.bottom)>1))spacingIssues.push('Amount/category alignment');
   }
   for(const [first,last,gap] of [['.empty-library p','.empty-library button',24],['.profile-person .safe-note','.profile-person button',16]]){
    const a=document.querySelector(first),b=document.querySelector(last);
    if(a&&b&&visible(a)&&visible(b)&&rr(b).y-rr(a).bottom<gap-1)spacingIssues.push('Text/action spacing: '+first);
   }
   for(const field of fields.filter(f=>f.type==='date')){
    if(innerWidth<=640&&field.rect.w<220)spacingIssues.push('Date field needs full phone width');
   }
   const textInsets=[];
   for(const heading of document.querySelectorAll('.signal-card-heading')){
    if(!visible(heading))continue;
    const node=heading.closest('.folio-grid-node'),button=rr(heading),card=rr(heading.closest('.board-budget-income > .board-card-content')??node);
    const category=node.classList.contains('category-grid-node');
    const compact=category&&innerWidth<=640&&Number(node.dataset.folioColumns)<=2;
    const style=getComputedStyle(heading);
    const leftInset=parseFloat(style.paddingLeft),rightInset=parseFloat(style.paddingRight);
    for(const el of heading.querySelectorAll('h2>svg,h2>span,.signal-meta,.signal-display-name')){
     if(!visible(el))continue;
     const r=rr(el);
     if(r.x<button.x+leftInset-.5||r.right>button.right-rightInset+.5||r.x<card.x+15.5||r.right>card.right-15.5)textInsets.push('Board heading: '+text(heading));
    }
    if(category){
     const title=heading.querySelector('h2>span'),range=document.createRange();
     range.selectNodeContents(title);
     const box=rr(title),lines=[...range.getClientRects()].filter(r=>r.width>0);
     if(lines.some(r=>r.left<box.x-1||r.right>box.right+1||r.top<box.y-1||r.bottom>box.bottom+1))textInsets.push('Category title overflows: '+text(title));
     if(compact&&lines.length>1){
      const h2=title.parentElement,icon=h2.querySelector('svg'),probe=title.cloneNode(true);
      probe.style.cssText='position:fixed;visibility:hidden;width:max-content;white-space:nowrap;';
      h2.append(probe);
      const fits=rr(probe).w+rr(icon).w+parseFloat(getComputedStyle(h2).columnGap)<=rr(h2).w;
      probe.remove();
      if(fits)textInsets.push('Category title wrapped despite fitting: '+text(title));
     }
    }
   }
   const currencyIssues=[];
   for(const el of document.querySelectorAll('.folio-grid .money')){
    if(!visible(el)||!/[0-9]/.test(el.textContent))continue;
    const range=document.createRange();range.selectNodeContents(el);
    const boxes=[...range.getClientRects()].filter(r=>r.width>0),card=rr(el.closest('.folio-grid-node'));
    if(boxes.some(r=>Math.abs(r.top-boxes[0].top)>1)||boxes.some(r=>r.left<card.x+15||r.right>card.right-15))currencyIssues.push(text(el));
    if(el.matches('.board-budget-metrics dd')&&boxes.some(r=>r.right>rr(el).right+1))currencyIssues.push('Budget metric crosses its column: '+text(el));
   }
   for(const el of document.querySelectorAll('.garden-node h2,.garden-node h3,.garden-node .money')){
    if(!visible(el))continue;
    const node=rr(el.closest('.garden-node')),range=document.createRange();range.selectNodeContents(el);
    for(const r of range.getClientRects())if(r.width>0&&(r.left<node.x+15||r.right>node.right-15)){textInsets.push(text(el));break;}
   }
   return {spacingIssues,actionContentInsets,listSpacing,textInsets,currencyIssues,documentOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),fields,small,overlaps,dateOverlap,crossings,fills,headings:[...document.querySelectorAll('main h1,dialog h1,.ai-sheet h1')].filter(visible).map(e=>e.textContent)};
  },state);
  const failures=[];
  if(data.documentOverflow>1)failures.push('Document overflow');
  if(data.fields.some(f=>f.overflow>1))failures.push('Field escapes its label');
  for(const key of ['small','overlaps','dateOverlap','crossings','spacingIssues','textInsets','currencyIssues'])if(data[key].length)failures.push(key);
  if(runtimeErrors.length)failures.push(...runtimeErrors);
  let file=null;
  if(shot||failures.length){file=`${root}/${engine}-${md.replaceAll(' ','-')}-${w}-${state}.png`;await p.screenshot({path:file,fullPage:true});}
  const fin=baseline===null?null:finances(await getLibrary())===baseline;
  if(fin===false)throw new Error('View-only financial mutation at '+state);
  const row={engine,mode:md,width:w,state,screenshot:file,financialInvariant:fin,failures,...data};rows.push(row);
  await fs.writeFile(root+`/ledger-${engine}.json`,JSON.stringify(rows.filter(row=>row.engine===engine),null,2));
  console.log('AUDITED',engine,md,w,state,JSON.stringify({overflow:data.documentOverflow,fields:data.fields.filter(x=>x.overflow>1).map(x=>[x.name,x.overflow]),dateOverlap:data.dateOverlap,crossings:data.crossings,small:data.small.map(x=>x.name),overlaps:data.overlaps}));
 }
 // Exercise the production asset route, not only the Pages preview route.
 for(const name of ['pdf/pdf.worker.min.mjs','worker.min.js','tesseract-core-lstm.wasm','eng.traineddata']){
  const url=new URL('_next/static/statement-assets/'+name,base),response=await fetch(url,{method:'HEAD'});
  assert.equal(response.status,200,'Local extraction asset is unavailable: '+url);
 }
 await p.goto(base);
 await nav('Books');await p.getByRole('heading',{name:'A place for your next chapter.',exact:true}).waitFor();
 for(const md of selectedModes){
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w===320?700:w===390?844:w===430?932:w===768?1024:900});
   await nav('Books');await snap('empty-books',md,w,{shot:w===390});
   await nav('Activity');await snap('empty-activity',md,w,{shot:w===390});
  }
 }
 await nav('Books');
 await p.getByLabel('Restore / add books',{exact:true}).setInputFiles(root+'/fixtures.fennuma');
 await p.getByText('Backup added as new books. Your other projects are unchanged.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Select book: Long currency Household book (restored)',exact:true})
  .getByText('1 member · 1 project',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Select book: Household book (restored)',exact:true})
  .getByText('2 members · 4 projects',{exact:true}).waitFor();
 await openProject(selectedModes[0]+' November project');
 await dismissToast();
 baseline=finances(await getLibrary());
 for(const md of selectedModes){
  await openProject(md+' November project');
  assert.equal(lm.activeBudget(await getLibrary()).profile,md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w===320?700:w===390?844:w===430?932:w===768?1024:900});
   const shots=w===390||w===1440;
   await nav('Board');
   if(await p.getByRole('button',{name:'Back to project',exact:true}).count())await click('Back to project');
   await p.evaluate(()=>scrollTo(0,0));
   await snap('board',md,w,{shot:shots});
   assert.ok(await p.locator('.product-topbar .nav-item, .product-topbar .brand, .mobile-nav button:not(.quick-add-launch)').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).every(el=>{
    const s=getComputedStyle(el);return s.borderTopColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none';
   })),'Workspace navigation is flat before hover or focus');
   if(w===768){
    const previous=lm.activeBudget(await getLibrary()).board?.folio?.layouts?.['web:tablet'];
    await click('Edit layout');
    const budgetCard=p.locator('.budget-grid-node');
    await budgetCard.focus();await budgetCard.press('ArrowDown');
    await click('Undo layout');
    assert.deepEqual(lm.activeBudget(await getLibrary()).board?.folio?.layouts?.['web:tablet'],previous,'Undo restores the authored tablet key, not its inherited desktop fallback');
    await click('Finish editing layout');
   }
   const plannedSource=p.locator('.signal-planned-node');
   const plannedTotal=await plannedSource.locator('.signal-planned-value>.money').innerText();
   await plannedSource.locator('.signal-card-heading').click();
   const plannedBreakdown=p.getByRole('region',{name:'Planned breakdown',exact:true});
   await plannedBreakdown.waitFor();
   await p.waitForFunction(()=>document.activeElement?.matches('.folio-selected'));
   assert.equal(await p.locator('.folio-tile[data-section="planned"] strong').innerText(),plannedTotal,'The source summary opens the same Planned total');
   await snap('planned-source',md,w,{shot:shots});
   if(w===390){
    await click('Pull out Planned from Budget');await click('Back to project');
    await plannedSource.locator('.signal-card-heading').click();
    assert.equal(await p.locator('.folio-window').count(),1,'A lifted source is reused, not duplicated');
    assert.equal(await p.getByRole('region',{name:'Planned breakdown',exact:true}).count(),0,'The original section is not rendered twice');
    await snap('planned-source-lifted',md,w,{shot:shots});
    await click('Return Planned to Budget');
   }
   await click('Back to project');
   await p.waitForFunction(()=>document.activeElement?.matches('.signal-planned-node .signal-card-heading'));
   await click('Edit layout');await snap('arrange',md,w,{shot:shots});
   const display=p.getByRole('combobox',{name:'Display for Budget',exact:true});
   await display.selectOption('values');await snap('board-display-values',md,w,{shot:shots});
   await display.selectOption('allocation');await click('Finish editing layout');
   await click('Open budget details');await snap('budget-detail',md,w,{shot:shots});
   await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();await click('Back to project');
   if(md==='Household'&&w===390){
    const project=lm.activeBudget(await getLibrary());
    const category=project.categories.find(c=>!project.expenses.some(e=>e.categoryId===c.id));
    await p.locator(`[data-folio-content="${category.id}"] .folio-grid-open`).click();
    const entries=p.locator('.folio-grid-node').filter({has:p.locator('.folio-tile[data-section="entries"]')});
    assert.equal(await entries.locator('.money').count(),0);
    await click(`Arrange ${category.name} sections`);
    await entries.press('Shift+ArrowLeft');
    await entries.press('Shift+ArrowLeft');
    assert.equal(await entries.getAttribute('data-folio-columns'),'2','An empty Entries tile can shrink to half width despite spending in another category');
    await click('Undo layout');await click('Undo layout');await click('Finish editing sections');
    await click('Back to project');
   }
   await p.locator('[data-folio-content="budget"] .folio-grid-open').click();await snap('budget-stack',md,w,{shot:shots});
   await click('Pull out Planned from Budget');await snap('budget-pulled-out',md,w,{shot:shots});
   await click('Return Planned to Budget');await click('Back to project');
   // The returning canvas measures and animates its cards after mounting.
   // Wait before aiming a pointer at a heading, not only before measuring it.
   await settle();
   await p.locator('.folio-grid-node.category-grid-node .folio-grid-open').first().click();
   await p.locator('.folio-parent.category-parent').waitFor();
   await snap('category-stack',md,w,{shot:shots});
   await click('Category details');await snap('category-detail',md,w,{shot:shots});await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
   const entriesTile=p.locator('.folio-tile[data-section="entries"] .folio-tile-read');
   if(await entriesTile.getAttribute('aria-expanded')!=='true')await entriesTile.click();
   const previousPage=p.getByRole('button',{name:'Previous 4',exact:true});
   if(await previousPage.isEnabled())await previousPage.click();
   await p.locator('.folio-record').first().click();await snap('entry-detail',md,w,{shot:shots});await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
   await click('Next 4');await snap('trail-last-page',md,w,{shot:shots});await click('Back to project');
   await nav('Entries');await p.locator('.entry-filters').getByRole('button',{name:'All',exact:true}).click();await click('Add entry');await snap('entries-add',md,w,{shot:shots});
   if(w<=640){await click('Add photo');await snap('receipt-source-choice',md,w,{shot:shots});await p.locator('.receipt-dialog').getByRole('button',{name:'Back',exact:true}).click();}
   await p.getByLabel('Choose receipt photo',{exact:true}).setInputFiles('tests/fixtures/receipt-local.jpg');
   await p.getByRole('heading',{name:'Check your photo',exact:true}).waitFor();await snap('receipt-preview',md,w,{shot:shots});
   await p.locator('.receipt-dialog').getByRole('button',{name:'Zoom',exact:true}).click();await snap('receipt-preview-zoom',md,w,{shot:shots});
   await p.locator('.receipt-dialog').getByRole('button',{name:'Use photo',exact:true}).click();await snap('receipt-unsaved',md,w,{shot:shots});
   await p.locator('.spending-form .receipt-card').getByRole('button',{name:'Remove from entry',exact:true}).click();await snap('receipt-remove-unsaved',md,w,{shot:shots});await click('Yes, remove photo');
   await p.getByLabel('Choose receipt photo',{exact:true}).setInputFiles({name:'not-a-photo.txt',mimeType:'text/plain',buffer:Buffer.from('Not a photo')});
   await p.getByText('Choose a JPEG, PNG or WebP photo. HEIC works only if this device can open it.',{exact:true}).waitFor();await snap('receipt-invalid-file',md,w,{shot:shots});
   // Saving and dismissing are stateful interactions, not view-only probes.
   // Give each offer its own browser context so preferences, drafts and timed
   // notices cannot leak between cases or alter the main financial fixture.
   const mainPage=p,savedFixture=await p.evaluate(()=>localStorage.getItem('ellies-book:library:v1.md')),savedBaseline=baseline;
   for(const [payee,state] of [['A long new merchant payee with receipt references and project details','auto-sort-remember'],['Netflix','auto-sort-update']]){
    const offerContext=await browser.newContext({viewport:mainPage.viewportSize(),hasTouch:true,deviceScaleFactor:1,...(engine==='webkit'?{isMobile:true}:{})});
    await offerContext.addInitScript(value=>localStorage.setItem('ellies-book:library:v1.md',value),savedFixture);
    p=await offerContext.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>runtimeErrors.push(String(e)));baseline=null;
    try{
     await p.goto(base);await nav('Entries');await click('Add entry');
     const before=lm.activeBudget(await getLibrary());assert.equal(before.profile,md);
     await p.getByLabel('Payee (optional)',{exact:true}).fill(payee);await p.getByLabel('What’s it for?',{exact:true}).fill('Spacing learning offer');
     await p.getByLabel('Spending amount',{exact:true}).fill('15.49');await p.locator('.spending-form select').first().selectOption(template.categories[1].id);await p.locator('.spending-form select').first().selectOption(template.categories[0].id);
     await p.locator('.spending-form').getByLabel('Date',{exact:true}).fill('2026-11-20');await click('Save entry');
     await p.locator('.auto-sort-offer').waitFor({state:'visible'});
     assert.equal(lm.activeBudget(await getLibrary()).expenses.length,before.expenses.length+1,'Learning starts only after one saved entry');
     await snap(state,md,w,{shot:shots});await click('Not now');
    }catch(error){await p.screenshot({path:`${root}/${engine}-${md.replaceAll(' ','-')}-${w}-learning-failure.png`,fullPage:true});console.error('Learning scenario failed',JSON.stringify({engine,mode:md,width:w,state,modals:await p.locator('dialog[open]').allTextContents(),fields:await p.locator('.spending-form input,.spending-form select').evaluateAll(fields=>fields.map(e=>({type:e.type,value:e.value,valid:e.validity.valid}))),notice:await p.locator('.entries-notice').textContent().catch(()=>null)}));throw error;}
    finally{await offerContext.close();p=mainPage;baseline=savedBaseline;}
   }
   await p.locator('.auto-sort-toggle').click();await snap('auto-sort-rules',md,w,{shot:shots});
   await p.locator('.auto-sort-toggle').click();
   await p.getByLabel('Payee (optional)',{exact:true}).fill('Netflix');await snap('auto-sort-suggested',md,w,{shot:shots});
   await p.getByLabel('Payee (optional)',{exact:true}).fill('');
   await click('Import statement');await p.getByLabel('Account label',{exact:true}).fill('Statement spacing account');await snap('statement-source-choice',md,w,{shot:shots});
   const csvColumns=p.getByRole('heading',{name:'Check your columns',exact:true});
   const csvError=p.locator('.statement-flow .statement-error');
   await p.getByLabel('Choose CSV file',{exact:true}).setInputFiles({
    name:'statement.csv',mimeType:'text/csv',buffer:await fs.readFile('tests/fixtures/statement-import/statement.csv'),
   });
   try{
    await csvColumns.or(csvError).waitFor();
   }catch(cause){
    const state=await p.locator('.statement-flow h1,.statement-flow h2,.statement-progress p').allTextContents();
    throw new Error(`CSV did not reach column review (${engine} ${md} ${w}px): ${state.join(' | ')||'import not visible'}`,{cause});
   }
   assert.equal(await csvError.count(),0,'CSV rejected: '+(await csvError.allTextContents()).join(' '));
   await snap('statement-csv-columns',md,w,{shot:shots});
   await click('Check extracted rows');await snap('statement-reading',md,w,{shot:shots});
   await p.getByLabel('Payee (optional)',{exact:true}).fill('Netflix');await snap('auto-sort-import-suggested',md,w,{shot:shots});
   await p.getByLabel('Payee (optional)',{exact:true}).fill('NETFL1X');await snap('auto-sort-import-uncertain',md,w,{shot:shots});
   await p.getByLabel('Bank wording',{exact:true}).fill('A long bank merchant name that still needs to stay inside the row correction field');
   await p.getByLabel('Payment amount (USD)',{exact:true}).fill('999999999.99');await p.getByLabel('This is a separate transaction, even if another looks the same.',{exact:true}).check();await snap('statement-large-reading',md,w,{shot:shots});
   await click('Checked, next row');await click('Leave row out');await click('Leave row out');await snap('statement-review-needs',md,w,{shot:shots});
   await p.getByRole('group',{name:'Payment review groups'}).getByRole('button',{name:/^Ready/}).click();await snap('statement-review-ready',md,w,{shot:shots});
   await p.getByRole('group',{name:'Payment review groups'}).getByRole('button',{name:/^Left out/}).click();await snap('statement-review-left-out',md,w,{shot:shots});await click('Cancel import');
   await click('Import statement');await p.getByLabel('Account label',{exact:true}).fill('Statement spacing account');await p.getByLabel('Choose PDF statement',{exact:true}).setInputFiles('tests/fixtures/statement-import/protected.pdf');
   await p.getByRole('heading',{name:'This PDF has a password',exact:true}).waitFor();await snap('statement-password',md,w,{shot:shots});
   await p.getByLabel('PDF password',{exact:true}).fill('wrong');await click('Open PDF');await p.getByText('That password did not open the PDF. Try again, or cancel and use screenshots.',{exact:true}).waitFor();await snap('statement-wrong-password',md,w,{shot:shots});
   await p.getByLabel('PDF password',{exact:true}).fill('fixture-only');await click('Open PDF');await p.getByRole('heading',{name:'How does your bank write payments?',exact:true}).waitFor();await snap('statement-pdf-column',md,w,{shot:shots});await click('Check extracted rows');await snap('statement-pdf-reading',md,w,{shot:shots});await click('Cancel import');
   await click('Import statement');await p.getByLabel('Account label',{exact:true}).fill('Statement spacing account');await p.getByLabel('Choose Screenshots',{exact:true}).setInputFiles('tests/fixtures/statement-import/screenshot.png');await snap('statement-image-order',md,w,{shot:shots});
   await p.getByText('Crop edges',{exact:true}).click();await snap('statement-image-crop',md,w,{shot:shots});await click('Read these images');await p.getByRole('heading',{name:'How does your bank write payments?',exact:true}).waitFor({timeout:45000});await click('Check extracted rows');await snap('statement-ocr-reading',md,w,{shot:shots});await click('Cancel import');
   await p.getByRole('dialog',{name:'Capture',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
   await nav('Entries');await click('Add entry');
   await p.getByLabel('Repeat',{exact:true}).selectOption('monthly');await snap('repeat-monthly-preview',md,w,{shot:shots});
   await p.getByLabel('End repeat',{exact:true}).selectOption('date');await p.getByLabel('Last bill date',{exact:true}).fill('2027-03-01');await snap('repeat-end-date',md,w,{shot:shots});
   await p.getByLabel('Repeat',{exact:true}).selectOption('none');
   await p.locator('.expense-edit').first().click();await snap('entries-edit',md,w,{shot:shots});
   await p.waitForFunction(()=>document.activeElement===document.querySelector('.spending-form input'));
   await p.locator('.spending-form .receipt-history > summary').click();await snap('receipt-history',md,w,{shot:shots});
   await p.locator('.spending-form .receipt-history .receipt-card').getByRole('button',{name:'Open photo',exact:true}).click();await snap('receipt-historical-viewer',md,w,{shot:shots});
   await p.locator('.receipt-dialog').getByRole('button',{name:'Back',exact:true}).click();
   await p.locator('.spending-form .receipt-section > .receipt-card').getByRole('button',{name:'Remove from entry',exact:true}).click();await snap('receipt-remove-saved',md,w,{shot:shots});await click('Keep photo');
   await p.locator('.spending-form .receipt-history > summary').click();
   await p.getByLabel('Apply changes to',{exact:true}).selectOption('future');await snap('repeat-edit-future',md,w,{shot:shots});
   await click('Stop repeating');await snap('repeat-stop-confirm',md,w,{shot:shots});await click('Keep repeating');
   await p.getByLabel('Apply changes to',{exact:true}).selectOption('this');
   await p.locator('.remove-entry').evaluate(el=>el.scrollIntoView({block:'center'}));await snap('entries-action-clearance',md,w,{shot:shots});
   await click('Remove entry');await snap('entries-remove-confirm',md,w,{shot:shots});await click('Keep entry');
   await click('Cancel');
   await nav('Board');
   assert.equal(await p.getByLabel('Viewing period',{exact:true}).count(),0);
   await nav('Plan');
   const periodPicker=p.locator('.page-heading').getByLabel('Viewing period',{exact:true});
   const nextPeriod=periodPicker.getByRole('option',{name:/^Next period · December 2026/});
   await periodPicker.selectOption(await nextPeriod.getAttribute('value'));
   await snap('period-date-confirm',md,w,{shot:shots});await p.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
   await nav('Entries');
   await p.locator('.entry-filters').getByRole('button',{name:'Committed',exact:true}).click();await snap('entries-filter',md,w,{shot:shots});
   await nav('Books');await snap('books',md,w,{shot:shots});
   await p.locator('.library-book').getByRole('button',{name:'+ New project',exact:true}).click();await snap('new-project',md,w,{shot:shots});
   assert.equal(await p.getByRole('group',{name:'Starter categories',exact:true}).count(),0);
   await click('Cancel');
   if(w===390||w===1440){
    await nav('Profile');await click('Save profile');
    await p.getByText('Local profile saved.',{exact:true}).waitFor();
   }
   await nav('Books');await click('+ New book');
   await p.getByRole('textbox',{name:'Book name',exact:true}).fill('Spacing review book');
   const starterPick=p.getByRole('group',{name:'Starter categories',exact:true});
   assert.equal(await starterPick.getByRole('button',{pressed:true}).textContent(),'Household');
   await starterPick.getByRole('button',{name:md,exact:true}).click();
   assert.equal(await starterPick.getByRole('button',{pressed:true}).textContent(),md);
   if(w===390||w===1440)await p.locator('.setup-toast').getByText('Local profile saved.',{exact:true}).waitFor();
   await snap('setup-book',md,w,{shot:shots});
   const nextSetup=p.getByRole('button',{name:/^Continue/});
   if(w===390)await nextSetup.tap();
   else await nextSetup.click();
   await snap('setup-project',md,w,{shot:shots});
   await dismissToast();
   await p.getByRole('textbox',{name:'Project name',exact:true}).fill('Spacing review project');await p.getByRole('spinbutton',{name:'Project budget ($)',exact:true}).fill('1200');
   await p.getByRole('button',{name:/^Continue/}).click();await snap('setup-categories',md,w,{shot:shots});
   const categoryNames=p.getByRole('textbox',{name:/^Category \d+$/});
   assert.deepEqual(await categoryNames.evaluateAll(inputs=>inputs.map(input=>input.value)),m.profiles[md]);
   await click('Back');await click('Back');await click('Cancel');
   await nav('Activity');await snap('activity',md,w,{shot:shots});
   const activityScope=p.getByLabel('Activity book and project');
   const actor=md==='Just me'?'You':'Local owner';
   const reviewer=md==='Just me'?'You':'Avery Reynolds';
   const general1=p.getByText(`${actor} recorded: General project 1 activity`,{exact:true});
   const general2=p.getByText(`${actor} recorded: General project 2 activity`,{exact:true});
   const activityLibrary=await getLibrary();
   const activityBook=activityLibrary.books.find(b=>b.projects.some(project=>project.id===activityLibrary.activeProjectId));
   await general1.waitFor();await general2.waitFor();
   await activityScope.selectOption({label:activityBook.name+' · '+md+' November project'});
   assert.equal(await general1.count()+await general2.count(),0);
   await activityScope.selectOption({label:activityBook.name+' · General (1)'});
   await general1.waitFor();assert.equal(await general2.count(),0);
   await activityScope.selectOption({label:activityBook.name+' · General (2)'});
   await general2.waitFor();assert.equal(await general1.count(),0);
   assert.equal(await p.getByText(`${actor} added: Avery Reynolds`,{exact:true}).count(),0);
   await activityScope.selectOption({label:activityBook.name+' · All projects'});
   await activityScope.selectOption({label:activityBook.name+' · Audit example'});
   await p.getByText(`${reviewer} created: Audit example`,{exact:true}).waitFor();
   const plumber=p.locator('.activity-timeline li').filter({hasText:'Plumber booking'});
   assert.equal(await plumber.count(),1);
   await plumber.getByText(/Corrected Plumber booking/).waitFor();
   await snap('activity-single-edit',md,w,{shot:shots});
   await activityScope.selectOption({label:activityBook.name+' · All projects'});
   const categoryLabel=lm.activeBudget(activityLibrary).categories[0].name;
   const activityCategory=p.getByLabel('Activity category');
   assert.equal(await p.getByLabel('Activity actor').locator('option').filter({hasText:/^Unknown$/}).count(),0);
   await activityCategory.selectOption(categoryLabel);
   await p.getByText(`${actor} set: ${categoryLabel} code and color`,{exact:true}).waitFor();
   await p.locator('.activity-delta').getByText('No custom code · Default color',{exact:true}).waitFor();
   const selectedCategory=activityCategory.locator('..').locator(':scope > span');
   assert.equal(await selectedCategory.innerText(),categoryLabel);
   await snap('activity-customization',md,w,{shot:shots});
   await activityCategory.selectOption(longCategory);
   assert.equal(await selectedCategory.innerText(),longCategory);
   assert.ok(await labelFitsSelect(selectedCategory),'Activity category label fits its select');
   await plumber.waitFor();
   await snap('activity-long-category',md,w,{shot:shots});
   await activityCategory.selectOption('');
   await p.getByLabel('Activity actor').selectOption(reviewer);await snap('activity-filter',md,w,{shot:shots});
   await nav('Profile');await snap('profile-free',md,w,{shot:shots});
   await click('Pro');await snap('profile-pro',md,w,{shot:shots});
   await dismissToast();
   await click('Customize codes & colors');await snap('profile-pro-customization',md,w,{shot:shots});
   const picker=p.locator('.customization-panel > label select');
   await picker.selectOption({label:`${activityBook.name} · Audit example`});
   await p.locator('.customization-form .wrapping-select select').selectOption({label:longCategory});
   const selectedTarget=p.locator('.customization-form .wrapping-select > span');
   assert.equal(await selectedTarget.innerText(),longCategory);
   assert.ok(await labelFitsSelect(selectedTarget),'Profile category label fits its select');
   await snap('profile-long-category',md,w,{shot:shots});
   if(w===390){
    await p.getByLabel('Card color',{exact:true}).fill('#f47932');
    await click('Save codes & colors');
    const alert=p.locator('.customization-form').getByRole('alert');
    await alert.getByText(/Orange, red and green are reserved/).waitFor();
    assert.equal(await alert.locator('svg[aria-hidden="true"]').count(),1,'The reserved-color alert includes the error glyph');
    await snap('profile-reserved-color-error',md,w,{shot:true});
   }
   for(const n of [1,2]){
    await picker.selectOption({label:`${activityBook.name} · General (${n})`});
    assert.equal(await picker.inputValue(),activityBook.projects.filter(project=>project.name==='General')[n-1].id);
   }
   if(w===1440){
    await p.evaluate(()=>scrollTo(0,0));
    const members=await p.locator('.profile-members .member-rows').boundingBox(),custom=await p.locator('.customization-panel').boundingBox();
    assert.ok(members.x+members.width<=custom.x);
    assert.ok(members.y+members.height<=p.viewportSize().height);
   }
   await snap('profile-project-labels',md,w,{shot:shots});
   await click('Free');
   await nav('Board');await click('Open budget details');await click('Budget settings');
   await p.getByRole('heading',{name:'Budget settings',exact:true}).waitFor();await snap('budget-settings',md,w,{shot:shots});
   await p.getByLabel('Start date',{exact:true}).scrollIntoViewIfNeeded();await p.evaluate(()=>scrollBy(0,-200));
   if(w<=430)await p.screenshot({path:root+`/${engine}-${md.replaceAll(' ','-')}-${w}-dates-viewport.png`});
   await click('Edit category allocations');await snap('allocations',md,w,{shot:shots});
   await p.locator('.advanced>summary').first().click();await snap('allocations-advanced',md,w,{shot:shots});
   await p.getByRole('dialog',{name:'Category allocations'}).getByRole('button',{name:'Close',exact:true}).click();
   if(w===390){await nav('Entries');await click('Income');await snap('income',md,w,{shot:shots});await click('All');}
   await openReport();await snap('report',md,w,{shot:shots});
   const incomeTable=p.getByRole('table',{name:'Income and balance',exact:true});
   if(w===390){
    await checkBottomTabClearance('report',32);
    const addSpend=p.getByRole('button',{name:'Add a spend',exact:true});
    assert.ok(await addSpend.evaluate(button=>{
     const nav=button.closest('.mobile-nav')?.getBoundingClientRect();
     const add=button.getBoundingClientRect();
     return nav&&add.top<nav.top+12&&add.bottom<=nav.bottom&&Math.abs(add.left+add.width/2-nav.left-nav.width/2)<2;
    }), 'Add a spend must be centered in the bottom nav, outside the report');
    const lastAmount=p.locator('.report-income .money').last();
    await lastAmount.evaluate(amount=>amount.scrollIntoView({block:'center'}));
    const [amount,header,nav]=await Promise.all([lastAmount.boundingBox(),p.locator('.product-topbar').boundingBox(),p.locator('.mobile-nav').boundingBox()]);
    assert.ok(amount.y>=header.y+header.height&&amount.y+amount.height<=nav.y, 'The final income amount must scroll clear of the navigation');
   }
   assert.equal(await incomeTable.getByRole('rowheader').count(),4);
   assert.ok(await incomeTable.evaluate(table=>{
    const bounds=table.getBoundingClientRect();
    const roundingTolerance=0.5;
    return table.scrollWidth<=table.clientWidth&&bounds.right<=document.documentElement.clientWidth+roundingTolerance&&
     [...table.tBodies[0].rows].every(row=>{
      const [label,amount,meaning]=[...row.cells].map(cell=>cell.getBoundingClientRect());
      return [label,amount,meaning].every(cell=>cell.width>0&&cell.left>=bounds.left-roundingTolerance&&cell.right<=bounds.right+roundingTolerance)&&
       (matchMedia('(max-width: 760px)').matches ? meaning.top>=amount.bottom : Math.abs(meaning.top-amount.top)<=roundingTolerance);
     });
   }), 'Income figures and explanations must fit together in their report rows');
   assert.doesNotMatch(await p.locator('.report-period').innerText(),/Household|Just me|Team/);
   assert.equal(await p.getByRole('heading',{name:'Custom IDs and colors'}).count(),0);
   if(w===390||w===1440){
    await nav('Profile');await click('Pro');await openReport();
    await dismissToast();
    await p.getByText(`${categoryLabel}: Custom ID: HOME · Color: #112233`,{exact:true}).waitFor();
    await snap('report-pro-customization',md,w,{shot:shots});
    for(const [name,extension,pattern] of [['Download report','.md',/Custom ID: HOME · Color: #112233/],['Export for finance','.csv',/"HOME","#112233"/]]){
     const [download]=await Promise.all([p.waitForEvent('download'),click(name)]);
     assert.ok(download.suggestedFilename().endsWith(extension));
     assert.match(await fs.readFile(await download.path(),'utf8'),pattern);
    }
    await nav('Profile');await click('Free');await openReport();
   }
   await click('Connect');await snap('connect',md,w,{shot:shots});
   await p.getByText('Share a read-only copy manually',{exact:true}).click();
   await p.getByText('See exactly what’s shared',{exact:true}).click();await snap('connect-copy-expanded',md,w,{shot:shots});
   await click('Back to Board');
  }
  await openProject('Future '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Plan');await snap('future-budget-unset',md,w,{shot:w===390});
   await click('Start from November');await snap('carryover-ahead-large',md,w,{shot:w===390||w===1440});await click('Cancel');
   await nav('Board');
   await p.locator('.folio-grid-node.category-grid-node .folio-grid-open').first().click();await snap('future-repeat-card',md,w,{shot:w===390});
   await click('Back to project');
   await nav('Entries');await snap('future-planned-entries',md,w,{shot:w===390});
   await p.locator('.expense-edit').first().click();await snap('future-repeat-edit',md,w,{shot:w===390});await click('Cancel');
   await openReport();await snap('future-report',md,w,{shot:w===390});
  }
  await openProject('Carryover unset '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Plan');await click('Start from October');await snap('carryover-review',md,w,{shot:w===390||w===1440});
   assert.equal(await p.locator('.carryover-toggle[aria-pressed=true]').count(),0);
   await p.locator('.carryover-toggle').nth(0).click();await p.locator('.carryover-toggle').nth(1).click();
   await snap('carryover-selected',md,w,{shot:w===390||w===1440});
   await p.getByRole('spinbutton',{name:/^New base for /}).nth(2).fill('10');
   await p.getByRole('button',{name:/^(Set|Approve) November budget/}).click();
   await p.getByRole('alert').filter({hasText:'negative'}).waitFor();await snap('carryover-negative-error',md,w,{shot:w===390});await click('Cancel');
  }
  await openProject('Carryover adjusted '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Board');await snap('carryover-source-changed',md,w,{shot:w===390});
   await click('Open budget details');await p.getByRole('dialog').getByRole('button',{name:'Review carryover',exact:true}).click();
   await snap('carryover-adjustment',md,w,{shot:w===390||w===1440});await click('Cancel');
   await click('Open budget details');await p.getByRole('dialog').getByText('Budget approval history',{exact:true}).click();await snap('carryover-history',md,w,{shot:w===390});await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  }
  await openProject('Carryover empty '+md);
  for(const w of selectedWidths){await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Plan');await click('Start from October');await snap('carryover-empty',md,w,{shot:w===390});await click('Cancel');}
  await openProject('Long currency '+md);
  for(const w of selectedWidths){await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Board');await snap('negative-long-currency',md,w,{shot:w===430});}
  const overage=m.money(-m.totals(lm.activeBudget(await getLibrary())).left);
  await p.locator('[data-folio-content="budget"] .folio-grid-open').click();
  const leftTile=p.locator('.folio-tile[data-section="left"]');
  assert.equal(await leftTile.locator('.folio-tile-label').innerText(),'Over by');
  assert.equal(await leftTile.locator('.folio-tile-read>strong').innerText(),overage);
  await click('Pull out Room left from Budget');
  const leftWindow=p.locator('.folio-window');
  assert.equal(await leftWindow.getByRole('heading',{name:'Over by',exact:true}).count(),1);
  assert.equal(await leftWindow.locator('.folio-window-total').innerText(),overage);
  await click('Return Room left to Budget');
  await openProject('Clear Signal QA '+md);
  for(const w of selectedWidths.filter(w=>w<=430)){
   await p.setViewportSize({width:w,height:w===320?700:w===390?844:932});await nav('Board');
   await snap('qa-phone-board',md,w);
   if(md==='Household'&&w===390){
    const title=p.getByRole('heading',{name:'Home & bills',exact:true}).locator('span');
    assert.equal(await title.evaluate(el=>{
     const range=document.createRange();range.selectNodeContents(el);
     return range.getClientRects().length;
    }),1,'Home & bills fits on one line on a half-width 390px card');
   }
  }
  if(md==='Household'){
   for(const w of selectedWidths.filter(w=>[390,768,1440].includes(w))){
    await p.setViewportSize({width:w,height:w===390?844:900});await nav('Board');
    await p.locator('.budget-grid-node .folio-grid-open').click();
    const stack=p.getByRole('region',{name:'Budget smart stack'});
    assert.ok(await stack.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement.clientWidth)<2),'Budget fills the workspace with no pulled-out cards');
    if(w===1440){
     assert.ok(await stack.locator('.folio-stack-summary').evaluate(el=>Math.abs(el.clientWidth+32-el.parentElement.clientWidth)<2),'Budget summary fills the card when no breakdown is open');
     await snap('qa-budget-closed',md,w);
    }
    const paid=stack.locator('.folio-tile[data-section="paid"] .folio-tile-read');
    await paid.click();
    const breakdown=stack.getByRole('region',{name:'Paid breakdown',exact:true});
    assert.equal(await breakdown.locator('.folio-record').count(),3);
    const summaryBox=await stack.locator('.folio-stack-summary').boundingBox(),detailBox=await breakdown.boundingBox();
    assert.ok(summaryBox&&detailBox);
    if(w===1440){
     assert.ok(detailBox.x>=summaryBox.x+summaryBox.width && Math.abs(detailBox.y-summaryBox.y)<2,'Desktop breakdown sits beside the Budget summary');
    }else{
     assert.ok(Math.abs(detailBox.x-summaryBox.x)<2 && detailBox.y>=summaryBox.y+summaryBox.height,'Phone and tablet breakdowns stack below the Budget summary');
    }
    await p.evaluate(()=>scrollTo(0,0));
    await snap('qa-budget-paid-breakdown',md,w);
    await paid.click();await click('Back to project');
   }
   if(selectedWidths.includes(320)){
    await p.setViewportSize({width:320,height:700});await nav('Board');
    const heading=p.getByRole('heading',{name:'Food & groceries',exact:true});
    assert.ok(await heading.evaluate(el=>{
     const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
     let node;
     while((node=walker.nextNode())){
      const index=node.data.indexOf('groceries');
      if(index===-1)continue;
      const range=document.createRange();
      range.setStart(node,index);range.setEnd(node,index+'groceries'.length);
      const rects=[...range.getClientRects()],box=el.getBoundingClientRect();
      return rects.length===1&&rects[0].left>=box.left-1&&rects[0].right<=box.right+1;
     }
     return false;
    }),'The whole word groceries fits on one line');
    const card=heading.locator('xpath=ancestor::*[@data-folio-columns][1]');
    for(const [name,control] of [['Quick Add',card.getByRole('button',{name:/Log a spend/})],['Open category',card.getByRole('button',{name:'Open Food & groceries',exact:true})]]){
     const box=await control.boundingBox(),bounds=await card.boundingBox();
     assert.ok(box&&bounds&&box.width>=44&&box.height>=44&&box.x>=bounds.x&&box.x+box.width<=bounds.x+bounds.width,`${name} fits in the compact card with a 44px target`);
     await control.click({trial:true});
    }
    await snap('qa-categories',md,320);
   }
   for(const w of selectedWidths.filter(w=>w===390||w===1440)){
    await p.setViewportSize({width:w,height:w===390?844:900});await nav('Board');
    const budget=p.locator('.budget-grid-node');
    assert.match((await budget.locator('.signal-headline').innerText()).trim(),/^Over by\s+\$250\.00$/);
    assert.doesNotMatch(await budget.locator('.signal-allocation-key').innerText(),/Left/);
    assert.match(await budget.locator('.signal-allocation-limit').innerText(),/\$4,800\.00 approved limit[\s\S]+\$5,050\.00 total paid plus open commitments/);
    const editBorder=await budget.evaluate(el=>{
     const probe=document.createElement('span');
     probe.style.color='var(--accent)';
     el.append(probe);
     const color=getComputedStyle(probe).color;
     probe.remove();
     return color;
    });
    const routineControls=p.locator('.signal-card-heading,.folio-preview,.folio-grid-open-tail');
    assert.ok(await routineControls.evaluateAll((nodes,accent)=>nodes.every(el=>getComputedStyle(el).borderTopColor!==accent),editBorder),'Routine Board controls do not share the primary action outline');
    await snap('qa-over-budget',md,w);
    const history=p.locator('.category-grid-node .signal-history');
    if(w===390)assert.equal(await history.locator('xpath=ancestor::*[@data-folio-columns][1]').getAttribute('data-folio-columns'),'2');
    const chartWidth=await history.evaluate(el=>el.getBoundingClientRect().width);
    for(const [iso,short,medium,full] of [['2026-11-01','Nov ’26','Nov 1 ’26','Nov 1, 2026'],['2027-01-31','Jan ’27','Jan 31 ’27','Jan 31, 2027']]){
     const time=history.locator(`time[datetime="${iso}"]`),label=time.locator('span[aria-hidden="true"]:visible');
     assert.equal(await label.innerText(),chartWidth>=230?full:chartWidth>=175?medium:short);
     assert.equal(await time.getAttribute('title'),full);
     assert.equal(await label.evaluate(el=>el.getClientRects().length),1,'Each date fits on one line');
     assert.equal(await time.locator('.signal-history-medium').textContent(),medium);
    }
    const captions=history.locator('.signal-history-dates');
    assert.match(await history.getAttribute('aria-label'),/Nov 1, 2026 – Jan 31, 2027/);
    assert.ok(await captions.evaluate(el=>{
     const [start,end]=el.querySelectorAll('time');
     return start.scrollWidth<=start.clientWidth+1 && end.scrollWidth<=end.clientWidth+1
       && start.getBoundingClientRect().right<=end.getBoundingClientRect().left;
    }),'Cross-year dates fit without overlap on the card');
    assert.ok(await captions.evaluate(el=>{
     el.style.width='40px';
     const truncated=[...el.querySelectorAll('time')].every(label=>{
      const style=getComputedStyle(label);
      return label.scrollWidth>label.clientWidth && style.overflowX==='hidden' && style.textOverflow==='ellipsis';
     });
     el.style.removeProperty('width');
     return truncated;
    }),'Labels truncate instead of overlapping when squeezed');
    await history.screenshot({path:`${root}/${engine}-Household-${w}-qa-paid-history.png`});
    await budget.locator('.folio-grid-open').click();
    const labels=p.locator('.folio-tile-label .signal-stage');
    assert.equal(await labels.count(),3);
    assert.ok(await labels.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.parentElement.clientWidth+1)),'Each stage fits alongside or above its pull-out control');
    const segments=p.locator('.folio-tile-read[aria-expanded="false"]');
    assert.ok(await segments.evaluateAll((nodes,accent)=>nodes.every(el=>{
     const button=getComputedStyle(el);
     return button.borderBottomColor!==accent && parseFloat(button.borderBottomLeftRadius)>0
       && getComputedStyle(el.closest('.folio-tile')).overflowY==='visible';
    }),editBorder),'Routine segment buttons have complete, unclipped neutral borders');
    await snap('qa-budget-tiles',md,w);
    await click('Pull out Paid from Budget');
    const pulled=p.locator('.folio-window .signal-history');
    assert.equal(await pulled.locator('.signal-history-period').innerText(),'Nov 1, 2026 – Jan 31, 2027');
    assert.deepEqual(await pulled.locator('.signal-history-full:visible').allTextContents(),['Nov 1, 2026','Jan 31, 2027']);
    assert.ok(await pulled.locator('time').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)),'Full dates fit on pulled-out cards');
    assert.ok(await pulled.evaluate(el=>{
     const plot=el.querySelector('svg').getBoundingClientRect(),dates=el.querySelector('.signal-history-dates').getBoundingClientRect();
     const period=el.querySelector('.signal-history-period').getBoundingClientRect();
     return Math.abs(plot.left-dates.left)<1 && Math.abs(plot.right-dates.right)<1 && period.top>=dates.bottom;
    }),'The date row spans the plot and the full period sits below it');
    await pulled.screenshot({path:`${root}/${engine}-Household-${w}-qa-pulled-paid-history.png`});
    await click('Return Paid to Budget');
    await click('Back to project');
   }
  }
  await openProject('Half width currency '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Board');await snap('half-width-currency',md,w,{shot:w<=430});
   if(w===320){
    const category=lm.activeBudget(await getLibrary()).categories[0],card=p.locator('.folio-grid-node').filter({has:p.locator(`[data-folio-content="${category.id}"]`)});
    assert.equal(await card.evaluate(el=>getComputedStyle(el).gridColumnEnd),'span 2','$1,000.00 fits a two-column phone category');
    await click('Edit layout');await card.locator('.folio-grid-open').click();
    const narrowDisplay=p.getByRole('combobox',{name:`Display for ${category.name}`,exact:true});
    assert.equal(await narrowDisplay.isDisabled(),false,'A half-width 320px category keeps Values selectable while charts are explained');
    assert.equal(await narrowDisplay.inputValue(),'values');
    const chartStates=await narrowDisplay.locator('option').evaluateAll(options=>options.filter(o=>o.value!=='values').map(o=>[o.textContent,o.disabled]));
    assert.ok(chartStates.length&&chartStates.every(([,disabled])=>disabled),'A half-width 320px category cannot save a chart it cannot show');
    assert.ok(chartStates.every(([label])=>label.includes('Widen the card')||label.includes('Needs')),'Width and data constraints explain themselves in the picker');
    const before=await card.evaluate(el=>el.getBoundingClientRect().x);
    await card.focus();await card.press('ArrowRight');await p.waitForTimeout(320);assert.ok(await card.evaluate(el=>el.getBoundingClientRect().x)>before,'A safely narrow category can move horizontally');
    await click('Undo layout');await click('Finish editing layout');
   }
  }
  if(selectedWidths.includes(430)){
   await p.setViewportSize({width:430,height:844});await openProject('Compact budget '+md);await nav('Board');
   const compactBudget=p.locator('.budget-grid-node');
   assert.equal(await compactBudget.getAttribute('data-folio-columns'),'2','A fitting phone Budget keeps its saved two-column span');
   assert.equal(await compactBudget.evaluate(el=>getComputedStyle(el).gridColumnStart),'3','A fitting phone Budget keeps its saved x position');
   await snap('compact-phone-budget',md,430,{shot:true});
  }
  await openProject('Empty '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Board');await snap('empty-board',md,w,{shot:w===390});
   await nav('Entries');await snap('empty-entries',md,w,{shot:w===390});
   await p.locator('.auto-sort-toggle').click();await snap('auto-sort-empty',md,w,{shot:w===390});
  }
 }
 await browser.close();
}
const failed=rows.filter(row=>row.failures.length);
assert.equal(failed.length,0,JSON.stringify(failed.map(({engine,mode,width,state,failures})=>({engine,mode,width,state,failures})),null,2));
console.log('COMPLETE',rows.length,'view snapshots');
