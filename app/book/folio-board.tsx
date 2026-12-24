"use client";

import {useEffect,useRef,useState,type ReactNode,type PointerEvent,type SetStateAction} from 'react';
import {money,totals,type Budget,type Expense} from './model.mjs';
import {changeFolio,folioView,folioCategories,sections,sectionLabel,sectionEntries,sectionAmount,sectionAdd,parentId,sourceId,categoryOverage,type FolioAction} from './folio-model.mjs';
import type {Plan} from './library-model.mjs';
import {displayDate} from './repeat-entry';
import './folio-board.css';
import FolioCanvas, {cardTint} from './folio-canvas';
import BoardGrid, {type BoardIncome} from './board-cards';
import BoardHero from './board-hero';
import BoardToolsMenu from './board-tools-menu';
import {SignalChart,SignalIcon,SignalStage,SignalWarning} from './signal-display';
import {categoryKind} from './signal-model.mjs';
import {EntrySource} from './board-provenance';
import type {EntryProvenance} from './provenance-model.mjs';

function Glyph({kind}:{kind:'out'|'back'|'arrange'|'size'|'download'|'close'|'add'}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={{out:'M6 18 18 6M6 6h12v12',back:'M19 12H5m6-6-6 6 6 6',arrange:'m4 17 12-12 4 4L8 21H4ZM14 7l4 4',size:'M4 9V4h5M20 15v5h-5M4 4l6 6m10 10-6-6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',close:'m6 6 12 12M6 18 18 6',add:'M5 12h14M12 5v14'}[kind]}/></svg>;
}
type Props={heading:ReactNode;boardActions?:ReactNode;editingLayout:boolean;onEditingLayout:(editing:boolean)=>void;checkIns?:ReactNode;askYourAi?:ReactNode;backupNudge?:ReactNode;income:BoardIncome;recordFor:(entry:Expense)=>EntryProvenance|null;onPayPart:(entry:Expense)=>void;budget:Budget;plan:Plan;book:{id:string;name:string};setBudget:(next:SetStateAction<Budget>)=>boolean;onDetail:(id:string)=>void;onPlan:()=>void;onSpend:(id?:string)=>void;onPlanEntry:(status:'planned'|'committed', categoryId?:string)=>void;onEntries:()=>void;onExpense:(entry:Expense)=>void};
export default function FolioBoard({budget,plan,book,setBudget,onDetail,onPlan,onSpend,onPlanEntry,onEntries,onExpense,heading,boardActions,editingLayout,onEditingLayout,checkIns,askYourAi,backupNudge,income,recordFor,onPayPart}:Props){
  const [owner,setOwner]=useState<string|null>(null),[active,setActive]=useState<Record<string,string|null>>({}),[arranging,setArranging]=useState(false),[notice,setNotice]=useState('');
  const [page,setPage]=useState<Record<string,number>>({});
  const [ghost,setGhost]=useState<{x:number;y:number;text:string}|null>(null);
  const gesture=useRef<{x:number;y:number;owner:string;section:string;cancelled?:boolean;moved?:boolean}|null>(null),ignoreClick=useRef(false);
  const root=useRef<HTMLDivElement>(null),focusTarget=useRef<string|null>(null),returnToPlanned=useRef(false);
  const view=folioView(budget),categories=folioCategories(budget),t=totals(budget);
  const recentPaid=budget.expenses.filter(entry=>entry.status==="paid").slice().sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,5);
  const custom = plan === 'Pro' ? budget.customization : undefined;
  const tint = (id:string) => cardTint(custom?.[id]?.color);
  useEffect(()=>{function cancel(e:KeyboardEvent){if(e.key==='Escape'&&gesture.current){gesture.current.cancelled=true;ignoreClick.current=true;setGhost(null);}}document.addEventListener('keydown',cancel);return()=>document.removeEventListener('keydown',cancel);},[]);
  function focusBoardTarget(target:string){
    const el=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-source-id],[data-folio-content]')??[]).find(el=>el.dataset.sourceId===target||el.dataset.folioContent===target);
    if(!el)return false;
    const focusable=el.dataset.folioContent?el.querySelector<HTMLElement>('button')??el:el;
    focusable.focus({preventScroll:true});
    el.scrollIntoView({block:'center'});
    focusTarget.current=null;
    return true;
  }
  useEffect(()=>{
    function openLinkedCard(id:string){
      if(id==='budget/overview'){
        focusTarget.current='budget';
        setOwner(null);
        setTimeout(()=>focusBoardTarget('budget'),50);
        return;
      }
      const target=view.windows.find(w=>w.sourceNodeId===id);
      if(target){
        focusTarget.current=id;
        if(owner===target.owner)setTimeout(()=>focusWindow(target.owner,target.section),0);
        setOwner(target.owner);
        return;
      }
      const marker='/section:',separator=id.lastIndexOf(marker),parent=separator>0?id.slice(0,separator):'',section=separator>0?id.slice(separator+marker.length):'',ownerId=parent==='budget'?'budget':parent.startsWith('category:')?parent.slice('category:'.length):'';
      if(!ownerId||!sections(budget,ownerId).includes(section))return;
      focusTarget.current=`${id}:breakdown`;
      setActive(a=>({...a,[ownerId]:section}));
      setOwner(ownerId);
    }
    function hear(event:Event){
      const id=(event as CustomEvent<string>).detail,pendingWindow=window as typeof window&{fenuPendingCard?:string};
      if(pendingWindow.fenuPendingCard===id)delete pendingWindow.fenuPendingCard;
      openLinkedCard(id);
    }
    window.addEventListener('fenu:open-card',hear);
    const pending=(window as typeof window&{fenuPendingCard?:string}).fenuPendingCard;
    if(pending){delete (window as typeof window&{fenuPendingCard?:string}).fenuPendingCard;openLinkedCard(pending);}
    return()=>window.removeEventListener('fenu:open-card',hear);
  },[view,owner,budget]);
  useEffect(()=>{
    const target=focusTarget.current;
    if(!target)return;
    const frame=requestAnimationFrame(()=>{
      focusBoardTarget(target);
    });
    return()=>cancelAnimationFrame(frame);
  },[view,owner,active]);
  if(owner && owner!=='budget' && !categories.some(c=>c.id===owner)){setOwner(null);setArranging(false);setNotice('');}

  function save(action:FolioAction){const ok=setBudget(b=>changeFolio(b,action));setNotice(ok?'Layout saved. Money is unchanged.':'Layout is only on this page. Download a backup before leaving.');}
  function open(next:string|null){if(next===null&&returnToPlanned.current){focusTarget.current=sourceId('budget','planned')+':source';returnToPlanned.current=false;}setOwner(next);setArranging(false);setNotice('');}
  function openPlanned(){const source=sourceId('budget','planned'),lifted=view.windows.some(w=>w.sourceNodeId===source);returnToPlanned.current=true;setActive(a=>({...a,budget:lifted?null:'planned'}));focusTarget.current=source+(lifted?'':':breakdown');open('budget');}
  function parentName(id:string){return id==='budget'?'Budget':categories.find(c=>c.id===id)?.name??'Category';}
  function overBudget(section:string){return section==='left'&&budget.budgetSet!==false&&t.left<0;}
  function cardLabel(section:string){return overBudget(section)?'Over by':sectionLabel(section);}
  function cardAmount(id:string,section:string){return overBudget(section)?-t.left:sectionAmount(budget,id,section);}
  function overState(id:string){const over=categoryOverage(budget,id);return over>0?<SignalWarning amount={over}/>:null;}
  function focusWindow(id:string,section:string){const target=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-source-id]')??[]).find(el=>el.dataset.sourceId===sourceId(id,section));target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});}
  function lift(id:string,section:string){setActive(a=>({...a,[id]:null}));if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){focusWindow(id,section);return;}focusTarget.current=sourceId(id,section);save({type:'lift',owner:id,section});setOwner(id);}
  function showSection(id:string,section:string){if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){setActive(a=>({...a,[id]:null}));focusWindow(id,section);}else setActive(a=>({...a,[id]:a[id]===section?null:section}));}
  function start(e:PointerEvent<HTMLButtonElement>,id:string,section:string){if(e.button!==0)return;ignoreClick.current=false;gesture.current={x:e.clientX,y:e.clientY,owner:id,section};e.currentTarget.setPointerCapture(e.pointerId);}
  function move(e:PointerEvent<HTMLButtonElement>){const g=gesture.current;if(!g||g.cancelled)return;if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)g.moved=true;if(g.moved)setGhost({x:Math.min(e.clientX+12,window.innerWidth-220),y:e.clientY+12,text:`${sectionLabel(g.section)} · from ${parentName(g.owner)}`});}
  function release(){const g=gesture.current;gesture.current=null;setGhost(null);if(g?.moved&&!g.cancelled){ignoreClick.current=true;lift(g.owner,g.section);}}
  function entryRows(id:string,section:string){const all=sectionEntries(budget,id,section),offset=Math.min(page[id+section]??0,Math.max(0,Math.ceil(all.length/4)-1))*4,categoryId=id==='budget'?undefined:id,action=sectionAdd(section,categoryId??''),addLabel=action?.label??`Add entry${id==='budget'?'':` in ${parentName(id)}`}`;return <div className="folio-records">
    {all.slice(offset,offset+4).map(e=><div className="board-row-actions" key={e.id}><button className="folio-record outline-button" onClick={()=>onDetail('entry:'+e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small>{id==='budget'&&<>{categories.find(c=>c.id===e.categoryId)?.name??'Uncategorised'} · </>}<SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Attached note':''}<EntrySource record={recordFor(e)} solo={budget.profile==='Just me'}/></small></button>{e.status!=='paid'&&<button type="button" className="outline-button" aria-label={`Pay part of ${e.description}`} onClick={()=>onPayPart(e)}>Pay part</button>}</div>)}
    {!all.length&&<p>No entries here yet.</p>}
    {all.length>4&&<div className="folio-pagination"><p>{offset+1}–{Math.min(offset+4,all.length)} of {all.length} entries</p><div><button className="outline-button" disabled={!offset} onClick={()=>setPage(p=>({...p,[id+section]:offset/4-1}))}>Previous 4</button><button className="outline-button" disabled={offset+4>=all.length} onClick={()=>setPage(p=>({...p,[id+section]:offset/4+1}))}>Next 4</button></div></div>}
    <button className="outline-button" onClick={()=>action?.mode==='form'?onPlanEntry(section==='committed'?'committed':'planned',categoryId):onSpend(categoryId)}>{addLabel}</button>
  </div>;}
  function breakdown(id:string,section:string){return section==='left'?<div className="folio-breakdown"><p>Left to spend = Approved − Paid − open Committed.</p><dl>{[['Approved',budget.total],['Paid',t.spent],['Committed',t.committed]].map(([label,amount])=><div key={label}><dt>{label}</dt><dd className="money">{label==='Approved'&&budget.budgetSet===false?'Not set':money(Number(amount))}</dd></div>)}</dl><p>Planned estimates do not reduce left to spend. Forecast spend includes Planned.</p></div>:entryRows(id,section);}
  function fullSections(id:string){const order=sections(budget,id),full=(s:string)=>s==='entries'||s==='spending'&&categoryOverage(budget,id)>0||id==='budget'&&['left','paid'].includes(s);return order.filter((s,index)=>{const start=order.slice(0,index).map(full).lastIndexOf(true)+1,next=order.findIndex((s,i)=>i>index&&full(s)),end=next<0?order.length:next;return full(s)||(end-start)%2===1&&index===start;});}
  function tile(id:string,section:string,index:number){const amount=cardAmount(id,section),rows=sectionEntries(budget,id,section),expanded=active[id]===section,lifted=view.windows.some(w=>w.sourceNodeId===sourceId(id,section)),unbudgeted=section==='left'&&budget.budgetSet===false,order=sections(budget,id),fullWidth=(s:string)=>s==='entries'||s==='spending'&&categoryOverage(budget,id)>0||id==='budget'&&['left','paid'].includes(s),runStart=order.slice(0,index).map(fullWidth).lastIndexOf(true)+1,next=order.findIndex((s,i)=>i>index&&fullWidth(s)),end=next<0?order.length:next,full=fullWidth(section)||(end-runStart)%2===1&&index===runStart,allocation=id==='budget'?budget.total:categories.find(c=>c.id===id)?.amount??0,stageRatio=allocation>0&&['planned','committed','paid'].includes(section)?amount/allocation:0;
    return <article className={`folio-tile ${section==='left'||section==='spending'?'major':''} ${section==='entries'?'entries-tile':''} ${expanded?'active':''}`} data-section={section} style={{...tint(sourceId(id,section)),gridColumn:full?'1 / -1':'span 1'}} key={section}>
      <span className={`folio-tile-label ${overBudget(section)?'folio-over-budget':''}`}>{overBudget(section)?<><SignalIcon kind="warning"/>Over by</>:['planned','committed','paid'].includes(section)?<SignalStage stage={section}/>:sectionLabel(section)}</span>
      <button className="folio-icon folio-lift" aria-label={`Pull out ${sectionLabel(section)} from ${parentName(id)}`} onPointerDown={e=>start(e,id,section)} onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{gesture.current=null;setGhost(null);ignoreClick.current=true;}} onLostPointerCapture={()=>{gesture.current=null;setGhost(null);}} onClick={()=>{if(ignoreClick.current){ignoreClick.current=false;return;}lift(id,section);}}><Glyph kind="out"/></button>
      <button className="folio-tile-read" aria-expanded={expanded} onClick={()=>showSection(id,section)}>
        <strong className={section==='entries'?'':overBudget(section)?'money folio-over-budget':'money'}>{unbudgeted?'Not set':section==='entries'?`${amount} ${amount===1?'entry':'entries'}`:money(amount)}</strong>
        {!['left','entries'].includes(section)&&<span className="folio-tile-count">{rows.length} {rows.length===1?'entry':'entries'}</span>}
        {section==='spending'&&overState(id)}
        <span className="folio-tile-preview">{section==='left'?'After Paid and open Committed':!rows.length?'No entries yet':section==='entries'?rows.slice(0,2).map(e=><span key={e.id}>{e.description} · {money(e.amount)}</span>):<span>{rows[0].description}{rows.length>1?` + ${rows.length-1} more`:''}</span>}</span>
        {rows.length>1&&<span className="folio-density-extra" aria-hidden="true">{rows.slice(1,3).map(e=><span key={e.id}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong></span>)}</span>}
        {stageRatio>0&&<span className="folio-density-meter" aria-hidden="true"><span style={{width:`${Math.min(100,Math.max(3,stageRatio*100))}%`}}/></span>}
        {stageRatio>0&&<span className="folio-density-note">{Math.round(stageRatio*100)}% of {id==='budget'?'approved budget':'allocation'}</span>}
        <span className="folio-tile-foot">{lifted?'Shown alongside':expanded?'Hide breakdown':'View breakdown'} <span aria-hidden="true">→</span></span>
      </button>
    </article>;}
  function workspaceSections(id:string){return id==='budget'?sections(budget,id):[];}
  function workspace(id:string){const windows=view.windows.filter(w=>w.owner===id),selected=windows.some(w=>w.section===active[id])?null:active[id],wideBudget=id==='budget'&&(!windows.length||!!selected),stackIds=workspaceSections(id),category=categories.find(c=>c.id===id),categoryTotals=id==='budget'?t:totals(budget,id);return <><div className="folio-workspace-head"><button className="outline-button" onClick={()=>open(null)}><Glyph kind="back"/>Back to project</button><div><h1>{parentName(id)}</h1><p>{budget.name} · {id==='budget'?'project-wide Budget':'project-specific category'} · USD</p></div></div><div className="folio-workspace">
    <section className={`folio-parent ${id==='budget'?'budget-parent':'category-parent signal-category-'+categoryKind(parentName(id))}${wideBudget?' folio-budget-wide':''}${wideBudget&&selected?' folio-budget-split':''}`} style={tint(parentId(id))} aria-label={`${parentName(id)} smart stack`}>
      <div className="folio-stack-summary">
      <header><div><h2><SignalIcon kind={id==='budget'?'budget':categoryKind(parentName(id))} size={20}/>{parentName(id)}</h2><p>{id==='budget'?'Whole project':'Project category'} · USD</p></div>{stackIds.length>0&&<button className="outline-button" aria-label={arranging?'Finish editing sections':`Arrange ${parentName(id)} sections`} aria-pressed={arranging} onClick={()=>{setActive(a=>({...a,[id]:null}));setArranging(!arranging);}}>{arranging?'Done':'Edit layout'}</button>}</header>
      {id==='budget'?<p className="folio-approved">Approved <span className="money">{budget.budgetSet===false?'Not set yet':money(budget.total)}</span></p>:<dl className="folio-category-summary"><div><dt>Allocation</dt><dd className="money">{money(category?.amount??0)}</dd></div><div><dt>Paid</dt><dd className="money">{money(categoryTotals.spent)}</dd></div><div><dt>Committed</dt><dd className="money">{money(categoryTotals.committed)}</dd></div><div><dt>{categoryTotals.left<0?'Over by':'Left to spend'}</dt><dd className={'money'+(categoryTotals.left<0?' negative':'')}>{money(Math.abs(categoryTotals.left))}</dd></div></dl>}
      {overState(id)}
      {stackIds.length>0&&<FolioCanvas key={id} budget={budget} setBudget={setBudget} onOpen={()=>{}} onEntry={()=>{}} editing={arranging} stack={{owner:id,ids:stackIds,fullWidth:fullSections(id),render:s=>tile(id,s,stackIds.indexOf(s))}}/>}
      {id!=='budget'&&<section className="folio-category-entries" aria-label={`${parentName(id)} entries`}><h3>Entries</h3>{entryRows(id,'entries')}</section>}
      </div>
      <div className="folio-stack-details">
      {selected&&<section className="folio-selected" data-source-id={sourceId(id,selected)+':breakdown'} tabIndex={-1} aria-label={`${cardLabel(selected)} breakdown`}><header><h3>{cardLabel(selected)} · breakdown</h3><button className="folio-icon outline-button" aria-label={`Hide ${cardLabel(selected)} breakdown`} onClick={()=>setActive(a=>({...a,[id]:null}))}><Glyph kind="close"/></button></header>{breakdown(id,selected)}</section>}
      {id==='budget'?<aside className="folio-relationship" aria-label="How budget figures relate"><h3>How the figures relate</h3><dl className="folio-stages">{[['Planned','Estimate'],['Committed','Still unpaid'],['Paid','Money spent']].map(([stage,definition])=><div key={stage}><dt>{stage}</dt><dd>{definition}</dd></div>)}</dl><p>Left to spend = Approved − Paid − open Committed.</p><p>Planned does not reduce left to spend. Paid replaces the matching commitment; it never counts twice.</p><button className="outline-button" onClick={()=>onDetail('budget')}>Budget details & settings</button></aside>:<button className="outline-button folio-allocation" onClick={()=>onDetail('category:'+id)}>Category details</button>}
      </div>
    </section>
    {windows.length>0&&<div className="folio-lifted-grid"><FolioCanvas key={id+':lifted'} budget={budget} setBudget={setBudget} onOpen={()=>{}} onEntry={()=>{}} editing={arranging} stack={{owner:id+':lifted',ids:windows.map(w=>w.sourceNodeId),fullWidth:windows.map(w=>w.sourceNodeId),spans:Object.fromEntries(windows.map(w=>[w.sourceNodeId,w.webSpan*2])),sources:Object.fromEntries(windows.map(w=>[w.sourceNodeId,{owner:id,section:w.section,name:`${parentName(id)} · ${sectionLabel(w.section)}`} ])),render:(source,display)=>{const w=windows.find(w=>w.sourceNodeId===source)!;return <article className="folio-window" style={tint(source)} tabIndex={-1} data-source-id={w.sourceNodeId}>
      <nav className="folio-parent-path" aria-label="Card parent"><span title={book.name}>{book.name.replace(/ \(restored\)$/,'')}</span><span aria-hidden="true">›</span><span title={budget.name}>{budget.name}</span><span aria-hidden="true">›</span><button className="folio-parent-link" title={parentName(id)} onClick={()=>{root.current?.querySelector('.folio-parent')?.scrollIntoView({block:'start'});}}>{parentName(id)}</button><span aria-hidden="true">›</span><span>{cardLabel(w.section)}</span></nav>
      <header><h2 className={overBudget(w.section)?'folio-over-budget':undefined}>{cardLabel(w.section)}</h2><button className="folio-icon outline-button" aria-label={`Return ${sectionLabel(w.section)} to ${parentName(id)}`} onClick={()=>{setActive(a=>({...a,[id]:w.section}));save({type:'return',id:w.sourceNodeId});}}><Glyph kind="back"/></button></header>
      {w.section!=='entries'&&<strong className={`folio-window-total money ${overBudget(w.section)?'folio-over-budget':''}`}>{w.section==='left'&&budget.budgetSet===false?'Not set':money(cardAmount(id,w.section))}</strong>}
      {w.section==='spending'&&overState(id)}
      <SignalChart budget={budget} owner={id} section={w.section} display={display}/>
      {breakdown(id,w.section)}
    </article>;}}}/></div>}
  </div></>;}
  return <div className="folio-board" ref={root}>
    {owner?workspace(owner):<>
      {heading}
      {editingLayout&&<button className="outline-button signal-edit" aria-pressed="true" onClick={()=>onEditingLayout(false)}><Glyph kind="arrange"/>Finish editing layout</button>}
      {!editingLayout && <BoardHero budget={budget} askYourAi={askYourAi}/>}
      {!editingLayout && backupNudge}
      {!editingLayout && <div className="board-categories-row">
        <h2>Categories</h2>
        <BoardToolsMenu>
          {checkIns}
          {boardActions}
        </BoardToolsMenu>
      </div>}
      <div className="check-in-canvas"><BoardGrid editing={editingLayout} budget={budget} customization={custom} setBudget={setBudget} income={income} onOpen={open} onPlanned={openPlanned} onEntries={onEntries} onQuickAdd={onSpend} onEntry={id=>onDetail("entry:"+id)}/></div>
      {!editingLayout && <section className="today-recent-spends" aria-labelledby="today-recent-spends-title">
        <div className="today-recent-spends-head">
          <h2 id="today-recent-spends-title">Recent spends</h2>
          <button type="button" className="text-button" onClick={onEntries}>See all in Insights</button>
        </div>
        {recentPaid.length ? recentPaid.map(entry=><button type="button" className="today-recent-spend" key={entry.id} onClick={()=>onExpense(entry)}>
          <span><strong>{entry.description}</strong><small>{categories.find(category=>category.id===entry.categoryId)?.name??"Uncategorised"} · {displayDate(entry.date)}</small></span>
          <strong className="money">{money(entry.amount)}</strong>
        </button>) : <p className="today-recent-empty">Paid spends you log will show up here.</p>}
      </section>}
      {!categories.length&&<button className="outline-button" onClick={onPlan}>Add category allocations</button>}
      {!!view.windows.length&&<nav className="folio-open-cards" aria-label="Open cards"><h3>Open cards</h3>{view.windows.filter(w=>w.owner==='budget'||categories.some(c=>c.id===w.owner)).map(w=><button className="outline-button" key={w.sourceNodeId} onClick={()=>{focusTarget.current=w.sourceNodeId;open(w.owner);}}>{parentName(w.owner)} · {sectionLabel(w.section)}</button>)}</nav>}
    </>}
    <p className="folio-notice" role="status">{notice}</p>
    {ghost&&<div className="folio-drag-ghost" style={{left:ghost.x,top:ghost.y}}>{ghost.text}</div>}
  </div>;
}
