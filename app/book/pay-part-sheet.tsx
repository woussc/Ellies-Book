"use client";

import {useEffect, useRef, useState} from "react";
import {CaptureGlyph} from "./capture-sheet";
import {displayDate, money, STAGE_LABELS, type Budget, type Expense} from "./model.mjs";
import {reviewPartPayment, type PartPaymentReview} from "./part-payment-model.mjs";
import {quickAddDate} from "./quick-add-model.mjs";
import "./pay-part-sheet.css";

export default function PayPartSheet({budget, entry, onClose, onSave}: {
  budget: Budget; entry: Expense; onClose: () => void; onSave: (review: PartPaymentReview) => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => quickAddDate(budget));
  const [review, setReview] = useState<PartPaymentReview | null>(null);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    window.scrollTo(0,0);
    heading.current?.focus({preventScroll:true});
    return () => { trigger?.focus({preventScroll:true}); };
  }, []);
  let remaining = entry.amount;
  if (review) remaining = review.remaining;
  else if (/^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) <= entry.amount)
    remaining = (Math.round(entry.amount * 100) - Math.round(Number(amount) * 100)) / 100;
  const category = budget.categories.find(item => item.id === entry.categoryId);

  async function submit() {
    setError("");
    if (!review) {
      try { setReview(reviewPartPayment(budget, entry.id, Number(amount), date)); }
      catch (problem) { setError(problem instanceof Error ? problem.message : "Check this payment."); }
      return;
    }
    setSaving(true);
    try { await onSave(review); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Nothing was saved."); }
    finally { setSaving(false); }
  }

  return <section className="capture-dialog pay-part-sheet" aria-labelledby="pay-part-title">
    <header className="capture-head">
      <div><p className="capture-brow">{entry.status} bill · {entry.id}</p><h1 id="pay-part-title" ref={heading} tabIndex={-1}>{review ? "Review partial payment" : "Pay part"}</h1><p>{entry.description} · {displayDate(entry.date)}</p></div>
      <button className="outline-button" disabled={saving} onClick={onClose}>Close</button>
    </header>
    <div className="capture-panes">
      <form onSubmit={event => {event.preventDefault(); void submit();}}>
        <dl className="pay-part-balances"><div><dt>Open before payment</dt><dd>{money(entry.amount)}</dd></div><div><dt>Remaining if you save</dt><dd>{money(remaining)}</dd></div></dl>
        {review ? <p><strong>{money(review.amount)}</strong> to record as Paid on {displayDate(review.date)}.</p> :
          <div className="capture-fields"><label className="field">Payment amount<input required type="number" inputMode="decimal" min=".01" max={entry.amount} step=".01" value={amount} onChange={event => setAmount(event.target.value)}/></label>
          <label className="field">Payment date<input required type="date" value={date} onChange={event => setDate(event.target.value)}/></label></div>}
        <p className="capture-lock"><CaptureGlyph name="lock"/>{review ? `Left to spend after saving: ${money(review.roomLeft)}.` : entry.status === "committed" ? `Left to spend stays the same. The paid amount moves from ${STAGE_LABELS.committed} to ${STAGE_LABELS.paid}.` : `The paid amount reduces left to spend. The remaining estimate stays ${STAGE_LABELS.planned}.`}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="capture-actions">{review && <button type="button" className="outline-button" disabled={saving} onClick={() => {setReview(null); setError("");}}>Back</button>}<button className="primary" disabled={saving}>{saving ? "Saving…" : review ? "Save payment" : "Review payment"}</button></div>
      </form>
      <aside className="capture-side"><h2>Bill record</h2><p>{category?.name ?? "Uncategorised"}{category?.owner ? ` · ${category.owner}` : ""}</p><p>A partial payment gets its own entry ID. The remainder stays on this bill.</p></aside>
    </div>
  </section>;
}
