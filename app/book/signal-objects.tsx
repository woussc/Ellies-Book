import { money, round, type Budget } from './model.mjs';
import { categoryOverage, folioCategories, sectionEntries, sourceId } from './folio-model.mjs';
import { displayDate } from './repeat-entry';
import { categoryKind, safeDisplay, signalData, signalDisplay, signalRing } from './signal-model.mjs';
import { SignalChart, SignalDial, SignalFigures, SignalIcon, SignalStage, SignalWarning } from './signal-display';
import { AnimatedLeft, SpendDelta } from './quick-add-feedback';

export function longSignalMoney(data:ReturnType<typeof signalData>) {
  return [data.approved,data.left,data.planned,data.committed,data.paid,data.exposure].some(amount=>amount!==null&&money(amount).length>11);
}

export function valuesOnly(id:string,width:number,long:boolean) {
  return width<145||id!=='budget'&&width<440&&long;
}

type CardProps={budget:Budget;id:string;name?:string;profile:string;width:number;folded:boolean;onOpen:()=>void;onLogSpend?:()=>void;onEntry:(id:string)=>void;onEntries?:()=>void};

export function SignalCard({budget,id,name,profile,width,folded,onOpen,onLogSpend,onEntry,onEntries}:CardProps) {
  const project=id==='budget',data=signalData(budget,id),title=project?'Budget':name??'Category';
  const long=longSignalMoney(data),choice=signalDisplay(budget,profile,id);
  const display=valuesOnly(id,width,long)?'values':safeDisplay(budget,id,choice);
  const entries=budget.expenses.filter(e=>e.categoryId===id);
  const overage=project?Math.max(0,-(data.left??0)):categoryOverage(budget,id);
  const ring=project&&display==='ring'?signalRing(data,true):null;
  const supportsPair=!project&&['travel','together'].includes(categoryKind(name));
  const paired=display==='values'&&supportsPair;
  const headline=<div className={`signal-headline${long?' signal-long-money':''}${project&&overage?' signal-headline-over':''}`}>
    {project&&overage?<><span className="signal-warning"><SignalIcon kind="warning"/>{data.approved===0?'Unbudgeted':'Over by'}</span><strong className="money">{money(overage)}</strong><SpendDelta/></>:<>
      <span className="signal-meta">{project?<><SignalIcon kind="left"/>Left to spend</>:<SignalStage stage="paid"/>}</span>
      <strong className="money">{project?data.left===null?'Unavailable':<AnimatedLeft value={data.left}/>:money(data.paid)}</strong>
      {project&&data.left!==null&&<SpendDelta/>}
    </>}
    {project&&data.left===null&&<p className="signal-balance-note">Set an approved budget to see Left.</p>}
  </div>;
  const countLabel=`${entries.length} ${entries.length===1?'entry':'entries'}`;
  return <>
    {!project&&<div className="folio-measure-money" aria-hidden="true">
      <div className={`signal-headline${long?' signal-long-money':''}`}><strong className="money">{money(data.paid)}</strong></div>
      {supportsPair&&<div className="signal-paired-values"><strong className="money">{money(Math.max(data.paid,data.planned,data.committed))}</strong></div>}
      <dl className="signal-figures"><div><dt>Amount</dt><dd><span className="money">{money(Math.max(data.planned,data.committed,data.exposure,overage,...entries.slice(0,3).map(e=>e.amount)))}</span></dd></div></dl>
    </div>}
    {onLogSpend&&!project?<div className="signal-card-heading-row">
      <button type="button" className="signal-card-heading signal-card-log" onClick={onLogSpend} aria-label={`Log a spend in ${title}`}>
        <h2><SignalIcon kind={categoryKind(name)} size={20}/><span>{title}</span></h2>
        {!folded&&<span className="signal-display-name">{countLabel}</span>}
      </button>
      <button type="button" className="folio-grid-open signal-card-details" onClick={onOpen} aria-label={`Open ${title}`}>
        <SignalIcon kind="chevron" size={16}/>
      </button>
    </div>:<button className="folio-grid-open signal-card-heading" onClick={onOpen}>
      <h2><SignalIcon kind={project?'budget':categoryKind(name)} size={20}/><span>{title}</span></h2>
      <span className="signal-heading-tail">{!folded&&(project?<span className="signal-meta">Approved <span className="money">{data.approved===null?'Not set yet':money(data.approved)}</span></span>:<span className="signal-display-name">{countLabel}</span>)}<SignalIcon kind="chevron" size={16}/></span>
    </button>}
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
        </div>:display==='values'&&width>=215&&entries.length>0?<div className="folio-grid-previews signal-previews">{entries.slice(0,3).map(e=><button className="folio-preview" key={e.id} onClick={()=>onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small><SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>:<SignalFigures data={{...data,paid:0}} project={false}/>}
        {entries.length===0&&onEntries&&<button className="folio-grid-open-tail" onClick={onEntries}>0 entries · Go to Entries</button>}
      </>}
    </>}
  </>;
}

export function SignalPlanned({budget,folded,onOpen}:{budget:Budget;folded:boolean;onOpen:()=>void}) {
  const data=signalData(budget,'budget'),entries=sectionEntries(budget,'budget','planned');
  const rows=folioCategories(budget).map(c=>({id:c.id,name:c.name,amount:round(sectionEntries(budget,c.id,'planned').reduce((sum,e)=>sum+e.amount,0))})).filter(c=>c.amount>0);
  const uncategorized=round(entries.filter(e=>!budget.categories.some(c=>c.id===e.categoryId)).reduce((sum,e)=>sum+e.amount,0));
  if(uncategorized>0)rows.push({id:'uncategorized',name:'Uncategorised',amount:uncategorized});
  const amount=money(data.planned),valueClass=`signal-planned-value${amount.length>11?' signal-long-money':''}`;
  return <>
    <div className="folio-measure-money" aria-hidden="true"><div className={valueClass}><strong className="money">{amount}</strong></div></div>
    <button className="folio-grid-open signal-card-heading" data-source-id={sourceId('budget','planned')+':source'} onClick={onOpen}><h2><SignalIcon kind="planned" size={20}/><span>Planned</span></h2><span className="signal-heading-tail">{!folded&&<span className="signal-meta">From Budget</span>}<SignalIcon kind="chevron" size={16}/></span></button>
    {!folded&&<><div className={valueClass}><strong className="money">{amount}</strong><span>{entries.length} {entries.length===1?'entry':'entries'}<br/>not deducted</span></div>
      {rows.length>0?<dl className="signal-plan-split">{rows.map(c=><div key={c.id}><dt>{c.name}</dt><dd className="money">{money(c.amount)}</dd></div>)}</dl>:<p className="signal-meta">No Planned estimates yet.</p>}
      </>}
  </>;
}
