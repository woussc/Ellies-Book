import {totals, round, balanceProfile} from './model.mjs';
import {folioView, sections, sectionAmount, sectionLabel, parentId, sourceId} from './folio-model.mjs';
import {safeSpreadsheetText} from '../budget-domain.mjs';
import {exportCustomization} from './customization-model.mjs';
import {projectActivity} from './activity-model.mjs';
import {ledgerBaseId,ledgerResolver} from './finance-id-model.mjs';

const cents=value=>value===''||value===null||value===undefined?'':Math.round(round(value)*100);
const xml=value=>Array.from(String(value??'')).filter(c=>c.charCodeAt(0)>=32||[9,10,13].includes(c.charCodeAt(0))).join('').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'})[c]);
const compact=value=>{
 if(value===null||value===undefined)return '';
 if(typeof value!=='object')return String(value);
 const copy={};
 for(const key of Object.keys(value).sort()){
  const v=value[key];
  if(v===undefined||typeof v==='function')continue;
  copy[key]=v&&typeof v==='object'?JSON.parse(JSON.stringify(v)):v;
 }
 return JSON.stringify(copy);
};
const canonical=value=>{
 if(Array.isArray(value))return value.map(canonical).sort((a,b)=>{
  const left=JSON.stringify(a),right=JSON.stringify(b);
  return left<right?-1:left>right?1:0;
 });
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
 return value;
};
const canonicalJson=value=>JSON.stringify(canonical(value));

// Small synchronous SHA-256 implementation so browser exports carry the same
// integrity digest as Node-generated fixtures without depending on platform APIs.
export function sha256Hex(text){
 const bytes=new TextEncoder().encode(text),bitLength=bytes.length*8;
 const paddedLength=(((bytes.length+8)/64|0)+1)*64,data=new Uint8Array(paddedLength);
 data.set(bytes);data[bytes.length]=0x80;
 const view=new DataView(data.buffer);view.setUint32(paddedLength-8,Math.floor(bitLength/2**32));view.setUint32(paddedLength-4,bitLength>>>0);
 const prime=n=>{for(let i=2;i*i<=n;i++)if(n%i===0)return false;return n>1;};
 const primes=[];for(let n=2;primes.length<64;n++)if(prime(n))primes.push(n);
 const frac=(n,p)=>Math.floor((Math.pow(n,p)%1)*2**32)>>>0;
 const h=primes.slice(0,8).map(n=>frac(n,1/2)),k=primes.map(n=>frac(n,1/3));
 const rotr=(x,n)=>((x>>>n)|(x<<(32-n)))>>>0;
 for(let block=0;block<paddedLength;block+=64){
  const w=new Uint32Array(64);
  for(let i=0;i<16;i++)w[i]=view.getUint32(block+i*4);
  for(let i=16;i<64;i++){
   const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3),s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);
   w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;
  }
  let [a,b,c,d,e,f,g,hh]=h;
  for(let i=0;i<64;i++){
   const s1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(hh+s1+ch+k[i]+w[i])>>>0;
   const s0=rotr(a,2)^rotr(a,13)^rotr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;
   hh=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
  }
  h[0]=(h[0]+a)>>>0;h[1]=(h[1]+b)>>>0;h[2]=(h[2]+c)>>>0;h[3]=(h[3]+d)>>>0;h[4]=(h[4]+e)>>>0;h[5]=(h[5]+f)>>>0;h[6]=(h[6]+g)>>>0;h[7]=(h[7]+hh)>>>0;
 }
 return h.map(x=>x.toString(16).padStart(8,'0')).join('');
}
export const financeExportSchema='fenu-finance-export/v1';
export function exportChecksum(snapshot){return sha256Hex(canonicalJson(snapshot));}

