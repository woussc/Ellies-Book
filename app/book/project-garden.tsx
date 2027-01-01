"use client";

import {type ReactNode} from "react";
import {money, type Budget} from "./model.mjs";
import {gardenView} from "./garden-model.mjs";
import {displayDate} from './repeat-entry';
import {budgetMonth,carryoverStatus} from './carryover-model.mjs';
import "./folio-board.css";
import "./board-hero.css";
import {SignalIcon,SignalStage} from './signal-display';
import "./project-garden.css";

const marks: Record<string,ReactNode> = {
  project:<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>,
  category:<>{[[3,3],[14,3],[3,14],[14,14]].map(([x,y])=><rect key={`${x}:${y}`} x={x} y={y} width="7" height="7" rx="1.8"/>)}</>,
  budget:<path d="M4 7V5a2 2 0 0 1 2-2h12M4 7h15a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1ZM17 12h4v5h-4a2.5 2.5 0 0 1 0-5Z"/>,
  entry:<path d="M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6"/>,
  note:<path d="M5 3h9l5 5v13H5ZM14 3v5h5M8 12h8M8 16h6"/>,
};
export function NodeGlyph({kind}:{kind:string}) {
  if (!marks[kind]) return <SignalIcon kind={kind==='alert'?'warning':kind} size={20}/>;
  return <svg className="node-glyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{marks[kind]}</svg>;
}
export function Stage({value}:{value:string}) {
  return <span className={`garden-stage ${value}`}><SignalStage stage={value}/></span>;
}
export function BudgetStatus({budget}:{budget:Budget}) {
  const t=gardenView(budget).summary;
  const origin=carryoverStatus(budget);
  const large=[budget.total,t.planned,t.spent,t.committed,t.left].some(v=>money(v).length>11);
  return <>
    <h2><NodeGlyph kind="budget"/>Budget status</h2>
    <p className="garden-period">{budget.startDate && budget.endDate ? `${displayDate(budget.startDate)} — ${displayDate(budget.endDate)}` : `${budget.period} · Dates need confirmation`}<span>USD</span></p>
    <div className="garden-approved"><span>Approved Budget</span><strong className={budget.budgetSet===false?'':'money'}>{budget.budgetSet===false?'Not set yet':money(budget.total)}</strong></div>
    <dl className={`garden-metrics${large?' has-large-money':''}`}>
      <div><dt><Stage value="planned"/></dt><dd className="money">{money(t.planned)}</dd></div>
      <div><dt><Stage value="paid"/></dt><dd className="money">{money(t.spent)}</dd></div>
      <div><dt><Stage value="committed"/></dt><dd className="money">{money(t.committed)}</dd></div>
      <div className={budget.budgetSet!==false&&t.left<0?'negative':''}><dt><NodeGlyph kind={budget.budgetSet!==false&&t.left<0?'alert':'budget'}/>{budget.budgetSet!==false&&t.left<0?'Over by':'Left to spend'}</dt><dd className={budget.budgetSet===false?'':'money'}>{budget.budgetSet===false?'Set budget first':money(Math.abs(t.left))}</dd></div>
    </dl>
    {origin&&<p className="carryover-origin">Includes {origin.amount<0?'−':'+'}{money(Math.abs(origin.amount))} carryover from {budgetMonth(origin.source)}.{origin.changed&&<><br/>{budgetMonth(origin.source)} changed — review carryover. Approved amounts stay unchanged.</>}</p>}
  </>;
}
export function StageLegend() {
  return <>
    <h2>Record types</h2><ul className="garden-legend">{[['project','Project'],['budget','Budget status'],['category','Category allocation'],['entry','Spending entry'],['note','Entry-owned note']].map(([kind,label])=><li key={kind}><NodeGlyph kind={kind}/>{label}</li>)}</ul>
    <h2>Entry stages</h2><ul className="garden-legend"><li><Stage value="planned"/>Uncommitted estimate; included in forecast.</li><li><Stage value="committed"/>Agreed or billed; still to pay.</li><li><Stage value="paid"/>Money already paid.</li></ul>
    <h2>Balances & relationships</h2><p>Left to spend = Approved Budget − Paid − Committed. Planned estimates do not reduce left to spend. Allocation is not planned spending.</p><p><span className="negative"><NodeGlyph kind="alert"/>Over by</span> is a warning, not an entry stage. Orange marks actions and selections; green marks confirmed outcomes only. Stage colors always have a label and a glyph.</p><p>Book and parent labels show ownership and entry membership. Notes and Markdown links belong to their entry, not a separate Board node.</p>
  </>;
}
