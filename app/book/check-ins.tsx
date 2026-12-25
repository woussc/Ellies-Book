"use client";

import { useEffect, useId, useRef, useState } from "react";
import { displayDate, localDate, money, totals, type Budget } from "./model.mjs";
import { periodId } from "./repeat-model.mjs";
import type { CheckInAlert, MonthCloseDraft, QuietHours } from "./check-in-model.mjs";
import { SignalStage } from "./signal-display";
import "./check-ins.css";

const marks = {
  calendar: "M4 6h16v15H4zM4 10h16M8 3v5m8-5v5m-4 6v3",
  warning: "M12 3 2.8 20h18.4L12 3Zm0 6v4m0 3v.1",
  pages: "M8 6h12v15H8zM16 3H4v15m7-7h6m-6 4h6",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
  moon: "M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z",
  chevron: "m9 6 6 6-6 6",
  back: "m11 5-7 7 7 7M4 12h16",
  lock: "M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2",
  check: "m5 12 4 4L19 6",
};
function Glyph({ name }: { name: keyof typeof marks }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={marks[name]}/></svg>;
}
const clock = (at: string) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const percent = (forecast: number, allocation: number) => new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format(forecast / allocation);
const billTiming = (days: number) => days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days`;

export function CheckInsCard({ alerts, lastDelivery, error, onOpen, onSettings }: {
  alerts: CheckInAlert[]; lastDelivery: { count: number; at: string } | null; error: string;
  onOpen: (alert: CheckInAlert) => void; onSettings: () => void;
}) {
  const title = useId();
  return <section className="check-ins-card" aria-labelledby={title}>
    <header><div><h2 id={title}>Check-ins</h2><p>{alerts.length} {alerts.length === 1 ? "alert" : "alerts"} · Only on this device</p></div>
      <button className="check-ins-link" type="button" onClick={onSettings}><Glyph name="moon"/>Quiet hours</button></header>
    {error ? <p role="status">{error}</p> : alerts.length > 0 && <ul>{alerts.map(alert => {
      const bill = alert.kind === "bill", category = alert.kind === "category";
      return <li key={alert.id}><button className="check-in-row" type="button" onClick={() => onOpen(alert)}>
        <span className={bill || category ? "check-in-tile warning" : "check-in-tile"}><Glyph name={bill ? "calendar" : category ? "warning" : "pages"}/></span>
        <span><small className={bill || category ? "check-in-label warning" : "check-in-label"}>{bill ? billTiming(alert.daysUntilDue) : category ? `${percent(alert.forecast, alert.allocation)} of allocation` : "Draft in To check"}</small>
          <strong>{bill ? alert.description : category ? alert.name : "Month close"}</strong>
          <small>{bill ? <>{displayDate(alert.dueDate)} · <span className="money">{money(alert.amount)}</span></> :
            category ? <><span className="money">{money(alert.forecast)}</span> of <span className="money">{money(alert.allocation)}</span> · Forecast</> :
            `${displayDate(alert.endDate)} · Awaiting your approval`}</small></span>
        <span className="check-in-next"><Glyph name="chevron"/></span>
      </button></li>;
    })}</ul>}
    {lastDelivery && <footer><Glyph name="clock"/>{lastDelivery.count} {lastDelivery.count === 1 ? "alert" : "alerts"} held during quiet hours · Delivered at {clock(lastDelivery.at)}</footer>}
  </section>;
}

export function CheckInsBoard({ alerts, lastDelivery, error, onOpen, onSettings }: {
  alerts: CheckInAlert[]; lastDelivery: { count: number; at: string } | null; error: string;
  onOpen: (alert: CheckInAlert) => void; onSettings: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const count = alerts.length;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  const label = error ? "Check-ins need attention" : count > 0 ? `Check-ins, ${count} ${count === 1 ? "alert" : "alerts"}` : "Check-ins";
  return <>
    <button type="button" className="outline-button board-check-ins-pill" aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)}>
      Check-ins {count > 0 && <span>{count}</span>}
    </button>
    <dialog
      ref={dialog}
      className="board-check-ins-dialog"
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      onClose={() => setOpen(false)}
    >
      <div hidden id={titleId}>Check-ins</div>
      <CheckInsCard alerts={alerts} lastDelivery={lastDelivery} error={error} onOpen={alert => { setOpen(false); onOpen(alert); }} onSettings={() => { setOpen(false); onSettings(); }} />
    </dialog>
  </>;
}

function Destination({ eyebrow, title, subtitle, onBack, children }: {
  eyebrow: string; title: string; subtitle: React.ReactNode; onBack: () => void; children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section className="check-in-destination">
    <button type="button" className="check-ins-link" onClick={onBack}><Glyph name="back"/>Back to Check-ins</button>
    <header><p>{eyebrow}</p><h1 ref={heading} tabIndex={-1}>{title}</h1>{subtitle}</header>
    <div className="check-in-detail-grid">{children}</div>
  </section>;
}

export function CheckInRecord({ alert, budget, onBack }: {
  alert: Extract<CheckInAlert, { kind: "bill" | "category" }>; budget: Budget; onBack: () => void;
}) {
  const period = alert.target.projectId === budget.id
    ? [budget, ...(budget.periods ?? [])].find(item => periodId(item) === alert.target.period) : undefined;
  if (alert.kind === "bill") {
    const entry = period?.expenses.find(item => item.id === alert.target.recordId);
    const category = period?.categories.find(item => item.id === entry?.categoryId)?.name;
    if (entry) return <Destination eyebrow={category ? `Insights / ${category}` : "Insights"} title={entry.description}
      subtitle={<p className="check-in-record-warning"><Glyph name="calendar"/>{billTiming(alert.daysUntilDue)}</p>} onBack={onBack}>
      <section className="check-in-paper"><h2>Bill details</h2><p className="check-in-record-amount money">{money(entry.amount)}</p>
        <dl className="check-in-values"><div><dt>Due date</dt><dd>{displayDate(entry.date)}</dd></div><div><dt>Category</dt><dd>{category ?? "Not set"}</dd></div><div><dt>Stage</dt><dd><SignalStage stage={entry.status}/></dd></div></dl>
      </section>
      <aside className="check-in-paper check-in-side"><h2>Check-in</h2><p>TabCheck flags unpaid bills due within 3 days.</p><p className="check-in-aside-note"><Glyph name="lock"/>Nothing was paid or recorded.</p></aside>
    </Destination>;
  } else {
    const category = period?.categories.find(item => item.id === alert.target.recordId);
    if (period && category) {
      const amounts = totals({ ...budget, ...period }, category.id);
      const ratio = category.amount > 0 ? amounts.forecast / category.amount : 0;
      return <Destination eyebrow={`Today / ${budget.name}`} title={category.name}
        subtitle={<p className="check-in-record-warning"><Glyph name="warning"/>{category.amount > 0 ? `${percent(amounts.forecast, category.amount)} of allocation` : "Allocation not set"}</p>} onBack={onBack}>
        <section className="check-in-paper"><h2>Category details</h2><p className="check-in-record-amount money">{money(Math.abs(amounts.left))} <span>{amounts.left < 0 ? "over" : "left"}</span></p>
          <div className="check-in-meter" role="img" aria-label={`Forecast: ${money(amounts.forecast)} of ${money(category.amount)}`}><span style={{ width: `${Math.min(1, Math.max(0, ratio)) * 100}%` }}/></div>
          <dl className="check-in-values"><div><dt>Allocation</dt><dd className="money">{money(category.amount)}</dd></div><div><dt>Paid</dt><dd className="money">{money(amounts.spent)}</dd></div><div><dt>Committed</dt><dd className="money">{money(amounts.committed)}</dd></div></dl>
        </section>
        <aside className="check-in-paper check-in-side"><h2>Check-in</h2><p>Forecast spending is <span className="money">{money(amounts.forecast)}</span> (paid, committed and planned). TabCheck flags categories at 80% of allocation or more.</p><p className="check-in-aside-note"><Glyph name="lock"/>Nothing was changed.</p></aside>
      </Destination>;
    }
  }
  return <Destination eyebrow="Check-ins" title="Record unavailable" subtitle="This record is no longer in the book." onBack={onBack}>{null}</Destination>;
}

export function QuietHoursPage({ settings, lastDelivery, onSave, onBack }: {
  settings: QuietHours | null; lastDelivery: { count: number; at: string } | null;
  onSave: (value: QuietHours | null) => void; onBack: () => void;
}) {
  const toggle = useId();
  const [enabled, setEnabled] = useState(Boolean(settings));
  const [start, setStart] = useState(settings?.start ?? "22:00");
  const [end, setEnd] = useState(settings?.end ?? "07:00");
  const [error, setError] = useState("");
  return <Destination eyebrow="Check-in settings" title="Quiet hours" subtitle={<p>Only on this device · Uses your local time</p>} onBack={onBack}>
    <form className="check-in-paper" onSubmit={event => {
      event.preventDefault();
      if (enabled && start === end) { setError("Choose different start and end times."); return; }
      try { onSave(enabled ? { start, end } : null); onBack(); }
      catch { setError("Quiet hours could not be saved on this device."); }
    }}>
      <div className="check-in-switch"><div><label htmlFor={toggle}>Pause alerts</label><small>Every day</small></div>
        <input id={toggle} type="checkbox" role="switch" checked={enabled} onChange={event => setEnabled(event.target.checked)}/></div>
      <div className="check-in-times"><label>From<input type="time" required disabled={!enabled} value={start} onChange={event => setStart(event.target.value)}/></label><label>Until<input type="time" required disabled={!enabled} value={end} onChange={event => setEnd(event.target.value)}/></label></div>
      <button className="primary check-in-primary" type="submit"><Glyph name="check"/>Save quiet hours</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
    <aside className="check-in-paper check-in-side"><h2>After quiet hours</h2><p>TabCheck holds alerts during quiet hours. When they end, alerts that still apply appear in Today → Check-ins.</p>
      {lastDelivery && <div className="check-in-delivery"><Glyph name="clock"/><span><strong>Last delivery</strong><small>{displayDate(localDate(new Date(lastDelivery.at)))}, {clock(lastDelivery.at)} · {lastDelivery.count} held</small></span></div>}
    </aside>
  </Destination>;
}

export function MonthCloseReview({ draft, label, error, saving, onApprove, onDiscard, onCategory }: {
  draft: MonthCloseDraft; label: string; error: string | null; saving: boolean; onApprove: () => void;
  onDiscard: () => void; onCategory: (category: MonthCloseDraft["summary"]["flaggedCategories"][number]) => void;
}) {
  const { summary } = draft;
  return <article className="check-in-detail-grid month-close-review">
    <section className="check-in-paper">
      <p className="capture-brow check-in-aside-note"><Glyph name="pages"/>On-device draft · 1 batch</p><h2>{label} month close</h2>
      <p className="check-in-subtitle">{displayDate(summary.startDate)} – {displayDate(summary.endDate)} · USD</p>
      <dl className="check-in-values">{([["Approved budget", summary.approved], ["Paid", summary.paid], ["Still committed", summary.committed], [summary.roomLeft !== null && summary.roomLeft < 0 ? "Over by" : "Left to spend", summary.roomLeft]] as const)
        .map(([name, amount]) => <div key={name}><dt>{name}</dt><dd className={amount === null ? undefined : "money"}>{amount === null ? "Not set" : money(Math.abs(amount))}</dd></div>)}</dl>
      {summary.flaggedCategories.length > 0 && <ul className="check-in-month-flags">{summary.flaggedCategories.map(category =>
        <li key={category.categoryId}><Glyph name="warning"/><span>{category.name} reached {percent(category.forecast, category.allocation)} of its allocation.<br/>
          <button type="button" className="check-ins-link" onClick={() => onCategory(category)}>View category <Glyph name="chevron"/></button></span></li>)}</ul>}
    </section>
    <aside className="check-in-paper check-in-side"><h2>Review &amp; approve</h2><p>Approval saves the whole summary. It does not change entries, budgets or balances.</p>
      {error ? <p className="error">{error}</p> :
        <button type="button" className="primary check-in-primary" disabled={saving} onClick={onApprove}><Glyph name="check"/>Approve &amp; save summary</button>}
      <button type="button" className="outline-button" disabled={saving} onClick={onDiscard}>Dismiss draft</button>
    </aside>
  </article>;
}
