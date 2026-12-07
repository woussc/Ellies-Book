"use client";

import {useEffect,useRef,useState,type ReactNode,type PointerEvent,type SetStateAction} from 'react';
import {budgetCurrency,compactPeriodLabel,daysRemaining,insidePeriod,money,totals,type Budget,type Expense} from './model.mjs';
import {budgetMonth,previousBudgetPeriod} from './carryover-model.mjs';
import {changeFolio,folioView,folioCategories,sections,sectionLabel,sectionEntries,sectionAmount,parentId,sourceId,categoryOverage,type FolioAction} from './folio-model.mjs';
import type {Plan} from './library-model.mjs';
import {displayDate} from './repeat-entry';
import './folio-board.css';
import FolioCanvas, {cardTint} from './folio-canvas';
import {SignalChart,SignalIcon,SignalStage,SignalWarning} from './signal-display';
import {AnimatedLeft,SpendDelta} from './quick-add-feedback';
import {categoryKind} from './signal-model.mjs';
import {nativeMcpStatus,nativeSystemAvailable} from './native-system';

function Glyph({kind}:{kind:'out'|'back'|'arrange'|'size'|'download'|'close'|'add'}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={{out:'M6 18 18 6M6 6h12v12',back:'M19 12H5m6-6-6 6 6 6',arrange:'m4 17 12-12 4 4L8 21H4ZM14 7l4 4',size:'M4 9V4h5M20 15v5h-5M4 4l6 6m10 10-6-6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',close:'m6 6 12 12M6 18 18 6',add:'M5 12h14M12 5v14'}[kind]}/></svg>;
}
type Props={periodControls:ReactNode;tools:ReactNode;budget:Budget;plan:Plan;book:{id:string;name:string};setBudget:(next:SetStateAction<Budget>)=>boolean;onDetail:(id:string)=>void;onPlan:()=>void;onSettings:()=>void;onStart:()=>void;onSpend:(id?:string)=>void;onBooks:()=>void;onEntries:()=>void;onProfile:()=>void;onExpense:(entry:Expense)=>void;onAskAi:()=>void};
export default function FolioBoard({budget,plan,book,setBudget,onDetail,onPlan,onSettings,onStart,onSpend,onBooks,onEntries,onProfile,onAskAi,periodControls,tools}:Props){
  const [editingLayout,setEditingLayout]=useState(false),[toolsOpen,setToolsOpen]=useState(false),[owner,setOwner]=useState<string|null>(null),[active,setActive]=useState<Record<string,string|null>>({}),[arranging,setArranging]=useState(false),[notice,setNotice]=useState('');
  const [page,setPage]=useState<Record<string,number>>({});
  const [aiDockOpen,setAiDockOpen]=useState(false),[aiMessage,setAiMessage]=useState(''),[mcpState,setMcpState]=useState<'web'|'ready'|'running'>('web'),[mcpPort,setMcpPort]=useState(0);
  const [ghost,setGhost]=useState<{x:number;y:number;text:string}|null>(null);
  const gesture=useRef<{x:number;y:number;owner:string;section:string;cancelled?:boolean;moved?:boolean}|null>(null),ignoreClick=useRef(false);
  const root=useRef<HTMLDivElement>(null),focusTarget=useRef<string|null>(null),returnToPlanned=useRef(false);
  const view=folioView(budget),categories=folioCategories(budget),t=totals(budget);
  const code = budgetCurrency(budget);
  const showMoney = (amount: number) => money(amount, code);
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
  useEffect(()=>{
    if(!aiDockOpen||!nativeSystemAvailable())return;
    let active=true;
    void nativeMcpStatus().then(status=>{if(!active)return;setMcpState(status?.running?'running':'ready');setMcpPort(status?.port??0);}).catch(()=>{if(active)setMcpState('ready');});
    return()=>{active=false;};
  },[aiDockOpen,budget.id]);
  if(owner && owner!=='budget' && !categories.some(c=>c.id===owner)){setOwner(null);setArranging(false);setNotice('');}

  function save(action:FolioAction){const ok=setBudget(b=>changeFolio(b,action));setNotice(ok?'Layout saved. Money is unchanged.':'Layout is only on this page. Download a backup before leaving.');}
  function open(next:string|null){if(next===null&&returnToPlanned.current){focusTarget.current=sourceId('budget','planned')+':source';returnToPlanned.current=false;}setOwner(next);setArranging(false);setNotice('');}
  function openPlanned(){const source=sourceId('budget','planned'),lifted=view.windows.some(w=>w.sourceNodeId===source);returnToPlanned.current=true;setActive(a=>({...a,budget:lifted?null:'planned'}));focusTarget.current=source+(lifted?'':':breakdown');open('budget');}
  function parentName(id:string){return id==='budget'?'Budget':categories.find(c=>c.id===id)?.name??'Category';}
  function overBudget(section:string){return section==='left'&&budget.budgetSet!==false&&t.left<0;}
  function cardLabel(section:string){return overBudget(section)?'Over by':sectionLabel(section);}
  function cardAmount(id:string,section:string){return overBudget(section)?-t.left:sectionAmount(budget,id,section);}
  function overState(id:string){const over=categoryOverage(budget,id);return over>0?<SignalWarning amount={over} currency={budgetCurrency(budget)}/>:null;}
  function focusWindow(id:string,section:string){const target=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-source-id]')??[]).find(el=>el.dataset.sourceId===sourceId(id,section));target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});}
  function lift(id:string,section:string){setActive(a=>({...a,[id]:null}));if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){focusWindow(id,section);return;}focusTarget.current=sourceId(id,section);save({type:'lift',owner:id,section});setOwner(id);}
  function showSection(id:string,section:string){if(view.windows.some(w=>w.sourceNodeId===sourceId(id,section))){setActive(a=>({...a,[id]:null}));focusWindow(id,section);}else setActive(a=>({...a,[id]:a[id]===section?null:section}));}
  function start(e:PointerEvent<HTMLButtonElement>,id:string,section:string){if(e.button!==0)return;ignoreClick.current=false;gesture.current={x:e.clientX,y:e.clientY,owner:id,section};e.currentTarget.setPointerCapture(e.pointerId);}
  function move(e:PointerEvent<HTMLButtonElement>){const g=gesture.current;if(!g||g.cancelled)return;if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)g.moved=true;if(g.moved)setGhost({x:Math.min(e.clientX+12,window.innerWidth-220),y:e.clientY+12,text:`${sectionLabel(g.section)} · from ${parentName(g.owner)}`});}
  function release(){const g=gesture.current;gesture.current=null;setGhost(null);if(g?.moved&&!g.cancelled){ignoreClick.current=true;lift(g.owner,g.section);}}
  function entryRows(id:string,section:string){const all=sectionEntries(budget,id,section),offset=Math.min(page[id+section]??0,Math.max(0,Math.ceil(all.length/4)-1))*4;return <div className="folio-records">
    {all.slice(offset,offset+4).map(e=><button className="folio-record outline-button" key={e.id} onClick={()=>onDetail('entry:'+e.id)}><span>{e.description}</span><strong className="money">{showMoney(e.amount)}</strong><small>{id==='budget'&&<>{categories.find(c=>c.id===e.categoryId)?.name??'Uncategorised'} · </>}<SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Attached note':''}</small></button>)}
    {!all.length&&<p>No entries here yet.</p>}
    {all.length>4&&<div className="folio-pagination"><p>{offset+1}–{Math.min(offset+4,all.length)} of {all.length} entries</p><div><button className="outline-button" disabled={!offset} onClick={()=>setPage(p=>({...p,[id+section]:offset/4-1}))}>Previous 4</button><button className="outline-button" disabled={offset+4>=all.length} onClick={()=>setPage(p=>({...p,[id+section]:offset/4+1}))}>Next 4</button></div></div>}
    <button className="outline-button" onClick={()=>onSpend(id==='budget'?undefined:id)}>Add entry{ id==='budget'?'':` in ${parentName(id)}`}</button>
  </div>;}
  function breakdown(id:string,section:string){return section==='left'?<div className="folio-breakdown"><p>Left to spend = Approved − Paid − open Committed.</p><dl>{[['Approved',budget.total],['Paid',t.spent],['Committed',t.committed]].map(([label,amount])=><div key={label}><dt>{label}</dt><dd className="money">{label==='Approved'&&budget.budgetSet===false?'Not set':showMoney(Number(amount))}</dd></div>)}</dl><p>Planned estimates do not reduce Left to spend. Forecast spend includes Planned.</p></div>:entryRows(id,section);}
  function fullSections(id:string){const order=sections(budget,id),full=(s:string)=>s==='entries'||s==='spending'&&categoryOverage(budget,id)>0||id==='budget'&&['left','paid'].includes(s);return order.filter((s,index)=>{const start=order.slice(0,index).map(full).lastIndexOf(true)+1,next=order.findIndex((s,i)=>i>index&&full(s)),end=next<0?order.length:next;return full(s)||(end-start)%2===1&&index===start;});}
  function tile(id:string,section:string,index:number){const amount=cardAmount(id,section),rows=sectionEntries(budget,id,section),expanded=active[id]===section,lifted=view.windows.some(w=>w.sourceNodeId===sourceId(id,section)),unbudgeted=section==='left'&&budget.budgetSet===false,order=sections(budget,id),fullWidth=(s:string)=>s==='entries'||s==='spending'&&categoryOverage(budget,id)>0||id==='budget'&&['left','paid'].includes(s),runStart=order.slice(0,index).map(fullWidth).lastIndexOf(true)+1,next=order.findIndex((s,i)=>i>index&&fullWidth(s)),end=next<0?order.length:next,full=fullWidth(section)||(end-runStart)%2===1&&index===runStart,allocation=id==='budget'?budget.total:categories.find(c=>c.id===id)?.amount??0,stageRatio=allocation>0&&['planned','committed','paid'].includes(section)?amount/allocation:0;
    return <article className={`folio-tile ${section==='left'||section==='spending'?'major':''} ${section==='entries'?'entries-tile':''} ${expanded?'active':''}`} data-section={section} style={{...tint(sourceId(id,section)),gridColumn:full?'1 / -1':'span 1'}} key={section}>
      <span className={`folio-tile-label ${overBudget(section)?'folio-over-budget':''}`}>{overBudget(section)?<><SignalIcon kind="warning"/>Over by</>:['planned','committed','paid'].includes(section)?<SignalStage stage={section}/>:sectionLabel(section)}</span>
      <button className="folio-icon folio-lift" aria-label={`Pull out ${sectionLabel(section)} from ${parentName(id)}`} onPointerDown={e=>start(e,id,section)} onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{gesture.current=null;setGhost(null);ignoreClick.current=true;}} onLostPointerCapture={()=>{gesture.current=null;setGhost(null);}} onClick={()=>{if(ignoreClick.current){ignoreClick.current=false;return;}lift(id,section);}}><Glyph kind="out"/></button>
      <button className="folio-tile-read" aria-expanded={expanded} onClick={()=>showSection(id,section)}>
        <strong className={section==='entries'?'':overBudget(section)?'money folio-over-budget':'money'}>{unbudgeted?'Not set':section==='entries'?`${amount} ${amount===1?'entry':'entries'}`:showMoney(amount)}</strong>
        {!['left','entries'].includes(section)&&<span className="folio-tile-count">{rows.length} {rows.length===1?'entry':'entries'}</span>}
        {section==='spending'&&overState(id)}
        <span className="folio-tile-preview">{section==='left'?'After Paid and open Committed':!rows.length?'No entries yet':section==='entries'?rows.slice(0,2).map(e=><span key={e.id}>{e.description} · {showMoney(e.amount)}</span>):<span>{rows[0].description}{rows.length>1?` + ${rows.length-1} more`:''}</span>}</span>
        {rows.length>1&&<span className="folio-density-extra" aria-hidden="true">{rows.slice(1,3).map(e=><span key={e.id}><span>{e.description}</span><strong className="money">{showMoney(e.amount)}</strong></span>)}</span>}
        {stageRatio>0&&<span className="folio-density-meter" aria-hidden="true"><span style={{width:`${Math.min(100,Math.max(3,stageRatio*100))}%`}}/></span>}
        {stageRatio>0&&<span className="folio-density-note">{Math.round(stageRatio*100)}% of {id==='budget'?'approved budget':'allocation'}</span>}
        <span className="folio-tile-foot">{lifted?'Shown alongside':expanded?'Hide breakdown':'View breakdown'} <span aria-hidden="true">→</span></span>
      </button>
    </article>;}
  function workspace(id:string){const windows=view.windows.filter(w=>w.owner===id),selected=windows.some(w=>w.section===active[id])?null:active[id],wideBudget=id==='budget'&&(!windows.length||!!selected);return <><div className="folio-workspace-head"><button className="outline-button" onClick={()=>open(null)}><Glyph kind="back"/>Back to project</button><div><h1>{budget.name}</h1><p>{parentName(id)} · {id==='budget'?'project-wide Budget':'project-specific category'} · {budgetCurrency(budget)}</p></div></div><div className="folio-workspace">
    <section className={`folio-parent ${id==='budget'?'budget-parent':'category-parent signal-category-'+categoryKind(parentName(id))}${wideBudget?' folio-budget-wide':''}${wideBudget&&selected?' folio-budget-split':''}`} style={tint(parentId(id))} aria-label={`${parentName(id)} smart stack`}>
      <div className="folio-stack-summary">
      <header><div><h2><SignalIcon kind={id==='budget'?'budget':categoryKind(parentName(id))} size={20}/>{parentName(id)}</h2><p>{id==='budget'?'Whole project':'Project category'} · {budgetCurrency(budget)}</p></div><button className="outline-button" aria-label={arranging?'Finish editing sections':`Arrange ${parentName(id)} sections`} aria-pressed={arranging} onClick={()=>{setActive(a=>({...a,[id]:null}));setArranging(!arranging);}}>{arranging?'Done':'Edit layout'}</button></header>
      <p className="folio-approved">{id==='budget'?'Approved':'Allocation'} <span className="money">{id==='budget'?(budget.budgetSet===false?'Not set yet':showMoney(budget.total)):showMoney(categories.find(c=>c.id===id)?.amount??0)}</span></p>
      {overState(id)}
      <FolioCanvas key={id} budget={budget} setBudget={setBudget} onOpen={()=>{}} onEntry={()=>{}} editing={arranging} stack={{owner:id,ids:sections(budget,id),fullWidth:fullSections(id),render:s=>tile(id,s,sections(budget,id).indexOf(s))}}/>
      </div>
      <div className="folio-stack-details">
      {selected&&<section className="folio-selected" data-source-id={sourceId(id,selected)+':breakdown'} tabIndex={-1} aria-label={`${cardLabel(selected)} breakdown`}><header><h3>{cardLabel(selected)} · breakdown</h3><button className="folio-icon outline-button" aria-label={`Hide ${cardLabel(selected)} breakdown`} onClick={()=>setActive(a=>({...a,[id]:null}))}><Glyph kind="close"/></button></header>{breakdown(id,selected)}</section>}
      {id==='budget'?<aside className="folio-relationship" aria-label="How budget figures relate"><h3>How the figures relate</h3><dl className="folio-stages">{[['Planned','Estimate'],['Committed','Still unpaid'],['Paid','Money spent']].map(([stage,definition])=><div key={stage}><dt>{stage}</dt><dd>{definition}</dd></div>)}</dl><p>Left to spend = Approved − Paid − open Committed.</p><p>Planned does not reduce Left to spend. Paid replaces the matching commitment; it never counts twice.</p><button className="outline-button" onClick={()=>onDetail('budget')}>Budget details & settings</button></aside>:<button className="outline-button folio-allocation" onClick={()=>onDetail('category:'+id)}>Category details</button>}
      </div>
    </section>
    {windows.length>0&&<div className="folio-lifted-grid"><FolioCanvas key={id+':lifted'} budget={budget} setBudget={setBudget} onOpen={()=>{}} onEntry={()=>{}} editing={arranging} stack={{owner:id+':lifted',ids:windows.map(w=>w.sourceNodeId),fullWidth:windows.map(w=>w.sourceNodeId),spans:Object.fromEntries(windows.map(w=>[w.sourceNodeId,w.webSpan*2])),sources:Object.fromEntries(windows.map(w=>[w.sourceNodeId,{owner:id,section:w.section,name:`${parentName(id)} · ${sectionLabel(w.section)}`} ])),render:(source,display)=>{const w=windows.find(w=>w.sourceNodeId===source)!;return <article className="folio-window" style={tint(source)} tabIndex={-1} data-source-id={w.sourceNodeId}>
      <nav className="folio-parent-path" aria-label="Card parent"><span title={book.name}>{book.name.replace(/ \(restored\)$/,'')}</span><span aria-hidden="true">›</span><span title={budget.name}>{budget.name}</span><span aria-hidden="true">›</span><button className="folio-parent-link" title={parentName(id)} onClick={()=>{root.current?.querySelector('.folio-parent')?.scrollIntoView({block:'start'});}}>{parentName(id)}</button><span aria-hidden="true">›</span><span>{cardLabel(w.section)}</span></nav>
      <header><h2 className={overBudget(w.section)?'folio-over-budget':undefined}>{cardLabel(w.section)}</h2><button className="folio-icon outline-button" aria-label={`Return ${sectionLabel(w.section)} to ${parentName(id)}`} onClick={()=>{setActive(a=>({...a,[id]:w.section}));save({type:'return',id:w.sourceNodeId});}}><Glyph kind="back"/></button></header>
      {w.section!=='entries'&&<strong className={`folio-window-total money ${overBudget(w.section)?'folio-over-budget':''}`}>{w.section==='left'&&budget.budgetSet===false?'Not set':showMoney(cardAmount(id,w.section))}</strong>}
      {w.section==='spending'&&overState(id)}
      <SignalChart budget={budget} owner={id} section={w.section} display={display}/>
      {breakdown(id,w.section)}
    </article>;}}}/></div>}
  </div></>;}
  const aiPrompts=[
    `Explain why ${showMoney(Math.abs(t.left))} is ${t.left<0?'over budget':'left'} in ${budget.name}.`,
    'Which Planned entries can move without affecting Committed bills?',
    'Prepare a weekly review using Planned, Committed, and Paid entries.'
  ];
  async function copyAiPrompt(prompt:string){
    try{await navigator.clipboard.writeText(prompt);setAiMessage('Prompt copied. Paste it into your connected AI app.');}
    catch{setAiMessage('Could not copy the prompt. Open the connector for the full AI copy.');}
  }
  const periodLabel=compactPeriodLabel(budget),unset=budget.budgetSet===false,over=!unset&&t.left<0,inPeriod=insidePeriod(budget),days=inPeriod?daysRemaining(budget.endDate):null;
  const heroFigure=unset?'Not set yet':showMoney(Math.abs(t.left));
  const source=unset?previousBudgetPeriod(budget):null;
  const startLabel=source?`Start from ${budgetMonth(source).replace(/ \d{4}$/,'')}`:'';
  const heroNote=unset?`${periodLabel || 'This month'} is not set yet.`:over?'This is past the budget, after what you have paid and bills you still owe.':days&&days>0&&periodLabel&&!periodLabel.includes('–')?`${days===1?'1 day':`${days} days`} left in ${periodLabel}. What you have paid, and bills you still owe, are already taken off.`:'What you have paid, and bills you still owe, are already taken off.';
  return <div className="folio-board board-glance" ref={root}>
    <div className="folio-scope-bar"><nav className="folio-breadcrumb" aria-label="Project hierarchy"><button className="outline-button" aria-label="Books" title="Books" onClick={onBooks}><SignalIcon kind="books" size={20}/></button><span>{book.name.replace(/ \(restored\)$/,'')}</span></nav><div className="folio-scope-actions"><button className="outline-button folio-ai-trigger" aria-expanded={aiDockOpen} onClick={()=>setAiDockOpen(!aiDockOpen)}>Ask AI</button><button className="outline-button" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>More</button></div></div>
    {toolsOpen&&<div className="folio-project-tools" role="group" aria-label="Project tools"><button className="outline-button" aria-label="Open budget details" onClick={()=>onDetail('budget')}>Budget details</button><button className="outline-button" onClick={onProfile}>Open your profile</button>{tools}</div>}
    {owner?workspace(owner):<>
      <section className={`board-hero${over?' is-over':''}`} aria-label={over?'Over by':'Left to spend'}>
        <h1 className="board-hero-title" tabIndex={-1}>
          <span className="board-hero-kicker">{over?<><SignalIcon kind="warning"/>Over by</>:'Left to spend'}</span>
          <span className="board-hero-figure">
            <span className={unset?'board-hero-amount':'money board-hero-amount'} style={{['--hero-chars' as string]:String(heroFigure.length)}}>{unset||over?heroFigure:<AnimatedLeft value={t.left} currency={code}/>}</span>
            {!unset&&!over&&<SpendDelta currency={code}/>}
          </span>
        </h1>
        <p className="board-hero-note">{heroNote}</p>
        {unset&&<div className="board-hero-actions">
          {source?<button type="button" className="primary" onClick={onStart}>{startLabel}</button>:<button type="button" className="primary" onClick={onSettings}>Set this month’s budget</button>}
          {source&&<button type="button" className="outline-button" onClick={onSettings}>Start fresh</button>}
        </div>}
      </section>
      <div className="folio-project-heading"><div><p className="board-project-name">{budget.name}</p><p>{budget.startDate&&budget.endDate?`${displayDate(budget.startDate)} – ${displayDate(budget.endDate)}`:budget.period} · {budgetCurrency(budget)}</p></div><div className="folio-project-period">{periodControls}</div><div className="folio-project-actions"><button className="outline-button signal-edit" aria-pressed={editingLayout} onClick={()=>setEditingLayout(!editingLayout)}><Glyph kind="arrange"/><span className="folio-action-label">{editingLayout?'Finish editing layout':'Edit layout'}</span></button></div></div>
      <FolioCanvas editing={editingLayout} budget={budget} customization={custom} setBudget={setBudget} onOpen={open} onPlanned={openPlanned} onEntries={onEntries} onQuickAdd={onSpend} onEntry={id=>onDetail("entry:"+id)}/>
      {!categories.length&&<button className="outline-button" onClick={onPlan}>Add category allocations</button>}
      {!!view.windows.length&&<nav className="folio-open-cards" aria-label="Open cards"><h3>Open cards</h3>{view.windows.filter(w=>w.owner==='budget'||categories.some(c=>c.id===w.owner)).map(w=><button className="outline-button" key={w.sourceNodeId} onClick={()=>{focusTarget.current=w.sourceNodeId;open(w.owner);}}>{parentName(w.owner)} · {sectionLabel(w.section)}</button>)}</nav>}
    </>}
    {aiDockOpen&&<aside className="folio-ai-dock" aria-label="Board AI connector">
      <header><div><h2>AI connector</h2><p>{mcpState==='running'?`MCP running${mcpPort?` · localhost:${mcpPort}`:''}`:mcpState==='ready'?'MCP ready on this iPhone':'Manual copy or local connector'}</p></div><button className="outline-button" aria-label="Close AI connector" onClick={()=>setAiDockOpen(false)}><Glyph kind="close"/></button></header>
      <p>Connect your own AI app through the open MCP connector. Fenu keeps this book local and read-only for AI access.</p>
      <div className="folio-ai-prompts" role="group" aria-label="Suggested AI prompts">{aiPrompts.map(prompt=><button key={prompt} onClick={()=>void copyAiPrompt(prompt)}>{prompt}</button>)}</div>
      <div className="folio-ai-actions"><button className="outline-button" onClick={onAskAi}>Open connector</button><span>Board · live book context</span></div>
      <p className="folio-ai-message" role="status">{aiMessage}</p>
    </aside>}
    <p className="folio-notice" role="status">{notice}</p>
    {ghost&&<div className="folio-drag-ghost" style={{left:ghost.x,top:ghost.y}}>{ghost.text}</div>}
  </div>;
}
