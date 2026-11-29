"use client";

import {useEffect, useRef, useState, type SetStateAction, type ReactNode} from "react";
import {money, totals, type Budget, type Expense} from "./model.mjs";
import {resolveNoteLink} from "./board-model.mjs";
import {gardenView} from "./garden-model.mjs";
import FolioBoard from './folio-board';
import {renderMarkdownDocument} from "../markdown-render";
import {displayDate,RepeatTiming} from './repeat-entry';
import {ReceiptEntryDetail} from './receipt-photos';
import {budgetMonth,carryoverStatus,previousBudgetPeriod} from './carryover-model.mjs';
import "./project-garden.css";

const marks: Record<string,ReactNode> = {
  project:<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>,
  category:<>{[[3,3],[14,3],[3,14],[14,14]].map(([x,y])=><rect key={`${x}:${y}`} x={x} y={y} width="7" height="7" rx="1.8"/>)}</>,
  budget:<><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18M17 13h4v4h-4a2 2 0 0 1 0-4Z"/></>,
  entry:<path d="M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6"/>,
  note:<path d="M5 3h9l5 5v13H5ZM14 3v5h5M8 12h8M8 16h6"/>,
  planned:<><circle cx="12" cy="12" r="9" strokeDasharray="2.5 3.2"/><path d="M9 12h6"/></>,
  committed:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  paid:<><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  alert:<path d="M10.3 4.4a2 2 0 0 1 3.4 0l7.5 13A2 2 0 0 1 19.5 20h-15a2 2 0 0 1-1.7-2.6ZM12 9v4M12 16h.01"/>,
};
export function NodeGlyph({kind}:{kind:string}) {
  return <svg className="node-glyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={['planned','paid','committed','alert'].includes(kind)?2:1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{marks[kind]}</svg>;
}
export function Stage({value}:{value:string}) {
  return <span className={`garden-stage ${value}`}><NodeGlyph kind={value}/>{value[0].toUpperCase()+value.slice(1)}</span>;
}
export function BudgetStatus({budget}:{budget:Budget}) {
  const t=gardenView(budget).summary;
  const origin=carryoverStatus(budget);
  const large=[budget.total,t.planned,t.spent,t.committed,t.left].some(v=>money(v).length>11);
  return <>
    <h2><NodeGlyph kind="budget"/>Budget status</h2>
    <p className="garden-period">{budget.startDate && budget.endDate ? `${budget.startDate} — ${budget.endDate}` : `${budget.period} · Dates need confirmation`}<span>USD</span></p>
    <div className="garden-approved"><span>Approved Budget</span><strong className={budget.budgetSet===false?'':'money'}>{budget.budgetSet===false?'Not set yet':money(budget.total)}</strong></div>
    <dl className={`garden-metrics${large?' has-large-money':''}`}>
      <div><dt><Stage value="planned"/></dt><dd className="money">{money(t.planned)}</dd></div>
      <div><dt><Stage value="paid"/></dt><dd className="money">{money(t.spent)}</dd></div>
      <div><dt><Stage value="committed"/></dt><dd className="money">{money(t.committed)}</dd></div>
      <div className={budget.budgetSet!==false&&t.left<0?'negative':''}><dt><NodeGlyph kind={budget.budgetSet!==false&&t.left<0?'alert':'budget'}/>{budget.budgetSet!==false&&t.left<0?'Over by':'Room left'}</dt><dd className={budget.budgetSet===false?'':'money'}>{budget.budgetSet===false?'Set budget first':money(Math.abs(t.left))}</dd></div>
    </dl>
    {origin&&<p className="carryover-origin">Includes {origin.amount<0?'−':'+'}{money(Math.abs(origin.amount))} carryover from {budgetMonth(origin.source)}.{origin.changed&&<><br/>{budgetMonth(origin.source)} changed — review carryover. Approved amounts stay unchanged.</>}</p>}
  </>;
}
type Props = {
  periodControls: ReactNode;
  budget: Budget; book: {id:string;name:string}; onBooks:()=>void; storageError: boolean;
  setBudget: (next: SetStateAction<Budget>)=>boolean;
  onPlan:()=>void; onSettings:()=>void; onSpend:(id?:string)=>void; onCarryover:()=>void;
  onExpense:(entry:Expense)=>void; onReport:()=>void; onBackup:()=>void;
};
export default function ProjectGarden({budget,book,onBooks,setBudget,onPlan,onSettings,onSpend,onExpense,onReport,onBackup,storageError,onCarryover,periodControls}:Props) {
  const [detail,setDetail]=useState<string|null>(null), [legend,setLegend]=useState(false), [message,setMessage]=useState('');
  const view=gardenView(budget);
  return <div className="project-garden">
    {periodControls}
    <div className="garden-toolbar" role="group" aria-label="Board controls">
      <button className="outline-button" onClick={()=>setLegend(true)}>Legend</button>
      <button className="outline-button" onClick={onReport}>Report</button>
      <button className="outline-button" onClick={onBackup}>Backup</button>
    </div>
    <FolioBoard budget={budget} book={book} setBudget={setBudget} onBooks={onBooks} onPlan={onPlan} onSpend={onSpend} onExpense={onExpense} onDetail={setDetail}/>
    {storageError && <p className="error" role="alert">Changes are not saved. Download a backup before leaving.</p>}
    {legend && <GardenDialog title="Node & color legend" onClose={()=>setLegend(false)}>
      <h2>Record types</h2><ul className="garden-legend">{[['project','Project'],['budget','Budget status'],['category','Category allocation'],['entry','Spending entry'],['note','Entry-owned note']].map(([kind,label])=><li key={kind}><NodeGlyph kind={kind}/>{label}</li>)}</ul>
      <h2>Entry stages</h2><ul className="garden-legend"><li><Stage value="planned"/>Uncommitted estimate; included in forecast.</li><li><Stage value="committed"/>Agreed or billed; still to pay.</li><li><Stage value="paid"/>Money already paid.</li></ul>
      <h2>Balances & relationships</h2><p>Room left = Approved Budget − Paid − Committed. Planned estimates do not reduce Room left. Allocation is not planned spending.</p><p><span className="negative"><NodeGlyph kind="alert"/>Over by</span> is an attention condition, not an entry stage. Green marks paid amounts or positive Room left; neutral marks Planned, ochre marks Committed. Words and glyphs always accompany color.</p><p>Book and parent labels show ownership and entry membership. Sage marks the selected section. Notes and Markdown links belong to their entry, not a separate Board node.</p>
    </GardenDialog>}
    {detail && <GardenDialog key={detail} className={detail.startsWith('entry:')?'receipt-entry-dialog':''} actions={detail.startsWith('entry:')?<button className="outline-button receipt-desktop-edit" onClick={()=>{const entry=budget.expenses.find(e=>e.id===detail.slice(6));if(entry){setDetail(null);onExpense(entry);}}}>Edit entry</button>:undefined} title={detail==='project'?budget.name:detail==='budget'?'Budget details':detail.startsWith('entry:')?budget.expenses.find(e=>e.id===detail.slice(6))?.description??'Entry':budget.categories.find(c=>c.id===detail.slice(9))?.name??'Category'} onClose={()=>setDetail(null)}>
      {detail.startsWith('entry:')?(()=>{
        const e=budget.expenses.find(x=>x.id===detail.slice(6));if(!e)return <p>This entry is no longer available.</p>;
        return <>{e.payee&&<p>{e.payee}</p>}<div className="receipt-entry-summary"><p className="garden-detail-money money">{money(e.amount)}</p><Stage value={e.status}/></div><p className="receipt-entry-category">{budget.categories.find(c=>c.id===e.categoryId)?.name} · <time dateTime={e.date}>{displayDate(e.date)}</time></p><RepeatTiming budget={budget} entry={e}/><ReceiptEntryDetail budget={budget} entry={e} onEdit={()=>{setDetail(null);onExpense(e);}}>{e.notes?<div className="eb-md garden-note">{renderMarkdownDocument(e.notes, {onWikilink:(target)=>{
          const record=resolveNoteLink(budget,target);if(record)setDetail((budget.categories.some(c=>c.id===record.id)?'category:':'entry:')+record.id);else setMessage(`No record named “${target}” in this project.`);
        },onTag:(tag)=>setMessage(`Tag: #${tag}. This note stays attached to its entry.`)})}</div>:<p>No note attached. Add one in Edit entry.</p>}</ReceiptEntryDetail>{message&&<p role="status">{message}</p>}</>;
      })():detail.startsWith('category:')?(()=>{
        const c=budget.categories.find(x=>x.id===detail.slice(9));if(!c)return null;const t=totals(budget,c.id);
        return <><dl className="garden-detail-metrics"><div><dt>Allocation</dt><dd className="money">{money(c.amount)}</dd></div><div><dt>Paid</dt><dd className="money">{money(t.spent)}</dd></div><div><dt>Committed</dt><dd className="money">{money(t.committed)}</dd></div><div><dt>{t.left<0?'Over by':'Room left'}</dt><dd className={'money'+(t.left<0?' negative':'')}>{money(Math.abs(t.left))}</dd></div></dl>{budget.profile==='Team' && <p>Owner: {c.owner||'Not assigned'} · GL code: {c.glCode||'Not assigned'}</p>}<div className="garden-detail-actions"><button className="outline-button" onClick={()=>{setDetail(null);onPlan();}}>Edit allocation</button></div></>;
      })():<><BudgetStatus budget={budget}/><p>Planned is uncommitted spending estimates. It is not the approved limit or category allocation.</p><p>Forecast Spend <span className="money">{money(view.summary.forecast)}</span> · Projected Headroom <span className="money">{money(budget.total-view.summary.forecast)}</span></p><div className="garden-toolbar"><button className="primary" onClick={()=>{setDetail(null);onSettings();}}>Budget settings</button><button className="outline-button" onClick={()=>{setDetail(null);onPlan();}}>Category allocations</button>{previousBudgetPeriod(budget)&&<button className="outline-button" onClick={()=>{setDetail(null);onCarryover();}}>{budget.budgetSet===false?'Start from previous month':'Review carryover'}</button>}</div>{!!budget.budgetOrigins?.length&&<details className="carryover-history"><summary>Budget approval history</summary><ol>{budget.budgetOrigins.map(a=><li key={a.id}>{displayDate(a.at.slice(0,10))}: base <span className="money">{money(a.baseTotal)}</span> + carryover <span className="money">{money(a.total-a.baseTotal)}</span> = <span className="money">{money(a.total)}</span>. Source: {budgetMonth(a.source)}. Earlier approval kept unchanged.</li>)}</ol></details>}</>}
    </GardenDialog>}
  </div>;
}

function GardenDialog({title,onClose,children,actions,className=''}:{title:string;onClose:()=>void;children:ReactNode;actions?:ReactNode;className?:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const trigger=document.activeElement as HTMLElement|null;const previous=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current?.showModal();return()=>{document.body.style.overflow=previous;trigger?.focus({preventScroll:true});};},[]);
  return <dialog className={`garden-dialog ${className}`} ref={dialog} aria-labelledby="garden-dialog-title" onCancel={e=>{e.preventDefault();onClose();}}><header><h1 id="garden-dialog-title">{title}</h1><div className="receipt-dialog-actions">{actions}<button className="outline-button" onClick={onClose}>Close</button></div></header><div className="garden-dialog-body">{children}</div></dialog>;
}
