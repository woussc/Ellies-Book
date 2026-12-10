import {budgetCurrency, totals, round} from './model.mjs';
import {folioView, sections, sectionAmount, sectionLabel, parentId, sourceId} from './folio-model.mjs';
import {safeSpreadsheetText} from '../budget-domain.mjs';
import {exportCustomization} from './customization-model.mjs';

const cents=value=>Math.round(round(value)*100);
const xml=value=>Array.from(String(value??'')).filter(c=>c.charCodeAt(0)>=32||[9,10,13].includes(c.charCodeAt(0))).join('').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'})[c]);
export function folioSnapshot(budget, book={id:'example-book',name:'Example book'}, plan='Free') {
  const code=budgetCurrency(budget);
  const project=`project:${budget.id}`,root=`book:${book.id}`;
  const custom=local=>exportCustomization(budget,local,plan);
  const id=local=>`${project}/${custom(local)?.code?'custom:'+custom(local).code:local}`;
  const meta=local=>({...custom(local)?.code&&{code:custom(local).code},...custom(local)?.color&&{color:custom(local).color}});
  const nodes=[{id:root,parentId:'',kind:'Book',name:book.name},{id:project,parentId:root,kind:'Project',name:budget.name,startDate:budget.startDate||'',endDate:budget.endDate||'',period:budget.period,currency:code},{id:id('budget'),parentId:project,kind:'Budget',name:'Budget',...meta('budget')}];
  for(const c of budget.categories)nodes.push({id:id(parentId(c.id)),parentId:id('budget'),kind:'Category',name:c.name,...meta(parentId(c.id)),code:c.glCode||'',owner:c.owner||''});
  for(const owner of ['budget',...budget.categories.map(c=>c.id)])for(const section of sections(budget,owner)){const local=sourceId(owner,section);nodes.push({id:id(local),parentId:id(parentId(owner)),kind:'Section',name:sectionLabel(section),...meta(local)});}
  const entries=budget.expenses.map(e=>({id:`${project}/entry:${e.id}`,projectId:project,categoryId:id(parentId(e.categoryId)),description:e.description,payee:e.payee||'',stage:e.status,amountCents:cents(e.amount),currency:code,date:e.date,note:e.notes||''}));
  const relationships=nodes.filter(n=>n.parentId).map(n=>({fromId:n.parentId,toId:n.id,type:'owns'}));
  for(const e of budget.expenses){const entryId=`${project}/entry:${e.id}`;relationships.push({fromId:id(parentId(e.categoryId)),toId:entryId,type:'owns'});for(const owner of ['budget',e.categoryId])for(const section of sections(budget,owner))if(section===e.status||['entries','spending'].includes(section)&&!(section==='spending'&&e.status==='planned'))relationships.push({fromId:id(sourceId(owner,section)),toId:entryId,type:'references-record'});}
  const t=totals(budget);
  const totalsRows=[{nodeId:id('budget'),metric:'Approved',valueCents:budget.budgetSet===false?'':cents(budget.total),currency:code},...['planned','committed','paid','left'].map(s=>({nodeId:id('budget'),metric:sectionLabel(s),valueCents:s==='left'&&budget.budgetSet===false?'':cents(sectionAmount(budget,'budget',s)),currency:code})),{nodeId:id('budget'),metric:'Forecast spend',valueCents:cents(t.forecast),currency:code}];
  for(const c of budget.categories){totalsRows.push({nodeId:id(parentId(c.id)),metric:'Allocation',valueCents:cents(c.amount),currency:code});for(const s of ['planned','committed','paid','left'])totalsRows.push({nodeId:id(parentId(c.id)),metric:sectionLabel(s),valueCents:cents(sectionAmount(budget,c.id,s)),currency:code});}
  const windows=folioView(budget).windows.filter(w=>nodes.some(n=>n.id===id(w.sourceNodeId))).map((w,order)=>({sourceNodeId:id(w.sourceNodeId),parentId:id(w.parentId),order,webSpan:w.webSpan}));
  return {Nodes:nodes,Entries:entries,Relationships:relationships,Totals:totalsRows,Windows:windows};
}
const headers={Nodes:['id','parentId','kind','name','code','owner','startDate','endDate','period','currency'],Entries:['id','projectId','categoryId','description','payee','stage','amountCents','currency','date','note'],Relationships:['fromId','toId','type'],Totals:['nodeId','metric','valueCents','currency'],Windows:['sourceNodeId','parentId','order','webSpan']};
const columns=(snapshot,name)=>name==='Nodes'&&snapshot.Nodes.some(node=>node.color)?[...headers.Nodes,'color']:headers[name];
export function folioMarkdown(snapshot) {
  const {Nodes:nodes,Entries:entries,Relationships:relationships,Totals:total,Windows:windows}=snapshot;
  const book=nodes.find(n=>n.kind==='Book');
  const code=nodes.find(n=>n.kind==='Project')?.currency||'USD';
  const lines=['# '+book.name,`ID: ${book.id}`,`Parent: ${book.parentId||'none'}`,'',`Currency: ${code}. Integer cents are authoritative. Entries are stored once; references are not extra spending.`,''];
  const metadata={period:'Period',startDate:'Start date',endDate:'End date',currency:'Currency',code:'Code',color:'Color',owner:'Owner'};
  function node(n,depth){
    lines.push(`${'#'.repeat(depth)} ${n.name}`,`ID: ${n.id}`,`Parent: ${n.parentId||'none'}`);
    for(const [key,label] of Object.entries(metadata))if(n[key]!==undefined&&n[key]!=='')lines.push(`${label}: ${n[key]}`);
    lines.push('');
    if(n.kind==='Budget'||n.kind==='Category')for(const t of total.filter(t=>t.nodeId===n.id))lines.push(`${t.metric}: ${t.valueCents===''?'Not set':(t.valueCents/100).toFixed(2)+' '+code}`);
    if(n.kind==='Category')for(const e of entries.filter(e=>e.categoryId===n.id))lines.push(`- ${e.description} · ${(e.amountCents/100).toFixed(2)} ${e.currency} · ${e.stage} · ${e.date}`,`  ID: ${e.id}`,`  Parent: ${e.categoryId}`,e.payee?`  Payee: ${e.payee}`:'',e.note?`\n  Entry note:\n${e.note.split('\n').map(l=>'  '+l).join('\n')}`:'');
    for(const child of nodes.filter(x=>x.parentId===n.id))node(child,Math.min(6,depth+1));
  }
  for(const n of nodes.filter(n=>n.kind==='Project'))node(n,2);
  const cell=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('|','\\|').replace(/\r?\n/g,'<br>');
  lines.push('\n## Relationships (IDs, not extra entries)','| From | To | Type |','| --- | --- | --- |',...relationships.map(r=>`| ${cell(r.fromId)} | ${cell(r.toId)} | ${cell(r.type)} |`));
  lines.push('\n## Open cards (view references only)',...windows.map(w=>`- ${w.sourceNodeId} · parent ${w.parentId} · order ${w.order} · span ${w.webSpan}`));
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
export function folioTables(snapshot){return zipFiles(Object.fromEntries(Object.entries(snapshot).map(([name,rows])=>[name+'.csv',folioCsv(rows,columns(snapshot,name))])));}
export function folioWorkbook(snapshot){
  const names=Object.keys(headers),files={};
  files['[Content_Types].xml']=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  files['_rels/.rels']='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']=`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name,i)=>`<sheet name="${name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels']=`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`;
  names.forEach((name,i)=>{const keys=columns(snapshot,name),rows=[keys,...snapshot[name].map(r=>keys.map(k=>r[k]??''))];files[`xl/worksheets/sheet${i+1}.xml`]=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((row,j)=>`<row r="${j+1}">${row.map((v,k)=>`<c r="${String.fromCharCode(65+k)}${j+1}"${typeof v==='number'?'':' t="inlineStr"'}>${typeof v==='number'?`<v>${v}</v>`:`<is><t xml:space="preserve">${xml(v)}</t></is>`}</c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;});return zipFiles(files);
}
