"use client";

import {useEffect,useRef,useState,type ReactNode,type PointerEvent,type SetStateAction} from 'react';
import {money,totals,type Budget,type Expense} from './model.mjs';
import {changeFolio,folioView,folioCategories,sections,sectionLabel,sectionEntries,sectionAmount,sourceId,type FolioAction} from './folio-model.mjs';
import {folioSnapshot,folioMarkdown,folioTables,folioWorkbook} from './folio-export.mjs';
import {saveFile} from './platform';
import {displayDate} from './repeat-entry';
import './folio-board.css';
import FolioCanvas from './folio-canvas';

function Glyph({kind}:{kind:'out'|'back'|'arrange'|'size'|'download'|'close'|'add'}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={{out:'M9 5H5v14h14v-4M13 3h8v8M21 3 11 13',back:'M19 12H5m6-6-6 6 6 6',arrange:'M5 7h14M5 12h14M5 17h14',size:'M4 9V4h5M20 15v5h-5M4 4l6 6m10 10-6-6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',close:'m6 6 12 12M6 18 18 6',add:'M5 12h14M12 5v14'}[kind]}/></svg>;
}
type Props={periodControls:ReactNode;tools:ReactNode;budget:Budget;book:{id:string;name:string};setBudget:(next:SetStateAction<Budget>)=>boolean;onDetail:(id:string)=>void;onPlan:()=>void;onSpend:(id?:string)=>void;onBooks:()=>void;onExpense:(entry:Expense)=>void};
export default function FolioBoard({budget,book,setBudget,onDetail,onPlan,onSpend,onBooks,periodControls,tools}:Props){
  const [editingLayout,setEditingLayout]=useState(false),[toolsOpen,setToolsOpen]=useState(false),[owner,setOwner]=useState<string|null>(null),[active,setActive]=useState<Record<string,string|null>>({}),[arranging,setArranging]=useState(false),[exporting,setExporting]=useState(false),[notice,setNotice]=useState('');
  const [page,setPage]=useState<Record<string,number>>({});
  const [ghost,setGhost]=useState<{x:number;y:number;text:string}|null>(null);
  const gesture=useRef<{x:number;y:number;owner:string;section:string;cancelled?:boolean;moved?:boolean}|null>(null),ignoreClick=useRef(false);
  const root=useRef<HTMLDivElement>(null),focusTarget=useRef<string|null>(null);
  const view=folioView(budget),categories=folioCategories(budget),t=totals(budget);
  useEffect(()=>{function cancel(e:KeyboardEvent){if(e.key==='Escape'&&gesture.current){gesture.current.cancelled=true;ignoreClick.current=true;setGhost(null);}}document.addEventListener('keydown',cancel);return()=>document.removeEventListener('keydown',cancel);},[]);
  useEffect(()=>{const target=focusTarget.current;if(!target)return;const el=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-source-id]')??[]).find(el=>el.dataset.sourceId===target);el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'});focusTarget.current=null;},[view,owner]);
  function save(action:FolioAction){const ok=setBudget(b=>changeFolio(b,action));setNotice(ok?'Layout saved. Money is unchanged.':'Layout is only on this page. Download a backup before leaving.');}
  function open(next:string|null){setOwner(next);setArranging(false);setNotice('');}
  function parentName(id:string){return id==='budget'?'Budget':categories.find(c=>c.id===id)?.name??'Category';}
  function focusWindow(id:string,section:string){const target=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-source-id]')??[]).find(el=>el.dataset.sourceId===sourceId(id,section));target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest'});}
  function lift(id:string,section:string){setActive(a=>({...a,[id]:null}));if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){if(owner!==id){focusTarget.current=sourceId(id,section);setOwner(id);}else focusWindow(id,section);return;}focusTarget.current=sourceId(id,section);save({type:'lift',owner:id,section});setOwner(id);}
  function showSection(id:string,section:string){if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){setActive(a=>({...a,[id]:null}));focusWindow(id,section);}else setActive(a=>({...a,[id]:a[id]===section?null:section}));}
  function start(e:PointerEvent<HTMLButtonElement>,id:string,section:string){if(e.button!==0)return;ignoreClick.current=false;gesture.current={x:e.clientX,y:e.clientY,owner:id,section};e.currentTarget.setPointerCapture(e.pointerId);}
  function move(e:PointerEvent<HTMLButtonElement>){const g=gesture.current;if(!g||g.cancelled)return;if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)g.moved=true;if(g.moved)setGhost({x:Math.min(e.clientX+12,window.innerWidth-220),y:e.clientY+12,text:`${sectionLabel(g.section)} · from ${parentName(g.owner)}`});}
  function release(){const g=gesture.current;gesture.current=null;setGhost(null);if(g?.moved&&!g.cancelled){ignoreClick.current=true;lift(g.owner,g.section);}}
  function entryRows(id:string,section:string){const all=sectionEntries(budget,id,section),offset=Math.min(page[id+section]??0,Math.max(0,Math.ceil(all.length/4)-1))*4;return <div className="folio-records">
    {all.slice(offset,offset+4).map(e=><button className="folio-record outline-button" key={e.id} onClick={()=>onDetail('entry:'+e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small>{e.status[0].toUpperCase()+e.status.slice(1)} · {displayDate(e.date)}{e.notes?' · Attached note':''}</small></button>)}
    {!all.length&&<p>No entries here yet.</p>}
    {all.length>4&&<div className="folio-pagination"><p>{offset+1}–{Math.min(offset+4,all.length)} of {all.length} entries</p><div><button className="outline-button" disabled={!offset} onClick={()=>setPage(p=>({...p,[id+section]:offset/4-1}))}>Previous 4</button><button className="outline-button" disabled={offset+4>=all.length} onClick={()=>setPage(p=>({...p,[id+section]:offset/4+1}))}>Next 4</button></div></div>}
    <button className="outline-button" onClick={()=>onSpend(id==='budget'?undefined:id)}>Add entry{ id==='budget'?'':` in ${parentName(id)}`}</button>
  </div>;}
  function breakdown(id:string,section:string){return section==='left'?<div className="folio-breakdown"><p>Room left = Approved − Paid − open Committed.</p><dl>{[['Approved',budget.total],['Paid',t.spent],['Committed',t.committed]].map(([label,amount])=><div key={label}><dt>{label}</dt><dd className="money">{label==='Approved'&&budget.budgetSet===false?'Not set':money(Number(amount))}</dd></div>)}</dl><p>Planned estimates do not reduce Room left. Forecast spend includes Planned.</p></div>:entryRows(id,section);}
  function tile(id:string,section:string,index:number){const amount=sectionAmount(budget,id,section),rows=sectionEntries(budget,id,section),expanded=active[id]===section,unbudgeted=section==='left'&&budget.budgetSet===false,order=sections(budget,id),fullWidth=(s:string)=>s==='entries'||id==='budget'&&['left','paid'].includes(s),runStart=order.slice(0,index).map(fullWidth).lastIndexOf(true)+1,next=order.findIndex((s,i)=>i>index&&fullWidth(s)),end=next<0?order.length:next,full=fullWidth(section)||(end-runStart)%2===1&&index===runStart;
    return <article className={`folio-tile ${section==='left'||section==='spending'?'major':''} ${section==='entries'?'entries-tile':''} ${expanded?'active':''}`} data-section={section} style={{gridColumn:full?'1 / -1':'span 1'}} key={section}>
      <span className="folio-tile-label">{section==='left'&&!unbudgeted&&amount<0?'Over by':sectionLabel(section)}</span>
      <button className="folio-icon folio-lift" aria-label={`Pull out ${sectionLabel(section)} from ${parentName(id)}`} onPointerDown={e=>start(e,id,section)} onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{gesture.current=null;setGhost(null);ignoreClick.current=true;}} onLostPointerCapture={()=>{gesture.current=null;setGhost(null);}} onClick={e=>{if(ignoreClick.current&&e.detail>0){ignoreClick.current=false;return;}ignoreClick.current=false;lift(id,section);}}><Glyph kind="out"/></button>
      <button className="folio-tile-read" aria-expanded={expanded} onClick={()=>showSection(id,section)}>
        <strong className={section==='entries'?'':'money'}>{unbudgeted?'Not set':section==='entries'?`${amount} ${amount===1?'entry':'entries'}`:money(section==='left'?Math.abs(amount):amount)}</strong>
        {!['left','entries'].includes(section)&&<span className="folio-tile-count">{rows.length} {rows.length===1?'entry':'entries'}</span>}
        <span className="folio-tile-preview">{section==='left'?'After Paid and open Committed':rows.length?rows.slice(0,2).map(e=><span key={e.id}>{e.description}{section==='entries'?` · ${money(e.amount)}`:''}</span>):'No entries yet'}</span>
      </button>
      {arranging&&<div className="folio-tile-order"><button className="outline-button" disabled={index===0} onClick={()=>save({type:'order',owner:id,id:section,direction:-1})}>Earlier</button><button className="outline-button" disabled={index===sections(budget,id).length-1} onClick={()=>save({type:'order',owner:id,id:section,direction:1})}>Later</button></div>}
    </article>;}
  function overviewTiles(id:string,width:number){
    const order=sections(budget,id).filter(s=>['spending','planned','paid','entries'].includes(s)),compact=width<320,longest=Math.max(...order.filter(s=>s!=='entries').map(s=>money(sectionAmount(budget,id,s)).length)),columns=width-34>=2*Math.max(148,longest*(compact?8.5:11)+24)+8?2:1;
    return <div className={`folio-overview-tiles ${compact?'compact':''}`} style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`}}>
      {order.map(section=>{const amount=sectionAmount(budget,id,section);return <button key={section} className={`folio-overview-tile ${section==='spending'?'major':''}`} data-section={section} disabled={editingLayout} aria-label={`Pull out ${sectionLabel(section)} from ${parentName(id)}`} onPointerDown={e=>start(e,id,section)} onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{gesture.current=null;setGhost(null);ignoreClick.current=true;}} onLostPointerCapture={()=>{gesture.current=null;setGhost(null);}} onClick={e=>{if(ignoreClick.current&&e.detail>0){ignoreClick.current=false;return;}ignoreClick.current=false;lift(id,section);}}>
        <span>{sectionLabel(section)}</span><Glyph kind="out"/>
        <strong className={section==='entries'?'':'money'}>{section==='entries'?`${amount} ${amount===1?'entry':'entries'}`:money(amount)}</strong>
      </button>;})}
    </div>;
  }
  function workspace(id:string){const windows=view.windows.filter(w=>w.owner===id),selected=windows.some(w=>w.section===active[id])?null:active[id];return <><div className="folio-workspace-head"><button className="outline-button" onClick={()=>open(null)}><Glyph kind="back"/>Back to project</button><div><h1>{budget.name}</h1><p>{parentName(id)} · {id==='budget'?'project-wide Budget':'project-specific category'} · USD</p></div></div><div className="folio-workspace">
    <section className={`folio-parent ${id==='budget'?'budget-parent':'category-parent'}`} aria-label={`${parentName(id)} smart stack`}>
      <header><div><h2>{parentName(id)}</h2><p>{id==='budget'?'Whole project':'Project category'} · USD</p></div><button className="folio-icon outline-button" aria-label={`Arrange ${parentName(id)} sections`} aria-pressed={arranging} onClick={()=>setArranging(!arranging)}><Glyph kind="arrange"/></button></header>
      <p className="folio-approved">{id==='budget'?'Approved':'Allocation'} <span className="money">{id==='budget'?(budget.budgetSet===false?'Not set yet':money(budget.total)):money(categories.find(c=>c.id===id)?.amount??0)}</span></p>
      <div className="folio-tiles">{sections(budget,id).map((s,i)=>tile(id,s,i))}</div>
      {selected&&<section className="folio-selected" aria-label={`${sectionLabel(selected)} breakdown`}><header><h3>{sectionLabel(selected)} · breakdown</h3><button className="folio-icon outline-button" aria-label={`Hide ${sectionLabel(selected)} breakdown`} onClick={()=>setActive(a=>({...a,[id]:null}))}><Glyph kind="close"/></button></header>{breakdown(id,selected)}</section>}
      {id==='budget'?<aside className="folio-relationship" aria-label="Budget relationship guide"><p>Planned → Committed → Paid</p><p>Estimates can become bills, then payments. Paid replaces its matching commitment; it never counts twice.</p><p>Room left = Approved − Paid − open Committed.</p><button className="outline-button" onClick={()=>onDetail('budget')}>Budget details & settings</button></aside>:<button className="outline-button folio-allocation" onClick={()=>onDetail('category:'+id)}>Category details</button>}
    </section>
    {windows.map((w,i)=><article className="folio-window" style={{gridColumn:`span ${w.webSpan}`}} key={w.sourceNodeId} tabIndex={-1} data-source-id={w.sourceNodeId}>
      <nav className="folio-parent-path" aria-label="Card parent"><span>{book.name.replace(/ \(restored\)$/,'')}</span><span aria-hidden="true">›</span><span>{budget.name}</span><span aria-hidden="true">›</span><button className="folio-parent-link" onClick={()=>{root.current?.querySelector('.folio-parent')?.scrollIntoView({block:'start'});}}>{parentName(id)}</button><span aria-hidden="true">›</span><span>{sectionLabel(w.section)}</span></nav>
      <header><h2>{sectionLabel(w.section)}</h2><div><button className="folio-icon outline-button" aria-label={`${w.webSpan===6?'Narrow':'Widen'} ${sectionLabel(w.section)} card`} onClick={()=>save({type:'size',id:w.sourceNodeId})}><Glyph kind="size"/></button><button className="folio-icon outline-button" aria-label={`Return ${sectionLabel(w.section)} to ${parentName(id)}`} onClick={()=>{setActive(a=>({...a,[id]:w.section}));save({type:'return',id:w.sourceNodeId});}}><Glyph kind="back"/></button></div></header>
      {w.section!=='entries'&&<strong className="folio-window-total money">{w.section==='left'&&budget.budgetSet===false?'Not set':money(sectionAmount(budget,id,w.section))}</strong>}
      {breakdown(id,w.section)}{windows.length>1&&<div className="folio-window-order"><button className="outline-button" disabled={i===0} onClick={()=>save({type:'order',id:w.sourceNodeId,direction:-1})}>Move earlier</button><button className="outline-button" disabled={i===windows.length-1} onClick={()=>save({type:'order',id:w.sourceNodeId,direction:1})}>Move later</button></div>}
    </article>)}
  </div></>;}
  async function download(format:'md'|'zip'|'xlsx'){try{const snapshot=folioSnapshot(budget,book),content=format==='md'?folioMarkdown(snapshot):format==='zip'?folioTables(snapshot):folioWorkbook(snapshot);await saveFile(content,`Fennuma-${budget.id}.${format}`,format==='md'?'text/markdown':format==='zip'?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');setNotice('Export ready. Saved entries only; unsaved drafts are not included.');}catch(e){if(!(e instanceof Error&&e.name==='AbortError'))setNotice('Export failed. Your records are unchanged. Please try again.');}}
  return <div className="folio-board" ref={root}>
    <div className="folio-scope-bar"><nav className="folio-breadcrumb" aria-label="Project hierarchy"><button className="outline-button" onClick={onBooks}>Books</button><span>› {book.name.replace(/ \(restored\)$/,'')}</span></nav><div className="folio-scope-actions"><button className="outline-button" aria-label="Export current project" aria-expanded={exporting} onClick={()=>setExporting(!exporting)}><Glyph kind="download"/>Export</button><button className="outline-button" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>More</button></div></div>
    {toolsOpen&&<div className="folio-project-tools" role="group" aria-label="Project tools"><button className="outline-button" aria-label="Open budget details" onClick={()=>onDetail('budget')}>Budget details</button>{tools}</div>}
    {exporting&&<section className="folio-export" aria-label="Live project export"><h2>Export this project</h2><p>Current saved entries, entry notes and parent relationships. Layout cards are references, never extra spending. Receipt photos are in Backup, not these exports.</p><div>{(['md','zip','xlsx'] as const).map((f,i)=><button className="outline-button" key={f} onClick={()=>void download(f)}>{['Markdown','Tables (CSV ZIP)','Excel (.xlsx)'][i]}</button>)}</div></section>}
    {owner?workspace(owner):<>
      <div className="folio-project-heading"><div><h1>{budget.name}</h1><p>{budget.startDate&&budget.endDate?`${displayDate(budget.startDate)} – ${displayDate(budget.endDate)}`:budget.period} · USD</p></div><div className="folio-project-actions"><button className="outline-button" aria-pressed={editingLayout} onClick={()=>setEditingLayout(!editingLayout)}><Glyph kind="arrange"/><span className="folio-action-label">{editingLayout?'Finish editing layout':'Edit layout'}</span></button><button className="outline-button" onClick={()=>onSpend()}><Glyph kind="add"/><span className="folio-action-label">Add entry</span></button></div></div>
      <div className="folio-project-period">{periodControls}</div>
      <FolioCanvas editing={editingLayout} budget={budget} setBudget={setBudget} onOpen={open} renderCategory={overviewTiles}/>
      {!categories.length&&<button className="outline-button" onClick={onPlan}>Add category allocations</button>}
      {!!view.windows.length&&<nav className="folio-open-cards" aria-label="Open cards"><h3>Open cards</h3>{view.windows.filter(w=>w.owner==='budget'||categories.some(c=>c.id===w.owner)).map(w=><button className="outline-button" key={w.sourceNodeId} onClick={()=>{focusTarget.current=w.sourceNodeId;open(w.owner);}}>{parentName(w.owner)} · {sectionLabel(w.section)}</button>)}</nav>}
    </>}
    <p className="folio-notice" role="status">{notice}</p>
    {ghost&&<div className="folio-drag-ghost" style={{left:ghost.x,top:ghost.y}}>{ghost.text}</div>}
  </div>;
}