export function folioSnapshot(budget, book={id:'example-book',name:'Example book'}, plan='Free') {
  const project=ledgerBaseId('project',budget.id),root=ledgerBaseId('book',book.id);
  const custom=local=>exportCustomization(budget,local,plan);
  const nodeLocals=['budget',...budget.categories.map(c=>parentId(c.id))];
  for(const owner of ['budget',...budget.categories.map(c=>c.id)])for(const section of sections(budget,owner))nodeLocals.push(sourceId(owner,section));
  nodeLocals.push('income');
  const nodeIds=new Map(nodeLocals.map((local,index)=>[local,`ND${String(index+1).padStart(4,'0')}`]));
  const id=local=>nodeIds.get(local)??ledgerBaseId('node',local);
  const meta=local=>({...custom(local)?.code&&{customCode:custom(local).code},...custom(local)?.color&&{color:custom(local).color}});
  const entryRef=ledgerResolver('expense',budget.expenses.map(e=>e.id));
  const incomeRef=ledgerResolver('income',(budget.incomeEntries??[]).map(e=>e.id));
  const repeatRef=ledgerResolver('repeat',[...(budget.repeatRules??[]).map(rule=>rule.id),...budget.expenses.map(e=>e.repeatId).filter(Boolean),...(budget.incomeEntries??[]).map(e=>e.repeatId).filter(Boolean)]);
  const nodes=[{id:root,parentId:'',kind:'Book',name:book.name},{id:project,parentId:root,kind:'Project',name:budget.name,startDate:budget.startDate||'',endDate:budget.endDate||'',period:budget.period,currency:'USD'},{id:id('budget'),parentId:project,kind:'Budget',name:'Budget',...meta('budget')}];
  for(const c of budget.categories)nodes.push({id:id(parentId(c.id)),parentId:id('budget'),kind:'Category',name:c.name,...meta(parentId(c.id)),code:c.glCode||'',owner:c.owner||''});
  for(const owner of ['budget',...budget.categories.map(c=>c.id)])for(const section of sections(budget,owner)){const local=sourceId(owner,section);nodes.push({id:id(local),parentId:id(parentId(owner)),kind:'Section',name:sectionLabel(section),...meta(local)});}
  nodes.push({id:id('income'),parentId:project,kind:'Income ledger',name:'Income ledger'});
  const entries=budget.expenses.map(e=>({id:entryRef(e.id),projectId:project,categoryId:id(parentId(e.categoryId)),description:e.description,payee:e.payee||'',stage:e.status,amountCents:cents(e.amount),currency:'USD',date:e.date,note:e.notes||'',repeatId:e.repeatId?repeatRef(e.repeatId):'',receiptCount:e.receiptIds?.length??0}));
  const incomeEntries=(budget.incomeEntries??[]).map(e=>({id:incomeRef(e.id),projectId:project,description:e.description,source:e.source||'',stream:e.stream||'',status:e.status,amountCents:cents(e.amount),currency:'USD',date:e.date,note:e.notes||'',repeatId:e.repeatId?repeatRef(e.repeatId):''}));
  const relationships=nodes.filter(n=>n.parentId).map(n=>({fromId:n.parentId,toId:n.id,type:'owns'}));
  for(const e of budget.expenses){const entryId=entryRef(e.id);relationships.push({fromId:id(parentId(e.categoryId)),toId:entryId,type:'owns'});for(const owner of ['budget',e.categoryId])for(const section of sections(budget,owner))if(section===e.status||['entries','spending'].includes(section)&&!(section==='spending'&&e.status==='planned'))relationships.push({fromId:id(sourceId(owner,section)),toId:entryId,type:'references-record'});}
  for(const e of budget.incomeEntries??[])relationships.push({fromId:id('income'),toId:incomeRef(e.id),type:'references-record'});
  const t=totals(budget);
  const totalsRows=[{nodeId:id('budget'),metric:'Approved',valueCents:budget.budgetSet===false?'':cents(budget.total),currency:'USD'},...['planned','committed','paid','left'].map(s=>({nodeId:id('budget'),metric:sectionLabel(s),valueCents:s==='left'&&budget.budgetSet===false?'':cents(sectionAmount(budget,'budget',s)),currency:'USD'})),{nodeId:id('budget'),metric:'Forecast spend',valueCents:cents(t.forecast),currency:'USD'}];
  for(const c of budget.categories){totalsRows.push({nodeId:id(parentId(c.id)),metric:'Allocation',valueCents:cents(c.amount),currency:'USD'});for(const s of ['planned','committed','paid','left'])totalsRows.push({nodeId:id(parentId(c.id)),metric:sectionLabel(s),valueCents:cents(sectionAmount(budget,c.id,s)),currency:'USD'});}
  const windows=folioView(budget).windows.filter(w=>nodes.some(n=>n.id===id(w.sourceNodeId))).map((w,order)=>({sourceNodeId:id(w.sourceNodeId),parentId:id(w.parentId),order,webSpan:w.webSpan}));
  const auditRecordId=record=>{
   if(!record?.id)return '';
   if(record.status==='expected'||record.status==='received')return incomeRef(record.id);
   if(record.status&&record.categoryId)return entryRef(record.id);
   const category=budget.categories.find(c=>c.id===record.id);
   return category?id(parentId(category.id)):'';
  };
  const audit=budget.events.map((event,index)=>{
   const record=event.after??event.before;
   return {id:`EV${String(index+1).padStart(4,'0')}`,at:event.at,recordId:auditRecordId(record),event:event.text,before:compact(event.before),after:compact(event.after)};
  });
  const activityEvents=projectActivity(budget),activityRef=ledgerResolver('activity',activityEvents.map(event=>event.id));
  const activity=activityEvents.map(event=>({
   id:activityRef(event.id),at:event.at,actor:event.actor,category:event.category,subject:event.subject,verb:event.verb,before:event.before??'',after:event.after??'',detail:event.detail??''
  }));
  const bookProjects=Array.isArray(book.projects)?book.projects.filter(projectRecord=>projectRecord?.id):[];
  const importOwners=bookProjects.some(projectRecord=>projectRecord.id===budget.id)?bookProjects:[budget,...bookProjects];
  const accounts=new Map(importOwners.flatMap(owner=>owner.statementImports?.accounts??[]).map(account=>[account.id,account.label]));
  const expenseRefs=new Map(importOwners.map(owner=>[owner.id,ledgerResolver('expense',(owner.expenses??[]).map(entry=>entry.id))])),incomeRefs=new Map(importOwners.map(owner=>[owner.id,ledgerResolver('income',(owner.incomeEntries??[]).map(entry=>entry.id))]));
  const reconciliation=[],seenBatches=new Set();
  for(const owner of importOwners){
   for(const batch of owner.statementImports?.batches??[]){
    batch.items.forEach((item,index)=>{
     if(owner.id!==budget.id&&item.projectId!==budget.id)return;
     const batchKey=`${batch.id}/${index}`;
     if(seenBatches.has(batchKey))return;
     seenBatches.add(batchKey);
     reconciliation.push({
      id:`SR${String(reconciliation.length+1).padStart(4,'0')}`,batchId:ledgerBaseId('statementBatch',batch.id),at:batch.at,accountId:ledgerBaseId('statementAccount',batch.accountId),accountLabel:accounts.get(batch.accountId)??'',batchProjectId:ledgerBaseId('project',owner.id),batchPeriod:batch.period,kind:item.kind,entryProjectId:ledgerBaseId('project',item.projectId),entryPeriod:item.period,entryId:(item.kind==='income'?incomeRefs.get(item.projectId):expenseRefs.get(item.projectId))?.(item.entryId)??ledgerBaseId(item.kind==='income'?'income':'expense',item.entryId),sourceId:item.sourceId,bankId:item.bankId??'',bankDescription:item.bankDescription??'',beforeStage:item.before?.status??'',afterStage:item.after?.status??'',amountCents:cents(item.after?.amount),undone:batch.undone?'yes':'no'
     });
    });
   }
  }
  let carryoverIndex=0;
  const carryover=(budget.budgetOrigins??[]).flatMap(approval=>approval.rows.map(row=>({
   id:`CO${String(++carryoverIndex).padStart(4,'0')}`,approvalId:ledgerBaseId('carryover',approval.id),at:approval.at,sourcePeriodId:approval.source.periodId,sourcePeriod:approval.source.period,categoryId:row.categoryId,category:row.name,sourceAllocationCents:cents(row.sourceAllocation),paidCents:cents(row.paid),committedCents:cents(row.committed),roomCents:cents(row.room),baseCents:cents(row.base),selected:row.selected?'yes':'no',carryoverCents:cents(row.carryover),approvedTotalCents:cents(approval.total)
  })));
  const balance=balanceProfile(budget);
  const balanceRows=[
   {metric:'Received income',valueCents:cents(balance.receivedIncome),currency:'USD',control:'sum of received income ledger'},
   {metric:'Expected income',valueCents:cents(balance.expectedIncome),currency:'USD',control:'sum of expected income ledger'},
   {metric:'Approved budget',valueCents:budget.budgetSet===false?'':cents(balance.approvedBudget),currency:'USD',control:'approved spending authority'},
   {metric:'Allocated budget',valueCents:cents(balance.allocatedBudget),currency:'USD',control:'sum of category allocations'},
   {metric:'Paid expenditure',valueCents:cents(balance.paidSpend),currency:'USD',control:'sum of paid expense ledger'},
   {metric:'Committed expenditure',valueCents:cents(balance.committedSpend),currency:'USD',control:'sum of committed expense ledger'},
   {metric:'Planned expenditure',valueCents:cents(balance.plannedSpend),currency:'USD',control:'sum of planned expense ledger'},
   {metric:'Budget room',valueCents:budget.budgetSet===false?'':cents(balance.budgetRoom),currency:'USD',control:'approved − paid − committed'},
   {metric:'Cash position',valueCents:cents(balance.cashPosition),currency:'USD',control:'received income − paid expenditure'},
   {metric:'Projected position',valueCents:cents(balance.projectedPosition),currency:'USD',control:'received + expected income − paid − committed − planned expenditure'},
  ];
  return {Nodes:nodes,Entries:entries,Income:incomeEntries,Relationships:relationships,Totals:totalsRows,Balance:balanceRows,Windows:windows,Audit:audit,Activity:activity,Reconciliation:reconciliation,Carryover:carryover};
}
const headers={
 Nodes:['id','parentId','kind','name','code','customCode','owner','startDate','endDate','period','currency'],
 Entries:['id','projectId','categoryId','description','payee','stage','amountCents','currency','date','repeatId','receiptCount','note'],
 Income:['id','projectId','description','source','stream','status','amountCents','currency','date','repeatId','note'],
 Relationships:['fromId','toId','type'],
 Totals:['nodeId','metric','valueCents','currency'],
 Balance:['metric','valueCents','currency','control'],
 Windows:['sourceNodeId','parentId','order','webSpan'],
 Audit:['id','at','recordId','event','before','after'],
 Activity:['id','at','actor','category','subject','verb','before','after','detail'],
 Reconciliation:['id','batchId','at','accountId','accountLabel','batchProjectId','batchPeriod','kind','entryProjectId','entryPeriod','entryId','sourceId','bankId','bankDescription','beforeStage','afterStage','amountCents','undone'],
 Carryover:['id','approvalId','at','sourcePeriodId','sourcePeriod','categoryId','category','sourceAllocationCents','paidCents','committedCents','roomCents','baseCents','selected','carryoverCents','approvedTotalCents'],
 Control:['field','value'],
};
const columns=(snapshot,name)=>name==='Nodes'&&snapshot.Nodes.some(node=>node.color)?[...headers.Nodes,'color']:headers[name];
const cell=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('|','\\|').replace(/\r?\n/g,'<br>');
const moneyCell=value=>value===''?'Not set':(value/100).toFixed(2)+' USD';
function table(keys,rows,labels=keys){
 return ['| '+labels.map(key=>cell(key)).join(' | ')+' |','| '+keys.map(()=> '---').join(' | ')+' |',...rows.map(row=>'| '+keys.map(key=>cell(row[key])).join(' | ')+' |')];
}
function totalsFor(snapshot,nodeId){
 return Object.fromEntries(snapshot.Totals.filter(row=>row.nodeId===nodeId).map(row=>[row.metric,row.valueCents]));
}
function controlRows(snapshot){
 const project=snapshot.Nodes.find(n=>n.kind==='Project'),book=snapshot.Nodes.find(n=>n.kind==='Book');
 return [
  {field:'Schema',value:financeExportSchema},
  {field:'Book ID',value:book?.id??''},
  {field:'Book name',value:book?.name??''},
  {field:'Project ID',value:project?.id??''},
  {field:'Project name',value:project?.name??''},
  {field:'Period',value:project?.period??''},
  {field:'Start date',value:project?.startDate??''},
  {field:'End date',value:project?.endDate??''},
  {field:'Currency',value:project?.currency??'USD'},
  {field:'Generated at',value:new Date().toISOString()},
  {field:'SHA-256 checksum',value:exportChecksum(snapshot)},
  {field:'Checksum scope',value:'Canonical structured export before document-control metadata'},
 ];
}
function controlledSnapshot(snapshot){
 return {...snapshot,Control:controlRows(snapshot)};
}
function budgetControls(snapshot){
 const budget=snapshot.Nodes.find(n=>n.kind==='Budget'),categories=snapshot.Nodes.filter(n=>n.kind==='Category');
 const t=totalsFor(snapshot,budget.id),allocated=categories.reduce((sum,c)=>sum+(totalsFor(snapshot,c.id).Allocation||0),0);
 const approved=t.Approved??'',rows=[
  ['Approved budget',approved],['Allocated to categories',allocated],['Unallocated approved budget',approved===''?'':approved-allocated],['Planned',t.Planned??0],['Committed',t.Committed??0],['Paid',t.Paid??0],['Room left',t['Room left']??''],['Forecast spend',t['Forecast spend']??0]
 ];
 return rows.map(([metric,valueCents])=>({metric,valueCents,amount:valueCents===''?'Not set':moneyCell(valueCents),control:metric==='Room left'?'Approved − Paid − Committed':metric==='Forecast spend'?'Paid + Committed + Planned':'direct ledger tie-out'}));
}
function categoryControls(snapshot){
 return snapshot.Nodes.filter(n=>n.kind==='Category').map(category=>{
  const t=totalsFor(snapshot,category.id),allocation=t.Allocation??0,paid=t.Paid??0,committed=t.Committed??0;
  return {categoryId:category.id,category:category.name,owner:category.owner??'',financeCode:category.code??'',customCode:category.customCode??'',customColor:category.color??'',allocationCents:allocation,plannedCents:t.Planned??0,committedCents:committed,paidCents:paid,roomLeftCents:t['Room left']??'',varianceCents:(t['Room left']??allocation-paid-committed)};
 });
}
function entryRows(snapshot){
 const names=new Map(snapshot.Nodes.filter(n=>n.kind==='Category').map(n=>[n.id,n.name]));
 return [...snapshot.Entries].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).map(entry=>({entryId:entry.id,date:entry.date,categoryId:entry.categoryId,category:names.get(entry.categoryId)??'',payee:entry.payee??'',description:entry.description,stage:entry.stage,amountCents:entry.amountCents,currency:entry.currency,repeatId:entry.repeatId??'',receiptCount:entry.receiptCount??0,note:entry.note??''}));
}
function exceptions(snapshot){
 const rows=[];
 if(!snapshot.Entries.length)rows.push({area:'Entries',exception:'No entries in this export.'});
 if(!snapshot.Reconciliation.length)rows.push({area:'Statement reconciliation',exception:'No imported statement rows are linked to this project.'});
 if(!snapshot.Carryover.length)rows.push({area:'Budget carryover',exception:'No carryover approval is recorded for this project.'});
 if(snapshot.Totals.some(row=>row.metric==='Approved'&&row.valueCents===''))rows.push({area:'Budget control',exception:'Approved budget is not set; room-left controls are not available.'});
 return rows;
}
export function folioMarkdown(snapshot) {
  const book=snapshot.Nodes.find(n=>n.kind==='Book'),project=snapshot.Nodes.find(n=>n.kind==='Project');
  const lines=['# '+book.name,'','## Document control','',...table(['field','value'],controlRows(snapshot),['Field','Value']),'','## Budget control totals','',...table(['metric','valueCents','amount','control'],budgetControls(snapshot),['Metric','Amount cents','Amount','Control']),'','## Category control totals','',...table(['categoryId','category','owner','financeCode','customCode','customColor','allocationCents','plannedCents','committedCents','paidCents','roomLeftCents','varianceCents'],categoryControls(snapshot),['Category ID','Category','Owner','Finance code','Custom ID','Custom color','Allocation cents','Planned cents','Committed cents','Paid cents','Room left cents','Variance cents']),'','## Entry ledger','','Entries are stored once. Section and board relationships below are references, not additional spending.','',...table(['entryId','date','categoryId','category','payee','description','stage','amountCents','currency','repeatId','receiptCount','note'],entryRows(snapshot),['Entry ID','Date','Category ID','Category','Payee','Description','Stage','Amount cents','Currency','Repeat ID','Receipts','Note']),'','## Lifecycle audit trail','',...table(headers.Audit,snapshot.Audit,['Event ID','At','Record ID','Event','Before','After']),'','## Saved activity audit','',...table(headers.Activity,snapshot.Activity,['Activity ID','At','Actor','Category','Subject','Verb','Before','After','Detail']),'','## Statement reconciliation','',...table(headers.Reconciliation,snapshot.Reconciliation,['Reference ID','Batch','At','Account ID','Account','Batch project ID','Batch period','Kind','Entry project ID','Entry period','Entry ID','Source ID','Bank ID','Bank description','Before stage','After stage','Amount cents','Undone']),'','## Budget carryover','','Carryover is a budget approval adjustment, not income or spending.','',...table(headers.Carryover,snapshot.Carryover,['Reference ID','Approval','At','Source period ID','Source period','Category ID','Category','Source allocation cents','Paid cents','Committed cents','Room cents','Base cents','Selected','Carryover cents','Approved total cents']),'','## Income ledger','','Income entries are positive amounts in their own audited ledger. They are never negative expenses and do not change approved budget authority.','',...table(['id','date','source','stream','description','status','amountCents','currency','repeatId','note'],[...snapshot.Income].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)),['Income ID','Date','Source','Stream','Description','Status','Amount cents','Currency','Repeat ID','Note']),'','## Balance control totals','','Cash position measures money actually received minus money actually paid. Projected position is a forecast and includes expected income, committed obligations and planned spending.','',...table(headers.Balance,snapshot.Balance,['Metric','Amount cents','Currency','Control']),'','## Nodes','',...table(columns(snapshot,'Nodes'),snapshot.Nodes),'','## Relationships (IDs, not extra entries)','',...table(headers.Relationships,snapshot.Relationships),'','## Open cards (view references only)','',...table(headers.Windows,snapshot.Windows),'','## Exceptions and notes','',...table(['area','exception'],exceptions(snapshot)),'','Project notes are not part of calculated totals. Left = approved budget − paid − committed. Planned entries are estimates, not payments.'];
  if(project)lines.splice(1,0,`Project: ${project.name}`);
  return lines.join('\n');
}
export function folioCsv(rows,keys){return [keys,...rows.map(row=>keys.map(k=>row[k]??''))].map(row=>row.map(v=>'"'+String(typeof v==='number'?v:safeSpreadsheetText(v)).replaceAll('"','""')+'"').join(',')).join('\r\n');}

