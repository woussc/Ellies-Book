"use client";

import {useEffect,useRef,useState} from 'react';
import type {Budget} from './model.mjs';
import {freshPeriod,nextPeriodId,periodDateBounds,periodId,type BudgetPeriod} from './repeat-model.mjs';
import {displayDate} from './repeat-entry';
import {budgetMonth,previousBudgetPeriod} from './carryover-model.mjs';
import {WorkspaceSheet} from './project-switcher';

function monthName(id:string) {
  return /^\d{4}-\d{2}$/.test(id)?new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(id+'-01T00:00:00Z')):id;
}
export default function PeriodSwitcher({budget,onOpen,onSettings,onStart}:{budget:Budget;onOpen:(id:string,dates?:{startDate:string;endDate:string})=>boolean;onSettings:()=>void;onStart:()=>void}) {
  const [pending,setPending]=useState<BudgetPeriod|null>(null);
  const [pickerOpen,setPickerOpen]=useState(false);
  let upcoming:string|null=null;try {upcoming=nextPeriodId(budget);}catch{/* Old undated books keep their date-confirmation path. */}
  const current=periodId(budget);
  const options=[{...budget,periodId:current},...(budget.periods??[])].sort((a,b)=>(a.startDate??a.period).localeCompare(b.startDate??b.period));
  const next=upcoming ? options.find(period=>period.periodId===upcoming)??freshPeriod(budget,upcoming) : null;
  const source=previousBudgetPeriod(budget);
  function select(period:BudgetPeriod) {
    if(period.periodConfirmed!==false) {
      if(onOpen(period.periodId))setPickerOpen(false);
      return;
    }
    const dates=periodDateBounds(period);
    const overlaps=dates&&options.some(other=>{
      if(other.periodId===period.periodId)return false;
      const range=periodDateBounds(other);
      return range&&dates.startDate<=range.endDate&&dates.endDate>=range.startDate;
    });
    if(!dates||overlaps||period.expenses.some(entry=>entry.date<dates.startDate||entry.date>dates.endDate)) {
      setPickerOpen(false);
      setPending(period);
      return;
    }
    if(onOpen(period.periodId,dates))setPickerOpen(false);
  }
  return <section className="period-switcher period-switcher-compact" aria-label="Budget period navigation">
    <div className="period-controls"><button type="button" className="outline-button period-picker-trigger" aria-haspopup="dialog" aria-label={`Viewing period: ${monthName(budget.period)}`} onClick={()=>setPickerOpen(true)}>{monthName(budget.period)} <span aria-hidden="true">▾</span></button>
    {!upcoming&&<button type="button" className="outline-button" onClick={onSettings}>Confirm period dates</button>}</div>
    {budget.budgetSet===false&&<div className="period-budget-notice"><p>{source?'A new month, a familiar starting point. Reuse the previous month’s amounts, or start fresh.':'Planned ahead. Set this period’s budget and category allocations before using left to spend.'} This period’s Approved Budget is Not set.</p><div className="carryover-actions"><button className="outline-button" onClick={onSettings}>{source?'Start fresh':'Set period budget'}</button>{source&&<button className="primary" onClick={onStart}>Start from {budgetMonth(source).replace(/ \d{4}$/,'')}</button>}</div></div>}
    {pickerOpen&&<WorkspaceSheet title="Viewing period" className="period-picker-sheet" onClose={()=>setPickerOpen(false)}>
      <div className="workspace-choice-list">
        {next&&<button type="button" onClick={()=>select(next)}><span><strong>{next.periodConfirmed===false?'Start next period':'Open next period'}</strong><small>{monthName(next.period)}{next.periodConfirmed===false?' · Budget not set':''}</small></span><span aria-hidden="true">›</span></button>}
        {options.filter(period=>period.periodId!==upcoming).map(period=>period.periodId===current
          ? <div className="current-period" key={period.periodId} aria-current="true"><span>{monthName(period.period)}</span><span className="project-switch-current">✓ Current</span></div>
          : <button key={period.periodId} type="button" onClick={()=>select(period)}>{monthName(period.period)}{period.periodConfirmed===false?' · Planned ahead':''}</button>)}
      </div>
    </WorkspaceSheet>}
    {pending&&<ConfirmPeriod key={pending.periodId} period={pending} onClose={()=>setPending(null)} onOpen={(dates)=>{if(onOpen(pending.periodId,dates))setPending(null);}}/>}
  </section>;
}
function ConfirmPeriod({period,onClose,onOpen}:{period:BudgetPeriod;onClose:()=>void;onOpen:(dates:{startDate:string;endDate:string})=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [startDate,setStartDate]=useState(period.startDate??''),[endDate,setEndDate]=useState(period.endDate??'');
  useEffect(()=>{const trigger=document.activeElement as HTMLElement|null;const overflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current?.showModal();return()=>{document.body.style.overflow=overflow;trigger?.focus({preventScroll:true});};},[]);
  return <dialog className="garden-dialog repeat-period-dialog" ref={dialog} aria-labelledby="repeat-period-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header><h1 id="repeat-period-title">Open {monthName(period.period)}?</h1><button className="outline-button" onClick={onClose}>Cancel</button></header>
    <form className="garden-dialog-body" onSubmit={e=>{e.preventDefault();onOpen({startDate,endDate});}}>
      <p>Confirm the next period’s dates. This does not extend your current budget or copy its approved limit. Repeating bills appear as Planned; previous payments stay in their period.</p>
      <div className="form-pair budget-dates"><label className="field">Period starts<input required type="date" value={startDate} onChange={e=>setStartDate(e.target.value)}/></label><label className="field">Period ends<input required type="date" min={startDate} value={endDate} onChange={e=>setEndDate(e.target.value)}/></label></div>
      <p className="hint">{startDate&&endDate?`${displayDate(startDate)} — ${displayDate(endDate)}`:'Choose both dates.'}</p><button className="primary" type="submit">Open planned period</button>
    </form>
  </dialog>;
}
