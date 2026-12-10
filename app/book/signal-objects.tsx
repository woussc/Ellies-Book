import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { money, round, type Budget, type Expense } from './model.mjs';
import { quickAddMoney } from './quick-add-model.mjs';
import { categoryOverage, folioCategories, sectionEntries, sourceId } from './folio-model.mjs';
import { displayDate } from './repeat-entry';
import { categoryKind, safeDisplay, signalData, signalDisplay, signalRing } from './signal-model.mjs';
import { SignalChart, SignalDial, SignalFigures, SignalIcon, SignalStage, SignalWarning } from './signal-display';
import { AnimatedLeft, SpendDelta } from './quick-add-feedback';

export function longSignalMoney(data:ReturnType<typeof signalData>) {
  return [data.approved,data.left,data.planned,data.committed,data.paid,data.exposure].some(amount=>amount!==null&&money(amount).length>11);
}

export function valuesOnly(id:string,width:number,long:boolean) {
  if(id==='budget')return width<180;
  return width<160||(width<440&&long);
}

type QuickLookProps={title:string;value:string;valueLabel:string;entries:Expense[];folded:boolean;onOpen:()=>void;onEntry?:(id:string)=>void};

function SignalQuickLook({title,value,valueLabel,entries,folded,onOpen,onEntry}:QuickLookProps) {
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
        {shown.map(entry=><button type="button" key={entry.id} onClick={()=>onEntry?.(entry.id)} disabled={!onEntry}><span>{entry.description}</span><strong className="money">{money(entry.amount)}</strong><small><SignalStage stage={entry.status}/> · {displayDate(entry.date)}</small></button>)}
        {!shown.length&&<p>No entries yet. The card stays available as activity arrives.</p>}
      </div>
      <div className="signal-quicklook-actions"><button type="button" className="outline-button" onClick={()=>{setOpen(false);onOpen();}}>Open card</button><span>{entries.length} {entries.length===1?'entry':'entries'} · board stays visible</span></div>
    </div>,document.body)}
  </>;
}

type CardProps={budget:Budget;id:string;name?:string;profile:string;width:number;height:number;baseHeight:number;folded:boolean;onOpen:()=>void;onLogSpend?:()=>void;onEntry:(id:string)=>void;onEntries?:()=>void};

