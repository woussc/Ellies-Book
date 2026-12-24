import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { money, overBudgetDisplay, round, type Budget, type Expense } from './model.mjs';
import { categoryOverage, folioCategories, parentId, sectionEntries, sourceId } from './folio-model.mjs';
import { displayDate } from './repeat-entry';
import { categoryKind, safeDisplay, signalData, signalDisplay, signalRing } from './signal-model.mjs';
import { SignalChart, SignalDial, SignalFigures, SignalIcon, SignalStage, SignalWarning } from './signal-display';
import { AnimatedLeft, SpendDelta } from './quick-add-feedback';
import { BoardBudget, BoardDraftRows, EntrySource } from './board-provenance';
import type { EntryProvenance } from './provenance-model.mjs';

export function longSignalMoney(data:ReturnType<typeof signalData>) {
  return [data.approved,data.left,data.planned,data.committed,data.paid,data.exposure].some(amount=>amount!==null&&money(amount).length>11);
}

export function valuesOnly(id:string,width:number,long:boolean) {
  if(id==='budget')return width<180;
  return width<160||(width<440&&long);
}

type RecordLookup=(entry:Expense)=>EntryProvenance|null;
type QuickLookProps={title:string;value:string;valueLabel:string;entries:Expense[];folded:boolean;onOpen:()=>void;onEntry?:(id:string)=>void;recordFor?:RecordLookup;solo?:boolean};

function SignalQuickLook({title,value,valueLabel,entries,folded,onOpen,onEntry,recordFor,solo=false}:QuickLookProps) {
  const [open,setOpen]=useState(false),[anchored,setAnchored]=useState<{left:number;top:number;width:number}|null>(null),panel=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),card=useRef<Element|null>(null);
  useEffect(()=>{
    if(!open)return;
    panel.current?.querySelector<HTMLElement>('button')?.focus({preventScroll:true});
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')closeQuickLook();};
    const anchor=()=>{
      if(window.matchMedia('(max-width:640px)').matches){setAnchored(null);return;}
      const rect=card.current?.getBoundingClientRect()??trigger.current?.getBoundingClientRect();
      if(!rect){setAnchored(null);return;}
      const width=Math.min(320,window.innerWidth-48),height=Math.min(430,window.innerHeight-120);
      const left=Math.min(Math.max(24,rect.right-width),Math.max(24,window.innerWidth-width-24));
      const top=Math.min(rect.top+30,Math.max(24,window.innerHeight-height-24));
      setAnchored({left,top,width});
    };
    anchor();
    const visibility=window.setInterval(()=>{
      const rect=card.current?.getBoundingClientRect();
      if(rect&&rect.width===0&&rect.height===0)closeQuickLook();
    },150);
    document.addEventListener('keydown',close);
    window.addEventListener('resize',anchor);
    window.addEventListener('scroll',anchor,true);
    return()=>{window.clearInterval(visibility);document.removeEventListener('keydown',close);window.removeEventListener('resize',anchor);window.removeEventListener('scroll',anchor,true);};
  },[open]);
  function closeQuickLook(){
    setOpen(false);
    setTimeout(()=>trigger.current?.focus({preventScroll:true}),0);
  }
  function openQuickLook(event:React.MouseEvent<HTMLButtonElement>){
    event.stopPropagation();
    card.current=trigger.current?.closest('.folio-grid-node')??null;
    setOpen(true);
  }
  if(folded)return null;
  const shown=entries.slice(0,4);
  return <>
    {!open&&<button type="button" ref={trigger} className="signal-quicklook-button" aria-label={`Quick look at ${title}`} aria-expanded={open} onClick={openQuickLook}><svg className="signal-quicklook-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.7"/></svg><span className="signal-quicklook-label">Quick look</span></button>}
    <div className="signal-hover-peek" aria-hidden="true">
      <strong>{title}</strong>
      {shown.slice(0,2).map(entry=><span key={entry.id}>{entry.description} · {money(entry.amount)}</span>)}
      {!shown.length&&<span>No entries yet</span>}
      <small>Hover preview · use Quick look for actions</small>
    </div>
    {open&&createPortal(<div ref={panel} className="signal-quicklook-panel" role="dialog" aria-modal="false" aria-label={`${title} quick look`} style={anchored?{left:anchored.left,top:anchored.top,width:anchored.width}:undefined}>
      <div className="signal-quicklook-heading"><div><h3>{title}</h3><p>{valueLabel}</p></div><button type="button" className="outline-button" onClick={closeQuickLook}>Close</button></div>
      <strong className="signal-quicklook-value money">{value}</strong>
      <div className="signal-quicklook-entries">
        {shown.map(entry=><button type="button" key={entry.id} onClick={()=>{setOpen(false);onEntry?.(entry.id);}} disabled={!onEntry}><span>{entry.description}</span><strong className="money">{money(entry.amount)}</strong><small><SignalStage stage={entry.status}/> · {displayDate(entry.date)}{recordFor&&<EntrySource record={recordFor(entry)} solo={solo}/>}</small></button>)}
        {!shown.length&&<p>No entries yet. The card stays available as activity arrives.</p>}
      </div>
      <div className="signal-quicklook-actions"><button type="button" className="outline-button" onClick={()=>{setOpen(false);onOpen();}}>Open card</button><span>{entries.length} {entries.length===1?'entry':'entries'} · board stays visible</span></div>
    </div>,document.body)}
  </>;
}

