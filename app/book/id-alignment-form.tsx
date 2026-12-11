"use client";

import {useState, type FormEvent} from "react";
import type {Budget} from "./model.mjs";
import {defaultIdAlignment, formatLedgerId, normalizeIdAlignment, type IdAlignment} from "./finance-id-model.mjs";

export default function IdAlignmentForm({budget,onSave}:{budget:Budget;onSave:(value:IdAlignment)=>string|null}) {
 const initial=normalizeIdAlignment(budget.idAlignment??defaultIdAlignment());
 const [value,setValue]=useState<IdAlignment>(initial);
 const [error,setError]=useState("");
 const update=(patch:Partial<IdAlignment>)=>setValue(current=>({...current,...patch}));
 const submit=(event:FormEvent)=>{
  event.preventDefault();
  const result=onSave({...value,expensePrefix:value.expensePrefix.trim().toUpperCase(),incomePrefix:value.incomePrefix.trim().toUpperCase()});
  setError(result??"");
 };
 const examplePeriod=/^\d{4}-\d{2}$/.test(budget.period)?budget.period:"2026-11";
 return <form className="id-alignment-form" onSubmit={submit}>
  <h2>Entry ID alignment</h2>
  <p>Choose compact references for new entries. Existing IDs never change, so exports stay auditable.</p>
  <label>Expense prefix<input value={value.expensePrefix} maxLength={12} pattern="[A-Za-z0-9_-]*" placeholder="HOME" onChange={event=>update({expensePrefix:event.target.value.toUpperCase()})}/></label>
  <label>Income prefix<input value={value.incomePrefix} maxLength={12} pattern="[A-Za-z0-9_-]*" placeholder="WORK" onChange={event=>update({incomePrefix:event.target.value.toUpperCase()})}/></label>
  <label>Sequence digits<input type="number" min={2} max={8} value={value.padding} onChange={event=>update({padding:Number(event.target.value)})}/></label>
  <label>Separator<select value={value.separator} onChange={event=>update({separator:event.target.value})}><option value="-">Hyphen</option><option value="_">Underscore</option><option value="">None</option></select></label>
  <label className="check-row"><input type="checkbox" checked={value.includePeriod} onChange={event=>update({includePeriod:event.target.checked})}/>Include the budget period</label>
  <p className="field-note">New expense example: <strong>{formatLedgerId("expense",7,value,examplePeriod)}</strong><br/>New income example: <strong>{formatLedgerId("income",3,value,examplePeriod)}</strong></p>
  {error&&<p role="alert" className="error">{error}</p>}
  <button className="secondary" type="submit">Save ID alignment</button>
 </form>;
}