// ZIP "stored" records: small, dependency-free archives with UTF-8 names and CRC32.
// Both table bundles and XLSX use the same archive writer.
export function zipFiles(files){
  const encode=new TextEncoder(),parts=[],directory=[];let offset=0;
  const header=(length,write)=>{const a=new Uint8Array(length);write(new DataView(a.buffer));return a;};
  for(const [name,text] of Object.entries(files)){
    const bytes=typeof text==='string'?encode.encode(text):text,n=encode.encode(name);let crc=0xffffffff;
    for(const byte of bytes){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
    const local=header(30,v=>{v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,n.length,true);});
    const central=header(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,crc,true);v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,n.length,true);v.setUint32(42,offset,true);});
    parts.push(local,n,bytes);directory.push(central,n);offset+=local.length+n.length+bytes.length;
  }
  const size=directory.reduce((n,p)=>n+p.length,0),count=Object.keys(files).length;
  const end=header(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,count,true);v.setUint16(10,count,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);});
  const all=[...parts,...directory,end],out=new Uint8Array(offset+size+22);let position=0;for(const part of all){out.set(part,position);position+=part.length;}return out;
}
export function folioTables(snapshot){const controlled=controlledSnapshot(snapshot);return zipFiles(Object.fromEntries(Object.entries(controlled).map(([name,rows])=>[name+'.csv',folioCsv(rows,columns(controlled,name))])));}
export function folioWorkbook(snapshot){
  const controlled=controlledSnapshot(snapshot),excelCellLimit=32767,longText=[];
  const sheetRows=Object.fromEntries(Object.entries(controlled).map(([name,sourceRows])=>{
    const keys=columns(controlled,name);
    return [name,[keys,...sourceRows.map((source,rowIndex)=>keys.map(key=>{
      const value=source[key]??'';
      if(typeof value!=='string'||value.length<=excelCellLimit)return value;
      const id=`${name}:${rowIndex+2}:${key}`;
      for(let offset=0,part=1;offset<value.length;part++){
        let end=Math.min(value.length,offset+excelCellLimit);
        if(end<value.length&&value.charCodeAt(end-1)>=0xd800&&value.charCodeAt(end-1)<=0xdbff)end--;
        longText.push({id,sheet:name,row:rowIndex+2,field:key,part,text:value.slice(offset,end)});
        offset=end;
      }
      return `See LongText ${id}`;
    }))]];
  }));
  const longKeys=['id','sheet','row','field','part','text'];
  sheetRows.LongText=[longKeys,...longText.map(row=>longKeys.map(key=>row[key]))];
  const names=Object.keys(sheetRows),files={};
  files['[Content_Types].xml']=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  files['_rels/.rels']='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']=`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name,i)=>`<sheet name="${name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels']=`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`;
  names.forEach((name,i)=>{const rows=sheetRows[name];files[`xl/worksheets/sheet${i+1}.xml`]=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((row,j)=>`<row r="${j+1}">${row.map((v,k)=>`<c r="${String.fromCharCode(65+k)}${j+1}"${typeof v==='number'?'':' t="inlineStr"'}>${typeof v==='number'?`<v>${v}</v>`:`<is><t xml:space="preserve">${xml(v)}</t></is>`}</c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;});
  return zipFiles(files);
}