type CardProps={budget:Budget;id:string;name?:string;profile:string;width:number;height:number;baseHeight:number;folded:boolean;onOpen:()=>void;onLogSpend?:()=>void;onEntry:(id:string)=>void;onEntries?:()=>void;recordFor?:RecordLookup;onPayPart?:(entry:Expense)=>void};

export function SignalCard({budget,id,name,profile,width,height,baseHeight,folded,onOpen,onLogSpend,onEntry,onEntries,recordFor,onPayPart}:CardProps) {
  const project=id==='budget',data=signalData(budget,id),title=project?'Budget':name??'Category';
  const long=longSignalMoney(data),choice=signalDisplay(budget,profile,id);
  const display=valuesOnly(id,width,long)?'values':safeDisplay(budget,id,choice);
  const entries=project?budget.expenses:budget.expenses.filter(e=>e.categoryId===id);
  const projectOverage=project?overBudgetDisplay(data.approved,data.left):null;
  const categoryDeficit=project?0:categoryOverage(budget,id);
  const ring=project&&display==='ring'?signalRing(data,true):null;
  const paired=!project&&display==='values'&&['travel','together'].includes(categoryKind(name));
  const widthPreviewLimit=width>=520?4:width>=320?3:2,availableHeight=baseHeight>0?Math.max(0,height-baseHeight):0,previewLimit=widthPreviewLimit+(availableHeight>=76?1:0),densityRowCount=availableHeight>=204?3:availableHeight>=140?2:availableHeight>=76?1:0;
  const headline=<div className={`signal-headline${long?' signal-long-money':''}${projectOverage?' signal-headline-over':''}`}>
    {projectOverage?<><span className="signal-warning"><SignalIcon kind="warning"/>{projectOverage.label}</span><strong className="money">{projectOverage.amount}</strong></>:<>
      <span className="signal-meta">{project?<><SignalIcon kind="left"/>Left to spend</>:<SignalStage stage="paid"/>}</span>
      <strong className="money">{project?data.left===null?'Unavailable':<AnimatedLeft value={data.left}/>:money(data.paid)}</strong>
      {project&&data.left!==null&&data.left>=0&&<SpendDelta/>}
    </>}
    {project&&data.left===null&&<p className="signal-balance-note">Set an approved budget to see Left.</p>}
  </div>;
  const countLabel=`${entries.length} ${entries.length===1?'entry':'entries'}`;
  const solo=budget.profile==='Just me';
  const overview=!!recordFor&&!budget.board?.folio?.displays?.[profile]?.[parentId(id)];
  const quickLook=<SignalQuickLook title={title} folded={folded} entries={entries} value={project?(data.left===null?'Unavailable':money(Math.abs(data.left??0))):money(data.paid)} valueLabel={project?(data.left!==null&&data.left<0?'over budget':'left to spend'):'paid in this category'} onOpen={onOpen} onEntry={onEntry} recordFor={recordFor} solo={solo}/>;
  const previewRow=(e:Expense)=><div className="board-row-actions" key={e.id}><button type="button" className="folio-preview" onClick={()=>onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small><SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Note':''}{recordFor&&<EntrySource record={recordFor(e)} solo={solo}/>}</small></button>{onPayPart&&e.status!=='paid'&&<button type="button" className="outline-button" aria-label={`Pay part of ${e.description}`} onClick={()=>onPayPart(e)}>Pay part</button>}</div>;
  return <>
    <div className="signal-card-heading-row">
      {onLogSpend&&!project?<>
        <button type="button" className="signal-card-heading signal-card-log" onClick={onLogSpend}>
          <h2><SignalIcon kind={categoryKind(name)} size={20}/><span>{title}</span></h2>
          {!folded&&<> <span className="signal-display-name">{countLabel}</span></>}
          <span className="sr-only">. Log a spend</span>
        </button>
        {quickLook}
        <button type="button" className="folio-grid-open signal-card-details" onClick={onOpen} aria-label={`Open ${title}`}>
          <SignalIcon kind="chevron" size={16}/>
        </button>
      </>:<>
        <button className="folio-grid-open signal-card-heading" onClick={onOpen}>
          <h2><SignalIcon kind={project?'budget':categoryKind(name)} size={20}/><span>{title}</span></h2>
          <span className="signal-heading-tail">{!folded&&(project?<span className="signal-meta">{overview?'Current period':<>Approved <span className="money">{data.approved===null?'Not set yet':money(data.approved)}</span></>}</span>:<span className="signal-display-name">{countLabel}</span>)}<SignalIcon kind="chevron" size={16}/></span>
        </button>
        {quickLook}
      </>}
    </div>
    {!folded&&overview&&(project ? <BoardBudget budget={budget} data={data}/> : <>
      <p className="board-allocation">Allocation <span className="money">{money(budget.categories.find(category=>category.id===id)?.amount??0)}</span></p>
      {categoryDeficit>0&&<SignalWarning amount={categoryDeficit}/>}
      <div className="board-category-records">{entries.slice(0,previewLimit).map(entry=><div className="board-category-row" key={entry.id}>
        <button type="button" className="folio-preview board-category-source" onClick={()=>onEntry(entry.id)}>
          <strong>{entry.description}</strong>
          <small className="board-category-meta"><SignalStage stage={entry.status}/><EntrySource record={recordFor?.(entry)??null} solo={solo}/></small>
        </button>
        <div className="board-category-amount"><strong className="money">{money(entry.amount)}</strong>{entry.status!=='paid'&&onPayPart&&<button type="button" className="board-quiet-action" aria-label={`Pay part of ${entry.description}`} onClick={()=>onPayPart(entry)}>Pay part</button>}</div>
      </div>)}<BoardDraftRows budget={budget} categoryId={id}/></div>
      {!entries.length&&onEntries&&<button className="folio-grid-open-tail" onClick={onEntries}>0 entries · Go to Insights</button>}
    </>)}
    {!folded&&!overview&&<>
      {project?<div className={`signal-balance-screen${projectOverage?' signal-balance-over':''}${long?' signal-balance-long':''}`}>
        {headline}{ring&&<SignalDial {...ring} project/>}
      </div>:!paired&&headline}
      {categoryDeficit>0&&<SignalWarning amount={categoryDeficit}/>}
      {project&&data.approved===null&&data.exposure>0&&<span className="signal-warning"><SignalIcon kind="warning"/>Unbudgeted</span>}
      {project&&data.approved===0&&!data.count&&<p className="signal-meta">0 entries</p>}
      {!(project&&display==='ring')&&!paired&&<div className="signal-chart" key={display}><SignalChart budget={budget} owner={id} display={display}/></div>}
      {project?<SignalFigures data={data} project stacked={long||width<215}/>:<>
        {paired?<div className={`signal-paired-values${long||width<265?' signal-paired-stacked':''}`}>
          {(['paid','planned'] as const).map(stage=>{
            const rows=sectionEntries(budget,id,stage),first=rows[0];
            return <div key={stage}><SignalStage stage={stage}/><strong className="money">{money(data[stage])}</strong><p>{rows.length===1?`${first.description}${stage==='paid'?' · '+displayDate(first.date):''}`:`${rows.length} ${rows.length===1?'entry':'entries'}`}</p></div>;
          })}
          {data.committed>0&&<div className="signal-paired-committed"><SignalStage stage="committed"/><strong className="money">{money(data.committed)}</strong></div>}
        </div>:!(display==='values'&&width>=215&&entries.length>0)&&<SignalFigures data={{...data,paid:0}} project={false}/>}
        {entries.length>0&&(recordFor||(!paired&&display==='values'&&width>=215))&&<div className="folio-grid-previews signal-previews">{entries.slice(0,recordFor?widthPreviewLimit:previewLimit).map(previewRow)}</div>}
        {!recordFor&&!paired&&display!=='values'&&entries.length>0&&densityRowCount>0&&<div className="folio-grid-previews signal-previews signal-density-previews" data-density-optional="true">{entries.slice(0,densityRowCount).map(previewRow)}</div>}
        {entries.length===0&&onEntries&&<button className="folio-grid-open-tail" onClick={onEntries}>0 entries · Go to Insights</button>}
      </>}
    </>}
  </>;
}

export function SignalPlanned({budget,folded,onOpen,onEntry,recordFor}:{budget:Budget;folded:boolean;onOpen:()=>void;onEntry?:(id:string)=>void;recordFor?:RecordLookup}) {
  const data=signalData(budget,'budget'),entries=sectionEntries(budget,'budget','planned');
  const rows=folioCategories(budget).map(c=>({id:c.id,name:c.name,amount:round(sectionEntries(budget,c.id,'planned').reduce((sum,e)=>sum+e.amount,0))})).filter(c=>c.amount>0);
  const uncategorized=round(entries.filter(e=>!budget.categories.some(c=>c.id===e.categoryId)).reduce((sum,e)=>sum+e.amount,0));
  if(uncategorized>0)rows.push({id:'uncategorized',name:'Uncategorised',amount:uncategorized});
  return <>
    <div className="signal-card-heading-row">
      <button className="folio-grid-open signal-card-heading" data-source-id={sourceId('budget','planned')+':source'} onClick={onOpen}><h2><SignalIcon kind="planned" size={20}/><span>Planned</span></h2><span className="signal-heading-tail">{!folded&&<span className="signal-meta">From Budget</span>}<SignalIcon kind="chevron" size={16}/></span></button>
      <SignalQuickLook title="Planned" folded={folded} entries={entries} value={money(data.planned)} valueLabel="planned estimates · not deducted" onOpen={onOpen} onEntry={onEntry} recordFor={recordFor} solo={budget.profile==='Just me'}/>
    </div>
    {!folded&&<><div className={`signal-planned-value${money(data.planned).length>11?' signal-long-money':''}`}><strong className="money">{money(data.planned)}</strong><span>{entries.length} {entries.length===1?'entry':'entries'}<br/>not deducted</span></div>
      {rows.length>0?<dl className="signal-plan-split">{rows.map(c=><div key={c.id}><dt>{c.name}</dt><dd className="money">{money(c.amount)}</dd></div>)}</dl>:<p className="signal-meta">No Planned estimates yet.</p>}
      </>}
  </>;
}