export function SignalCard({budget,id,name,profile,width,height,baseHeight,folded,onOpen,onLogSpend,onEntry,onEntries}:CardProps) {
  const project=id==='budget',data=signalData(budget,id),title=project?'Budget':name??'Category';
  const long=longSignalMoney(data),choice=signalDisplay(budget,profile,id);
  const display=valuesOnly(id,width,long)?'values':safeDisplay(budget,id,choice);
  const entries=project?budget.expenses:budget.expenses.filter(e=>e.categoryId===id);
  const overage=project?Math.max(0,-(data.left??0)):categoryOverage(budget,id);
  const ring=project&&display==='ring'?signalRing(data,true):null;
  const supportsPair=!project&&['travel','together'].includes(categoryKind(name));
  const paired=display==='values'&&supportsPair;
  const widthPreviewLimit=width>=520?4:width>=320?3:2,availableHeight=baseHeight>0?Math.max(0,height-baseHeight):0,previewLimit=widthPreviewLimit+(availableHeight>=76?1:0),densityRowCount=availableHeight>=204?3:availableHeight>=140?2:availableHeight>=76?1:0;
  const headline=<div className={`signal-headline${long?' signal-long-money':''}${project&&overage?' signal-headline-over':''}`}>
    {project&&overage?<><span className="signal-warning"><SignalIcon kind="warning"/>{data.approved===0?'Unbudgeted':'Over by'}</span><strong className="money">{quickAddMoney(Math.abs(data.left??overage))}</strong></>:<>
      <span className="signal-meta">{project?<><SignalIcon kind="left"/>Left to spend</>:<SignalStage stage="paid"/>}</span>
      <strong className="money">{project?data.left===null?'Unavailable':<AnimatedLeft value={data.left}/>:money(data.paid)}</strong>
      {project&&data.left!==null&&data.left>=0&&<SpendDelta/>}
    </>}
    {project&&data.left===null&&<p className="signal-balance-note">Set an approved budget to see Left.</p>}
  </div>;
  const countLabel=`${entries.length} ${entries.length===1?'entry':'entries'}`;
  const quickLook=<SignalQuickLook title={title} folded={folded} entries={entries} value={project?(data.left===null?'Unavailable':money(Math.abs(data.left??0))):money(data.paid)} valueLabel={project?(data.left!==null&&data.left<0?'over budget':'left to spend'):'paid in this category'} onOpen={onOpen} onEntry={onEntry}/>;
  return <>
    {!project&&<div className="folio-measure-money" aria-hidden="true">
      <div className={`signal-headline${long?' signal-long-money':''}`}><strong className="money">{money(data.paid)}</strong></div>
      {supportsPair&&<div className="signal-paired-values"><strong className="money">{money(Math.max(data.paid,data.planned,data.committed))}</strong></div>}
      <dl className="signal-figures"><div><dt>Amount</dt><dd><span className="money">{money(Math.max(data.planned,data.committed,data.exposure,overage,...entries.slice(0,3).map(e=>e.amount)))}</span></dd></div></dl>
    </div>}
    <div className={`signal-card-heading-row${onLogSpend&&!project?' signal-card-heading-actions':''}`}>
      {onLogSpend&&!project?<>
        <button type="button" className="signal-card-heading signal-card-log" onClick={onLogSpend}>
          <h2><SignalIcon kind={categoryKind(name)} size={20}/><span>{title}</span></h2>
          {!folded&&<span className="signal-display-name">{countLabel}</span>}
          <span className="sr-only">. Log a spend</span>
        </button>
        {quickLook}
        <button type="button" className="folio-grid-open signal-card-details" onClick={onOpen} aria-label={`Open ${title}`}>
          <SignalIcon kind="chevron" size={16}/>
        </button>
      </>:<>
        <button className="folio-grid-open signal-card-heading" onClick={onOpen}>
          <h2><SignalIcon kind={project?'budget':categoryKind(name)} size={20}/><span>{title}</span></h2>
          <span className="signal-heading-tail">{!folded&&(project?<span className="signal-meta">Approved <span className="money">{data.approved===null?'Not set yet':money(data.approved)}</span></span>:<span className="signal-display-name">{countLabel}</span>)}<SignalIcon kind="chevron" size={16}/></span>
        </button>
        {quickLook}
      </>}
    </div>
    {!folded&&<>
      {project?<div className={`signal-balance-screen${overage?' signal-balance-over':''}${long?' signal-balance-long':''}`}>
        {headline}{ring&&<SignalDial {...ring} project/>}
      </div>:!paired&&headline}
      {!project&&overage>0&&<SignalWarning amount={overage}/>}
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
        </div>:display==='values'&&width>=215&&entries.length>0?<div className="folio-grid-previews signal-previews">{entries.slice(0,previewLimit).map((e,index)=><button className="folio-preview" key={e.id} {...(index>=widthPreviewLimit?{'data-density-optional':'true'}:{})} onClick={()=>onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small><SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>:<SignalFigures data={{...data,paid:0}} project={false}/>}
        {!paired&&display!=='values'&&entries.length>0&&densityRowCount>0&&<div className="folio-grid-previews signal-previews signal-density-previews" data-density-optional="true">{entries.slice(0,densityRowCount).map(e=><button className="folio-preview" key={e.id} onClick={()=>onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small><SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>}
        {entries.length===0&&onEntries&&<button className="folio-grid-open-tail" onClick={onEntries}>0 entries · Go to Entries</button>}
      </>}
    </>}
  </>;
}

export function SignalPlanned({budget,folded,onOpen,onEntry}:{budget:Budget;folded:boolean;onOpen:()=>void;onEntry?:(id:string)=>void}) {
  const data=signalData(budget,'budget'),entries=sectionEntries(budget,'budget','planned');
  const rows=folioCategories(budget).map(c=>({id:c.id,name:c.name,amount:round(sectionEntries(budget,c.id,'planned').reduce((sum,e)=>sum+e.amount,0))})).filter(c=>c.amount>0);
  const uncategorized=round(entries.filter(e=>!budget.categories.some(c=>c.id===e.categoryId)).reduce((sum,e)=>sum+e.amount,0));
  if(uncategorized>0)rows.push({id:'uncategorized',name:'Uncategorised',amount:uncategorized});
  const amount=money(data.planned),valueClass=`signal-planned-value${amount.length>11?' signal-long-money':''}`;
  return <>
    <div className="folio-measure-money" aria-hidden="true"><div className={valueClass}><strong className="money">{amount}</strong></div></div>
    <div className="signal-card-heading-row">
      <button className="folio-grid-open signal-card-heading" data-source-id={sourceId('budget','planned')+':source'} onClick={onOpen}><h2><SignalIcon kind="planned" size={20}/><span>Planned</span></h2><span className="signal-heading-tail">{!folded&&<span className="signal-meta">From Budget</span>}<SignalIcon kind="chevron" size={16}/></span></button>
      <SignalQuickLook title="Planned" folded={folded} entries={entries} value={amount} valueLabel="planned estimates · not deducted" onOpen={onOpen} onEntry={onEntry}/>
    </div>
    {!folded&&<><div className={valueClass}><strong className="money">{amount}</strong><span>{entries.length} {entries.length===1?'entry':'entries'}<br/>not deducted</span></div>
      {rows.length>0?<dl className="signal-plan-split">{rows.map(c=><div key={c.id}><dt>{c.name}</dt><dd className="money">{money(c.amount)}</dd></div>)}</dl>:<p className="signal-meta">No Planned estimates yet.</p>}
      </>}
  </>;
}
