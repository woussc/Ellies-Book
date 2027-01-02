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
   await nav('Plan');
   await p.getByRole('button',{name:'Edit budget',exact:true}).click();
  } else if(n==='Import statement'){
   const capture=p.getByRole('dialog',{name:'Capture',exact:true});
   if(!await capture.isVisible()){
    await p.getByRole('button',{name:'Add a spend',exact:true}).click();
    await p.getByRole('button',{name:'Statement',exact:true}).click();
   } else await capture.getByRole('button',{name:/^Statement file/}).click();
  } else if(n==='Edit layout'||n==='Capture'||n==='To check'||/^To check /.test(n)){
   await p.getByRole('button',{name:n,exact:true}).click();
  } else if(n==='Connect'||n==='AI services'){
   const connect=p.getByRole('button',{name:'AI services',exact:true});
   if(!await connect.isVisible())await click('Open your profile');
   await p.getByRole('button',{name:'AI services',exact:true}).click();
  } else if(n==='Back to Today'){
   const settings=p.getByRole('button',{name:'Settings',exact:true});
   if(await settings.isVisible())await settings.click();
   else await p.getByRole('button',{name:n,exact:true}).click();
  } else if(n==='Filters'){
   const filters=p.getByRole('button',{name:/^Filters/});
   if(await filters.getAttribute('aria-expanded')!=='true')await filters.click();
  } else if(n==='All'||n==='Income'||n==='Spent'){
   const type=p.getByRole('group',{name:'Entry type'});
   if(await type.isVisible())await type.getByRole('button',{name:n,exact:true}).click();
   else await p.getByRole('button',{name:n,exact:true}).click();
  } else await p.getByRole('button',{name:n,exact:true}).click();
 };
 // Playwright fill can leave this controlled field empty on a slow WebKit run.
 // The CSV, PDF and screenshot inputs still accept files while Choose stays disabled,
 // so the audit must see the committed label before it uploads anything.
 const nameStatementAccount=async()=>{
  const field=p.getByLabel('Account label',{exact:true});
  const choose=p.getByRole('button',{name:'Choose CSV',exact:true});
  await field.waitFor();
  const committed=async()=>await field.inputValue()==='Statement spacing account'&&await choose.isEnabled();
  for(let attempt=0;attempt<3&&!await committed();attempt++){
   await field.fill('Statement spacing account');
   try{await p.waitForFunction(()=>{
    const input=document.querySelector('input[aria-label="Account label"]');
    const button=[...document.querySelectorAll('.statement-flow button')].find(el=>el.textContent.replace(/\s+/g,' ').trim()==='Choose CSV');
    return input instanceof HTMLInputElement&&input.value==='Statement spacing account'&&button instanceof HTMLButtonElement&&!button.disabled;
   },null,{timeout:2000});}catch{
    await field.fill('');
    await field.click();
    await field.pressSequentially('Statement spacing account',{delay:20});
   }
  }
  assert.equal(await field.inputValue(),'Statement spacing account','Statement account label did not stick');
  assert.equal(await choose.isEnabled(),true,'Choose CSV stayed disabled after naming the account');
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
  else if(n==='Activity'){
   await click('Open your profile');
   await p.locator('#main').getByRole('button',{name:'Activity',exact:true}).click();
  }
  else if(n==='Insights'){
   // The Insights tab is gone and Today has no All entries link. The entries list opens from the + hold menu
   // (Income); Filters > All then shows every entry, as the old link did.
   await nav('Today');
   await p.getByRole('button',{name:'Add a spend',exact:true}).click({button:'right'});
   await p.getByRole('menuitem',{name:'Income',exact:true}).click();
   const filters=p.getByRole('button',{name:'Filters',exact:true});
   await filters.waitFor();
   const filtersWereOpen=await filters.getAttribute('aria-expanded')==='true';
   if(!filtersWereOpen)await filters.click();
   await p.getByRole('group',{name:'Entry type',exact:true}).getByRole('button',{name:'All',exact:true}).click();
   if(!filtersWereOpen)await filters.click();
   await p.locator('#main h1').first().focus();
  }
  else await p.getByRole('navigation',{name:'Main',exact:true}).getByRole('button',{name:n,exact:true}).click();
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
   const nav=document.querySelector('.tcb-bar'),main=document.querySelector('main'),doc=document.scrollingElement;
   const {scrollTop,scrollLeft}=doc,originalPadding=nav.style.paddingBottom;
   try{
    if(tabExtra)nav.style.paddingBottom=(parseFloat(getComputedStyle(nav).paddingBottom)+tabExtra)+'px';
    scrollTo(scrollLeft,doc.scrollHeight);
    await new Promise(requestAnimationFrame);
    const viewportHeight=Math.min(doc.clientHeight,visualViewport?.height??doc.clientHeight);
    const atMax=Math.abs(Math.max(0,doc.scrollHeight-viewportHeight)-doc.scrollTop)<1;
    // The bar floats: it sits its own CSS `bottom` (12px plus the safe area) above the viewport edge.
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
    return {atMax,gap,obscured,barOffset:Math.abs(bar.bottom-(viewportHeight-parseFloat(getComputedStyle(nav).bottom)))};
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
   // Edit layout makes card contents inert; only the card and its handle take input.
   const controls=[...document.querySelectorAll('main button,main summary,dialog button,.ai-sheet button')].filter(e=>visible(e)&&!e.closest('.board-card-body[inert]'));
   const small=controls.filter(e=>{let r=rr(e);return r.w<43.5||r.h<43.5;}).map(e=>({name:text(e),rect:rr(e)}));
   const overlaps=[];
   for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){
    const a=controls[i],b=controls[j];if(a.contains(b)||b.contains(a))continue;
    if((a.classList.contains('signal-card-log')&&b.classList.contains('signal-card-details'))||(b.classList.contains('signal-card-log')&&a.classList.contains('signal-card-details')))continue;
    const x=rr(a),y=rr(b);
    // v13 Today bubbles are circles. Axis-aligned boxes of neighbouring circles
    // can overlap at the corners even when the circles themselves stay separate.
    if(a.classList.contains('tc-bubble')&&b.classList.contains('tc-bubble')){
     const ar=Math.min(x.w,x.h)/2,br=Math.min(y.w,y.h)/2;
     const dist=Math.hypot((x.x+x.w/2)-(y.x+y.w/2),(x.y+x.h/2)-(y.y+y.h/2));
     if(dist<ar+br-1)overlaps.push({a:text(a),b:text(b),width:ar+br-dist,height:ar+br-dist});
     continue;
    }
    const iw=Math.min(x.right,y.right)-Math.max(x.x,y.x),ih=Math.min(x.bottom,y.bottom)-Math.max(x.y,y.y);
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
    if(tabs.length!==4||tabs.some(tab=>tab.w<43.5||tab.h<43.5||Math.abs(tab.w-tabs[0].w)>1||Math.abs(tab.y-tabs[0].y)>1||Math.abs(tab.bottom-tabs[0].bottom)>1))spacingIssues.push('Phone tabs need four aligned destination targets');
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
    const nav=document.querySelector('.tcb-bar'),remove=document.querySelector('.remove-entry');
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
    const node=heading.closest('.folio-grid-node');if(!node)continue;const button=rr(heading),card=rr(heading.closest('.board-budget-income > .board-card-content')??node);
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
    const boxes=[...range.getClientRects()].filter(r=>r.width>0),card=rr(el.closest('.folio-grid-node,.board-card'));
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
 await p.getByRole('heading',{name:/What's your budget for/}).waitFor();
 await p.locator('.opening-book').waitFor({state:'hidden'});
 for(const md of selectedModes){
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w===320?700:w===390?844:w===430?932:w===768?1024:900});
   await p.getByRole('heading',{name:/What's your budget for/}).waitFor();
   await snap('first-run',md,w,{shot:w===390||w===320});
  }
 }
 await p.getByLabel('Restore backup',{exact:true}).setInputFiles(root+'/fixtures.fennuma');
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
   await nav('Today');
   await p.locator('.tc-today').waitFor();
   await p.evaluate(()=>scrollTo(0,0));
   await snap('board',md,w,{shot:shots});
   assert.ok(await p.locator('.product-topbar .nav-item, .product-topbar .brand, .mobile-nav button:not(.quick-add-launch)').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).every(el=>{
    const s=getComputedStyle(el);return s.borderTopColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none';
   })),'Workspace navigation is flat before hover or focus');
   await click('Open budget details');await snap('budget-detail',md,w,{shot:shots});
   await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
   await nav('Today');
   const todayTab=p.getByRole('button',{name:'Today',exact:true}).filter({visible:true}).first();
   await todayTab.click({delay:600});
   const bubblesItem=p.getByRole('menuitemradio',{name:'Bubbles'});
   if(await bubblesItem.isVisible())await bubblesItem.click();
   await p.locator('.tc-bubble--hero, .tc-bubble--cat').first().waitFor();
   await snap('category-stack',md,w,{shot:shots});
   if(await p.locator('.tc-bubble--cat').count()){
    await p.locator('.tc-bubble--cat').first().click();
    await snap('category-detail',md,w,{shot:shots});
    if(await p.locator('.tc-bubble--sum').count()){
     await p.locator('.tc-bubble--sum').first().click();
     await snap('entry-detail',md,w,{shot:shots});
     if(await p.locator('.tc-row').count()>1){
      await p.locator('button.tc-row').first().click();
      await snap('trail-last-page',md,w,{shot:shots});
     }
    }
   }
   await nav('Today');
   await todayTab.click({delay:600});
   const cardsItem=p.getByRole('menuitemradio',{name:'Cards'});
   if(await cardsItem.isVisible())await cardsItem.click();
   await nav('Insights');await click('Filters');await p.locator('.entry-filters').getByRole('button',{name:'All',exact:true}).click();await click('Add entry');await snap('entries-add',md,w,{shot:shots});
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
     await p.goto(base);await nav('Insights');await click('Add entry');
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
   await click('Import statement');await nameStatementAccount();await snap('statement-source-choice',md,w,{shot:shots});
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
   await click('Import statement');await nameStatementAccount();await p.getByLabel('Choose PDF statement',{exact:true}).setInputFiles('tests/fixtures/statement-import/protected.pdf');
   await p.getByRole('heading',{name:'This PDF has a password',exact:true}).waitFor();await snap('statement-password',md,w,{shot:shots});
   await p.getByLabel('PDF password',{exact:true}).fill('wrong');await click('Open PDF');await p.getByText('That password did not open the PDF. Try again, or cancel and use screenshots.',{exact:true}).waitFor();await snap('statement-wrong-password',md,w,{shot:shots});
   await p.getByLabel('PDF password',{exact:true}).fill('fixture-only');await click('Open PDF');await p.getByRole('heading',{name:'How does your bank write payments?',exact:true}).waitFor();await snap('statement-pdf-column',md,w,{shot:shots});await click('Check extracted rows');await snap('statement-pdf-reading',md,w,{shot:shots});await click('Cancel import');
   await click('Import statement');await nameStatementAccount();await p.getByLabel('Choose Screenshots',{exact:true}).setInputFiles('tests/fixtures/statement-import/screenshot.png');await snap('statement-image-order',md,w,{shot:shots});
   await p.getByText('Crop edges',{exact:true}).click();await snap('statement-image-crop',md,w,{shot:shots});await click('Read these images');await p.getByRole('heading',{name:'How does your bank write payments?',exact:true}).waitFor({timeout:45000});await click('Check extracted rows');await snap('statement-ocr-reading',md,w,{shot:shots});await click('Cancel import');
   await p.getByRole('dialog',{name:'Capture',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
   await nav('Insights');await click('Add entry');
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
   await nav('Today');
   assert.equal(await p.getByRole('button',{name:/^Viewing period:/}).count(),0);
   await nav('Plan');
   await p.locator('.page-heading').getByRole('button',{name:/^Viewing period:/}).click();
   const periodPicker=p.getByRole('dialog',{name:'Viewing period',exact:true});
   await periodPicker.getByRole('button',{name:/^Start next period December 2026/}).waitFor();
   const current=periodPicker.locator('[aria-current="true"]');
   assert.match(await current.innerText(), /November 2026\s+✓ Current/);
   assert.equal(await current.evaluate(row=>getComputedStyle(row).opacity),'1');
   await snap('period-picker',md,w,{shot:shots});await periodPicker.getByRole('button',{name:'Close',exact:true}).click();
   await nav('Insights');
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
   await nav('Today');await click('Open budget details');await p.getByRole('dialog',{name:'Edit budget'}).getByRole('button',{name:'Close',exact:true}).click();await p.getByRole('dialog',{name:'Edit budget'}).waitFor({state:'hidden'});await nav('Plan');await click('Budget settings');
   await p.getByRole('heading',{name:'Budget settings',exact:true}).waitFor();await snap('budget-settings',md,w,{shot:shots});
   await p.getByLabel('Start date',{exact:true}).scrollIntoViewIfNeeded();await p.evaluate(()=>scrollBy(0,-200));
   if(w<=430)await p.screenshot({path:root+`/${engine}-${md.replaceAll(' ','-')}-${w}-dates-viewport.png`});
   await click('Edit category allocations');await snap('allocations',md,w,{shot:shots});
   await p.locator('.advanced>summary').first().click();await snap('allocations-advanced',md,w,{shot:shots});
   await p.getByRole('dialog',{name:'Category allocations'}).getByRole('button',{name:'Close',exact:true}).click();
   if(w===390){await nav('Insights');await click('Filters');await click('Income');await snap('income',md,w,{shot:shots});await click('All');}
   await openReport();await snap('report',md,w,{shot:shots});
   const incomeTable=p.getByRole('table',{name:'Income and balance',exact:true});
   if(w===390){
    await checkBottomTabClearance('report',32);
    const addSpend=p.getByRole('button',{name:'Add a spend',exact:true});
    assert.ok(await addSpend.evaluate(button=>{
     const nav=button.closest('.tcb-bar')?.getBoundingClientRect();
     const add=button.getBoundingClientRect();
     return nav&&add.top<nav.top+12&&add.bottom<=nav.bottom&&Math.abs(add.left+add.width/2-nav.left-nav.width/2)<2;
    }), 'Add a spend must be centered in the bottom nav, outside the report');
    const lastAmount=p.locator('.report-income .money').last();
    await lastAmount.evaluate(amount=>amount.scrollIntoView({block:'center'}));
    const [amount,header,nav]=await Promise.all([lastAmount.boundingBox(),p.locator('.tct-chrome').boundingBox(),p.locator('.tcb-bar').boundingBox()]);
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
   await click('Back to Today');
  }
  await openProject('Future '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Plan');await snap('future-budget-unset',md,w,{shot:w===390});
   await click('Start from November');await snap('carryover-ahead-large',md,w,{shot:w===390||w===1440});await click('Cancel');
   await nav('Today');
   await p.locator('.tc-today').waitFor();
   await snap('future-repeat-card',md,w,{shot:w===390});
   await nav('Insights');await snap('future-planned-entries',md,w,{shot:w===390});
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
   await nav('Today');await snap('carryover-source-changed',md,w,{shot:w===390});
   await nav('Plan');await p.getByRole('button',{name:/Review carryover/}).click();
   await snap('carryover-adjustment',md,w,{shot:w===390||w===1440});await click('Cancel');
   await nav('Plan');await p.getByText('Budget approval history',{exact:true}).click();await snap('carryover-history',md,w,{shot:w===390});
  }
  await openProject('Carryover empty '+md);
  for(const w of selectedWidths){await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Plan');await click('Start from October');await snap('carryover-empty',md,w,{shot:w===390});await click('Cancel');}
  await openProject('Long currency '+md);
  for(const w of selectedWidths){await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Today');await snap('negative-long-currency',md,w,{shot:w===430});}
  await nav('Today');
  await p.locator('.tc-today').waitFor();
  // Left to spend is a node card now: over budget it reads "Over by" plus the absolute amount, not a minus sign.
  assert.match(await p.locator('.tcn-lts .tcn-hero-amount, .tc-left__amount, .tc-bubble--hero .tc-bubble__amount').first().innerText(), /−|-|Over by/);
  await openProject('Clear Signal QA '+md);
  for(const w of selectedWidths.filter(w=>w<=430)){
   await p.setViewportSize({width:w,height:w===320?700:w===390?844:932});   await nav('Today');
   await p.locator('.tc-today').waitFor();
   await snap('qa-phone-board',md,w);
  }
  if(md==='Household'){
   for(const w of selectedWidths.filter(w=>[390,768,1440].includes(w))){
    await p.setViewportSize({width:w,height:w===390?844:900});await nav('Today');
    await p.locator('.tc-today').waitFor();
    await snap('qa-budget-paid-breakdown',md,w);
   }
   if(selectedWidths.includes(320)){
    await p.setViewportSize({width:320,height:700});await nav('Today');
    await p.locator('.tc-today').waitFor();
    await snap('qa-categories',md,320);
   }
   for(const w of selectedWidths.filter(w=>w===390||w===1440)){
    await p.setViewportSize({width:w,height:w===390?844:900});await nav('Today');
    await p.locator('.tc-today').waitFor();
    await snap('qa-over-budget',md,w);
   }
   // Left to spend + is a visible 44x44 round button, and the breakdown stream clears the bottom bar at maximum scroll.
   await p.setViewportSize({width:390,height:844});await nav('Today');
   await p.locator('.tc-today').waitFor();
   const plus=await p.locator('.tcn-lts .tcn-add').evaluate(el=>{
    const r=el.getBoundingClientRect(),cs=getComputedStyle(el),card=el.closest('.tcn-card'),
     alpha=/^rgba\(.*,\s*([\d.]+)\)$/.exec(cs.backgroundColor)?.[1];
    return {width:r.width,height:r.height,background:cs.backgroundColor,alpha:alpha===undefined?1:Number(alpha),cardBackground:getComputedStyle(card).backgroundColor};
   });
   assert.ok(plus.width>=44&&plus.height>=44,'Left to spend + must be at least 44x44; got '+plus.width+'x'+plus.height);
   assert.ok(plus.alpha>=0.9&&plus.background!==plus.cardBackground,'Left to spend + must be visibly filled; got '+plus.background+' on '+plus.cardBackground);
   // Test Arrange button dimensions.
   const arrangeDimensions=await p.evaluate(()=>{
    const arrange=document.querySelector('.tcn-today-head > .tcn-arrange');
    if(!arrange)return null;
    const r=arrange.getBoundingClientRect();
    return {width:r.width,height:r.height};
   });
   assert.ok(arrangeDimensions,'Today must show the Arrange button');
   {
    assert.ok(arrangeDimensions.height>=44,'Arrange button height must be at least 44px; got '+arrangeDimensions.height);
    assert.ok(arrangeDimensions.width>=44,'Arrange button width must be at least 44px; got '+arrangeDimensions.width);
   }
   await p.locator('.tcn-lts .tcn-node-main').click();
   await p.locator('.tc-bd').waitFor();
   const stream=await p.evaluate(async()=>{
    const doc=document.scrollingElement;
    scrollTo(0,doc.scrollHeight);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const viewportHeight=Math.min(doc.clientHeight,visualViewport?.height??doc.clientHeight);
    const capsules=[...document.querySelectorAll('.tc-bd-capsule')];
    return {atMax:Math.abs(Math.max(0,doc.scrollHeight-viewportHeight)-doc.scrollTop)<1,count:capsules.length,
     lastBottom:capsules.at(-1)?.getBoundingClientRect().bottom,barTop:document.querySelector('.tcb-bar').getBoundingClientRect().top};
   });
   assert.equal(stream.atMax,true,'breakdown stream must be checked at maximum scroll');
   assert.ok(stream.count>0,'breakdown stream needs entries to check');
   assert.ok(stream.lastBottom<=stream.barTop,'last breakdown capsule bottom '+stream.lastBottom+' must sit above the bottom bar top '+stream.barTop);
   // Test entry focus card blur fix: card should not be blurred by parent filter, background stream should be blurred.
   await p.locator('.tc-bd-row').first().click();
   await p.locator('.tc-ef').waitFor();
   const focusCardCheck=await p.evaluate(()=>{
    const card=document.querySelector('.tc-ef'),stream=document.querySelector('.tc-bd');
    const cardComputedFilter=getComputedStyle(card).filter;
    const cardHasBlurInAncestors=()=>{
     let el=card;
     while(el&&el!==document.body){
      const f=getComputedStyle(el).filter;
      if(f!=='none'&&f.includes('blur'))return true;
      el=el.parentElement;
     }
     return false;
    };
    const streamFilter=getComputedStyle(stream).filter;
    return {cardFilter:cardComputedFilter,cardHasBlur:cardHasBlurInAncestors(),streamBlurred:streamFilter!=='none'&&streamFilter.includes('blur')};
   });
   assert.equal(focusCardCheck.cardFilter,'none','Entry focus card filter must be none');
   assert.equal(focusCardCheck.cardHasBlur,false,'Entry focus card must not have blur in ancestors');
   assert.equal(focusCardCheck.streamBlurred,true,'Breakdown stream background must be blurred when focus card is open');
   const focusDialog=p.getByRole('dialog',{name:'Entry detail'});
   await focusDialog.getByRole('button',{name:'Close',exact:true}).first().click();
   await p.locator('.tc-ef').waitFor({state:'detached'});
   await p.getByRole('button',{name:'Back',exact:true}).click();
   await p.locator('.tc-bd').waitFor({state:'detached'});
  }
  await openProject('Half width currency '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});await nav('Today');await snap('half-width-currency',md,w,{shot:w<=430});
   if(w===320){
    await p.locator('.tc-today').waitFor();
    await snap('half-width-currency-small',md,w,{shot:true});
   }
  }
  if(selectedWidths.includes(430)){
   await p.setViewportSize({width:430,height:844});await openProject('Compact budget '+md);await nav('Today');
   await p.locator('.tc-today').waitFor();
   await snap('compact-phone-budget',md,430,{shot:true});
  }
  await openProject('Empty '+md);
  for(const w of selectedWidths){
   await p.setViewportSize({width:w,height:w<=430?844:900});
   await nav('Today');await snap('empty-board',md,w,{shot:w===390});
   await nav('Insights');await snap('empty-entries',md,w,{shot:w===390});
   await click('Filters');await p.locator('.auto-sort-toggle').click();await snap('auto-sort-empty',md,w,{shot:w===390});
  }
 }
 await browser.close();
}
const failed=rows.filter(row=>row.failures.length);
assert.equal(failed.length,0,JSON.stringify(failed.map(({engine,mode,width,state,failures})=>({engine,mode,width,state,failures})),null,2));
console.log('COMPLETE',rows.length,'view snapshots');
