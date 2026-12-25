"use client";

import { useEffect, useRef, useState } from "react";
import { displayDate, money, type Budget } from "./model.mjs";
import { quickAddDate } from "./quick-add-model.mjs";
import { agentCardBlockers, type Draft, type DraftInput, type DraftReview } from "./draft-queue-model.mjs";
import type { MonthCloseDraft } from "./check-in-model.mjs";
import { MonthCloseReview } from "./check-ins";
import type { LocalReceipt } from "./receipt-files.mjs";
import ReceiptAiScanPanel from "./receipt-ai-scan";
import { applyReceiptCaptureScan, receiptDateForEntry } from "./receipt-ai-model.mjs";
import "./capture-sheet.css";

export type CaptureSource = "receipt" | "statement" | "paste" | "agent";
const sources = {
  receipt: { label: "Receipt photo", hint: "Scan for amount, date and payee.", glyph: "photo" },
  statement: { label: "Statement file", hint: "Read a CSV or PDF on this device.", glyph: "file" },
  paste: { label: "Pasted text", hint: "Turn invoice or payment details into a draft.", glyph: "text" },
  agent: { label: "Agent message", hint: "Send a prompt to a connected provider.", glyph: "agent" },
  "agent-card": { label: "AI suggestion", hint: "Review the category or date before approving.", glyph: "agent" },
} as const;

function bookDateLabel(value?: string) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

export function CaptureGlyph({ name }: { name: string }) {
  const paths: Record<string, string> = {
    photo: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15 8h2",
    file: "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6",
    text: "M4 4h16v12H9l-5 4z M8 8h8 M8 12h6",
    agent: "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z",
    arrow: "M4 12h16m-6-6 6 6-6 6",
    next: "m9 6 6 6-6 6",
    back: "M20 12H4m6 6-6-6 6-6",
    check: "m4 12 5 5L20 6",
    lock: "M6 10h12v11H6z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3",
    plus: "M12 5v14M5 12h14",
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

export function CaptureSheet({ budget, source, onSource, onStage, onClose, onQuickAdd, initialReceipt }: {
  budget: Budget; source: "choose" | "receipt" | "paste"; onSource: (kind: CaptureSource) => void;
  onStage: (input: DraftInput, assets?: LocalReceipt[]) => Promise<void>; onClose: () => void; onQuickAdd: () => void;
  initialReceipt?: File;
}) {
  const dialog = useRef<HTMLDialogElement>(null), photoInput = useRef<HTMLInputElement>(null);
  const alive = useRef(false);
  const [photo, setPhoto] = useState<LocalReceipt | null>(null);
  const [busy, setBusy] = useState(!!initialReceipt), [scanBusy, setScanBusy] = useState(false), [error, setError] = useState("");
  const [text, setText] = useState("");
  const [descriptionOverride, setDescription] = useState<string>();
  const [amountOverride, setAmount] = useState<string>();
  const [dateOverride, setDate] = useState<string>();
  const [defaultDate] = useState(() => quickAddDate(budget));
  const pastedText = source === "paste" ? text : "";
  const description = descriptionOverride ?? pastedText.trim().split(/\r?\n/, 1)[0].slice(0, 100);
  const amount = amountOverride ?? (/\$\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/.exec(pastedText)?.[1].replaceAll(",", "") ?? "");
  const date = dateOverride ?? /\b\d{4}-\d{2}-\d{2}\b/.exec(pastedText)?.[0] ?? defaultDate;
  const [categoryId, setCategory] = useState(budget.categories[0]?.id ?? "");
  const [status, setStatus] = useState<"planned" | "committed" | "paid">("planned");
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement as HTMLElement | null;
    alive.current = true;
    window.scrollTo(0,0);
    element.show();
    return () => { alive.current = false; element.close(); trigger?.focus({preventScroll:true}); };
  }, []);
  useEffect(() => {
    if (!initialReceipt) return;
    let current = true;
    void import("./receipt-storage").then(({prepareReceipt}) => prepareReceipt(initialReceipt)).then(next => {
      if (current) setPhoto(next);
    }).catch(problem => {
      if (current) setError(problem instanceof Error ? problem.message : "Could not open this photo.");
    }).finally(() => {
      if (current) setBusy(false);
    });
    return () => { current = false; };
  }, [initialReceipt]);
  async function choosePhoto(file?: File) {
    if (!file || busy) return;
    onSource("receipt"); setBusy(true); setError(""); setPhoto(null);
    try {
      const {prepareReceipt} = await import("./receipt-storage");
      const next = await prepareReceipt(file);
      if (alive.current) setPhoto(next);
    } catch (problem) { if (alive.current) setError(problem instanceof Error ? problem.message : "Could not open this photo."); }
    finally { if (alive.current) setBusy(false); }
  }
  async function stage(scanned?: { vendor: string; date: string; total: number }) {
    if (busy) return;
    setError(""); setBusy(true);
    try {
      const nextDate = scanned ? receiptDateForEntry(date, scanned.date, dateOverride !== undefined) : date;
      const current = { description, amount: Number(amount), date: nextDate, categoryId, status };
      const entry = scanned ? applyReceiptCaptureScan(current, { ...scanned, date: nextDate }) : current;
      if (!entry.description.trim() || !categoryId || !entry.date || !Number.isFinite(entry.amount) || entry.amount <= 0)
        throw new Error("Add a description, category, date and positive amount before review.");
      if (source === "receipt" && photo) await onStage({kind: "receipt", entry, assets: [photo.meta]}, [photo]);
      else if (source === "paste") await onStage({kind: "paste", entry, text});
    } catch (problem) { setError(problem instanceof Error ? problem.message : "The draft could not be kept."); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="capture-dialog capture-panel" aria-labelledby="capture-title" onCancel={event => { event.preventDefault(); if (!busy && !scanBusy) onClose(); }}>
    <header className="capture-head">
      <div><p className="capture-brow">{budget.name}</p><h1 id="capture-title">{source === "choose" ? "Capture" : sources[source].label}</h1><p>Nothing enters the book until you approve it.</p></div>
      <button type="button" className="outline-button" disabled={busy || scanBusy} onClick={onClose}>Close</button>
    </header>
    <div className="capture-panes"><section>
      <input type="file" hidden ref={photoInput} aria-label="Choose receipt photo" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={event => {void choosePhoto(event.target.files?.[0]); event.target.value = "";}}/>
      {source === "choose" ? <div className="capture-choices">{(Object.keys(sources) as CaptureSource[]).map(kind => <button key={kind} type="button" className="capture-choice" onClick={() => kind === "receipt" ? photoInput.current?.click() : onSource(kind)}>
        <span className="capture-glyph"><CaptureGlyph name={sources[kind].glyph}/></span><span><strong>{sources[kind].label}</strong><small>{sources[kind].hint}</small></span><CaptureGlyph name="arrow"/>
      </button>)}</div> : <form className="capture-form" onSubmit={event => {event.preventDefault(); void stage();}}>
        {source === "receipt" && <>
          <button type="button" className="outline-button" disabled={busy || scanBusy} onClick={() => photoInput.current?.click()}>{busy && !photo ? "Preparing photo…" : photo ? "Choose another photo" : "Choose photo"}</button>
          {photo && <ReceiptAiScanPanel inline key={photo.meta.id} receipt={photo} disabled={busy} onBusy={setScanBusy} onApply={scan => {
            const nextDate = receiptDateForEntry(date, scan.date, dateOverride !== undefined);
            setDescription(scan.vendor); setAmount(String(scan.total)); if (dateOverride === undefined) setDate(nextDate); void stage(scan);
          }}/>}
        </>}
        {source === "paste" && <label className="field">Invoice or payment text<textarea rows={4} maxLength={20000} required value={text} onChange={event => setText(event.target.value)}/></label>}
        <label className="field">Description<input required maxLength={100} value={description} onChange={event => setDescription(event.target.value)}/></label>
        <div className="capture-fields"><label className="field">Amount<input type="number" inputMode="decimal" min=".01" max="1000000000" step=".01" required value={amount} onChange={event => setAmount(event.target.value)}/></label>
          <label className="field">Date<input type="date" required value={date} onChange={event => setDate(event.target.value)}/></label>
          <label className="field">Category<select required value={categoryId} onChange={event => setCategory(event.target.value)}>{budget.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label className="field">Stage<select value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="planned">Planned</option><option value="committed">Committed</option><option value="paid">Paid</option></select></label></div>
        <button type="submit" className="primary" disabled={busy || scanBusy || (source === "receipt" && !photo)}>Review draft</button>
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
      <p className="capture-lock"><CaptureGlyph name="lock"/><span>Files stay on this device unless you choose to send a scan.</span></p>
    </section><aside className="capture-side"><h2>Quick Add stays separate</h2><p>For a spend you just paid, use the keypad and last-used category.</p>
      <button type="button" className="outline-button" disabled={busy || scanBusy} onClick={onQuickAdd}><CaptureGlyph name="plus"/>Add a spend</button>
    </aside></div>
  </dialog>;
}

function DraftPhoto({ id }: { id: string }) {
  const [url, setUrl] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    let alive = true, local = "";
    void import("./receipt-storage").then(({readReceipt}) => readReceipt(id)).then(blob => {
      if (alive) {local = URL.createObjectURL(blob); setUrl(local);}
    }).catch(problem => {if (alive) setError(problem instanceof Error ? problem.message : "Photo unavailable.");});
    return () => {alive = false; if (local) URL.revokeObjectURL(local);};
  }, [id]);
  return error ? <p role="alert">{error}</p> : url ? <img className="capture-receipt" src={url} alt="Captured receipt"/> : <p role="status">Opening photo…</p>;
}

export function ToCheck({ budget, bookName, actor, review, monthCloseTarget, loadingError, onClose, onApprove, onClassify, onReviewCard, onOpenSource, onDiscard, onCategory }: {
  budget: Budget; bookName: string; actor: string; review: DraftReview<Draft | MonthCloseDraft> | null; loadingError: string; onClose: () => void;
  onApprove: (ids: string[]) => Promise<void>; onClassify: (draft: Draft, categoryId: string) => Promise<void>;
  onReviewCard?: (draft: Draft, review: { categoryId?: string; date?: string }) => Promise<void>;
  onOpenSource: (id: string, name: string, format: "photo" | "pdf" | "email") => Promise<void>; onDiscard: (draft: Draft | MonthCloseDraft) => Promise<void>;
  monthCloseTarget: string | null;
  onCategory: (draft: MonthCloseDraft, category: MonthCloseDraft["summary"]["flaggedCategories"][number]) => void;
}) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false), [feedback, setFeedback] = useState(""), [error, setError] = useState("");
  const visible = review?.visible ?? [];
  const monthCloses = visible.filter(row => row.draft.kind === "month-close")
    .sort((a, b) => Number(b.draft.id === monthCloseTarget) - Number(a.draft.id === monthCloseTarget));
  const hasMonthClose = monthCloses.length > 0;
  const otherDrafts = visible.filter(row => row.draft.kind !== "month-close");
  const ready = otherDrafts.filter(row => !row.error && (row.draft.kind !== "agent-card" || agentCardBlockers(row.draft, budget).length === 0) && (row.draft.kind !== "native" || expanded.includes(row.draft.id))).map(row => row.draft.id);
  const blocked = otherDrafts.filter(row => row.error || (row.draft.kind === "agent-card" && agentCardBlockers(row.draft, budget).length > 0)).length;
  const needsPick = otherDrafts.filter(row => row.draft.kind === "agent-card" && agentCardBlockers(row.draft, budget).length > 0).length;
  const hasNative = otherDrafts.some(row => row.draft.kind === "native");
  async function updateDraft(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true); setError(""); setFeedback("");
    try { await action(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "The draft could not be updated."); }
    finally { setSaving(false); }
  }
  async function discard(draft: Draft | MonthCloseDraft) {
    if (saving) return;
    setSaving(true); setError(""); setFeedback("");
    try { await onDiscard(draft); setFeedback("Draft discarded. Nothing was saved to the book."); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "The draft was not discarded."); }
    finally { setSaving(false); }
  }
  async function approve(ids: string[]) {
    if (saving) return;
    setSaving(true); setError(""); setFeedback("");
    try { await onApprove(ids); setFeedback(ids.length === 1 ? "You approved one draft." : `You approved ${ids.length} visible drafts.`); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Nothing was approved."); }
    finally { setSaving(false); }
  }
  return <section className={hasMonthClose ? "capture-queue has-month-close" : "capture-queue"} aria-labelledby="capture-queue-title">
    {hasMonthClose && <button type="button" className="check-ins-link" onClick={onClose}><CaptureGlyph name="back"/>Back to Check-ins</button>}
    <header className="capture-head"><div><p className="capture-brow">{hasNative ? `${bookName} · ${budget.name}` : budget.name}</p><h1 id="capture-queue-title">To check</h1><p>{visible.length ? `${visible.length} draft${visible.length === 1 ? "" : "s"} · Nothing here is in your book.` : "No drafts to check for this period."}</p></div>
      {!hasMonthClose && <button type="button" className="outline-button" onClick={onClose}><CaptureGlyph name="back"/>Today</button>}</header>
    {feedback && <p role="status" className="capture-confirmation"><CaptureGlyph name="check"/>{feedback}</p>}
    {(loadingError || error) && <p role="alert" className="error">{loadingError || error}</p>}
    {monthCloses.map(({ draft, error }) => {
      if (draft.kind !== "month-close") return null;
      const label = new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" }).format(new Date(draft.summary.endDate));
      return <MonthCloseReview key={draft.id} draft={draft} label={label} error={error} saving={saving}
        onApprove={() => void approve([draft.id])} onDiscard={() => void discard(draft)} onCategory={category => onCategory(draft, category)}/>;
    })}
    <div className="capture-review-grid">{otherDrafts.map(({draft, changes, error}) => {
      if (draft.kind === "month-close") return null;
      const input = draft.kind === "receipt" || draft.kind === "paste" ? draft.entry : null;
      const entries = changes ? [...changes.expenses, ...changes.income] : [];
      const multiple = entries.length > 1;
      const first = changes?.expenses[0]?.after ?? input ?? changes?.income[0]?.after;
      const open = expanded.includes(draft.id);
      const native = draft.kind === "native" ? draft.intake : null;
      const source = draft.kind === "native"
        ? { label: draft.intake.kind === "share" ? `Share to TabCheck · ${{ photo: "Photo", pdf: "PDF", email: "Email" }[draft.intake.format]}` :
          draft.intake.kind === "part-payment" ? "Siri · Record part payment" : "Siri · Log spend", glyph: "file" }
        : sources[draft.kind] ?? sources.agent;
      const card = draft.kind === "agent-card" ? draft.intake.card : null;
      const blockers = draft.kind === "agent-card" ? agentCardBlockers(draft, budget) : [];
      const title = native ? native.kind === "share" ? native.name : native.description :
        card?.description ?? first?.description ?? (draft.kind === "statement" ? draft.request.account.label : draft.kind === "agent" ? draft.proposal.model : source.label);
      const amount = native ? native.kind === "share" ? null : native.cents / 100 : card?.amount ?? first?.amount ?? null;
      const currentBill = open && error && native?.kind === "part-payment"
        ? budget.expenses.find(entry => entry.id === native.entryId && (entry.status === "committed" || entry.status === "planned"))
        : null;
      const toggle = () => setExpanded(current => open ? current.filter(id => id !== draft.id) : [...current, draft.id]);
      return <article className={native ? "capture-draft capture-native-draft" : "capture-draft"} key={draft.id}>
        {native && <p className="capture-brow">{source.label}</p>}
        <div className="capture-draft-head"><div>{!native && <p className="capture-brow">{source.label} · {draft.kind === "agent" ? draft.proposal.id : draft.id.slice(0, 8)}</p>}<h2>{multiple && !native ? `${entries.length} entry changes` : title}</h2></div>{amount !== null && (!multiple || native) && <strong className="money">{money(amount)}</strong>}</div>
        {native ? <>
          <p className="capture-native-summary">{native.kind === "share" ? "Category and stage not set" :
            native.kind === "log-spend" ? "Review category before approving" : error ? "Review the open bill" :
              <>{money(native.openCents / 100)} open → {money((native.openCents - native.cents) / 100)} open if approved</>}</p>
          <button type="button" className="capture-native-disclosure" aria-expanded={open} onClick={toggle}>{native.kind === "share" ? "Source details" : "Proposed change"}<CaptureGlyph name="next"/></button>
        </> : <p className="capture-source"><CaptureGlyph name={source.glyph}/>{draft.kind === "agent" ? `${draft.proposal.provider} · ${draft.proposal.model}` : draft.kind === "agent-card" ? `${draft.intake.provider} · ${draft.intake.model}` : source.label}</p>}
        {draft.kind === "agent-card" && <>
          {draft.intake.needs.category && <p className="capture-note-change">{draft.intake.needs.category.reason === "missing" ? "No category given" : `Category not found: ${draft.intake.needs.category.original}`}</p>}
          {draft.intake.needs.category && <label className="field">Category<select
            value={draft.reviewedCategoryId && budget.categories.some(category => category.id === draft.reviewedCategoryId) ? draft.reviewedCategoryId : ""}
            disabled={saving} onChange={event => { const categoryId = event.target.value; if (categoryId) void updateDraft(() => onReviewCard?.(draft, { categoryId }) ?? Promise.resolve()); }}>
            <option value="">Choose a category</option>
            {(draft.intake.needs.category.reason === "ambiguous"
              ? budget.categories.filter(category => category.name.trim().toLowerCase() === draft.intake.needs.category!.original.trim().toLowerCase())
              : budget.categories).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>}
          {draft.intake.needs.date && <p className="capture-note-change">{draft.intake.needs.date.reason === "missing" ? "No date given. Pick one." : draft.intake.needs.date.reason === "outside" ? `${draft.intake.needs.date.original} is outside this book (${bookDateLabel(budget.startDate)} to ${bookDateLabel(budget.endDate)}). Pick a date inside it.` : `Couldn't read the date "${draft.intake.needs.date.original}". Pick one.`}</p>}
          {draft.intake.needs.date && <label className="field">Date<input type="date" min={budget.startDate} max={budget.endDate} value={draft.reviewedDate ?? ""} disabled={saving} onChange={event => { const date = event.target.value; if (date) void updateDraft(() => onReviewCard?.(draft, { date }) ?? Promise.resolve()); }} /></label>}
          {draft.intake.needs.date && (() => { const today = new Date(); const local = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`; return budget.startDate && budget.endDate && local >= budget.startDate && local <= budget.endDate ? <button type="button" className="outline-button" disabled={saving} onClick={() => void updateDraft(() => onReviewCard?.(draft, { date: local }) ?? Promise.resolve())}>Use today</button> : null; })()}
          {card?.kind === "allocation" && draft.reviewedCategoryId && <p className="capture-note-change">Sets {budget.categories.find(category => category.id === draft.reviewedCategoryId)?.name} to {money(card.amount)}. It replaces the current {money(budget.categories.find(category => category.id === draft.reviewedCategoryId)?.amount ?? 0)}.</p>}
        </>}
        {changes && (!native || open) && <>
          {(entries.length ? entries : input ? [{before:null,after:input}] : []).map(({before, after}, index) => <dl className="capture-changes" key={index}>
            {multiple && <div><dt>Entry</dt><dd>{after.description}</dd></div>}
            {"categoryId" in after && <div><dt>Category</dt><dd>{before && "categoryId" in before && before.categoryId !== after.categoryId ? `${budget.categories.find(item => item.id === before.categoryId)?.name ?? before.categoryId} → ` : ""}{budget.categories.find(item => item.id === after.categoryId)?.name ?? after.categoryId}</dd></div>}
            {"source" in after && after.source && <div><dt>Source</dt><dd>{after.source}</dd></div>}
            {"stream" in after && after.stream && <div><dt>Stream</dt><dd>{after.stream}</dd></div>}
            <div><dt>Stage</dt><dd className="capture-stage">{before && before.status !== after.status ? `${before.status} → ` : ""}{after.status}</dd></div>
            <div><dt>Date</dt><dd>{before && before.date !== after.date ? `${displayDate(before.date)} → ` : ""}{displayDate(after.date)}</dd></div>
            {(multiple || before && before.amount !== after.amount) && <div><dt>Amount</dt><dd className="money">{before && before.amount !== after.amount ? `${money(before.amount)} → ` : ""}{money(after.amount)}</dd></div>}
            {after.notes && before?.notes !== after.notes && <div><dt>Note</dt><dd>{after.notes}</dd></div>}
          </dl>)}
          {changes.categories.map(({before,after}) => <p key={after.id}>{after.name} allocation: {before ? `${money(before.amount)} → ` : ""}{money(after.amount)}</p>)}
          {changes.notes && <p className="capture-note-change">{changes.notes.after}</p>}
          <div className="capture-effect"><strong>Left to spend: {money(changes.totals.before.left)} → {money(changes.totals.after.left)}</strong><span>Forecast: {money(changes.totals.before.forecast)} → {money(changes.totals.after.forecast)}</span></div>
        </>}
        {open && native?.kind === "log-spend" && draft.kind === "native" && <label className="field">Category<select
          value={budget.categories.some(category => category.id === (draft.reviewedCategoryId ?? native.categoryId)) ? draft.reviewedCategoryId ?? native.categoryId : ""}
          disabled={saving} onChange={event => { const categoryId = event.target.value; void updateDraft(() => onClassify(draft, categoryId)); }}>
          <option value="" disabled>Choose a category</option>
          {budget.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>}
        {error && (!native || open) && <p className="error">{error}</p>}
        {(!native || open) && <div className="capture-actions">{!native && <button type="button" className="outline-button" aria-expanded={open} onClick={toggle}>View evidence</button>}
          {error ? <button type="button" className="secondary" disabled={saving} onClick={() => void discard(draft)}>Discard draft</button> :
            <><button type="button" className="secondary" disabled={saving || blockers.length > 0} onClick={() => void approve([draft.id])}><CaptureGlyph name="check"/>Approve item</button>
            {(draft.kind === "agent" || draft.kind === "agent-card") && <button type="button" className="outline-button" disabled={saving} onClick={() => void discard(draft)}>Discard draft</button>}</>}</div>}
        {open && <div className="capture-evidence">
          {native?.kind === "share" && <><p className="capture-note-change">{native.text ?? (native.attached ? `Shared ${native.format === "pdf" ? "PDF" : native.format} · Original attached` : native.name)}</p>
            {native.attached && <button type="button" className="outline-button" disabled={saving}
              onClick={() => void updateDraft(() => onOpenSource(native.id, native.name, native.format))}>Open original</button>}</>}
          {native?.kind === "log-spend" && <p className="capture-note-change">Spend draft · {money(native.cents / 100)} · {displayDate(native.date)}</p>}
          {native?.kind === "part-payment" && <p className="capture-note-change">{error
            ? <>Drafted payment: {money(native.cents / 100)}.{currentBill && <> Currently open: {money(currentBill.amount)}.</>}</>
            : <>Record {money(native.cents / 100)} against {money(native.openCents / 100)} open.</>} No money will be sent.</p>}
          {draft.kind === "receipt" && draft.assets?.map(asset => <DraftPhoto key={asset.id} id={asset.id}/>)}
          {draft.kind === "statement" && <ul>{draft.request.rows.filter(row => row.checked).map(row => <li key={row.id}>{row.originalDescription ?? row.description} · {displayDate(row.date)} · {money(row.amount)} · {row.sourceId}{row.decision === "skip" && " · Excluded from approval"}</li>)}</ul>}
          {draft.kind === "paste" && <p className="capture-note-change">{draft.text}</p>}
          {draft.kind === "agent" && <ul>{draft.proposal.operations.map((operation, index) => <li key={index}>{String(operation.type)} · {String(operation.description ?? operation.name ?? operation.note ?? operation.targetId ?? "")}{typeof operation.amount === "number" && <> · <span className="money">{money(operation.amount)}</span></>}{operation.type === "createExpectedIncome" && <>{typeof operation.source === "string" && operation.source.trim() && ` · Source: ${operation.source.trim()}`}{typeof operation.stream === "string" && operation.stream.trim() && ` · Stream: ${operation.stream.trim()}`}</>}</li>)}</ul>}
        </div>}
      </article>;
    })}</div>
    {needsPick > 0 && <p className="hint">{needsPick} {needsPick === 1 ? "item needs" : "items need"} a category or date first.</p>}
    {ready.length > 1 && <div className="capture-batch"><div><h2>Approve these {ready.length} drafts</h2><p>Approving as {actor}. All ready drafts save together or not at all.{blocked > 0 && ` ${blocked} blocked ${blocked === 1 ? "draft stays" : "drafts stay"} in To check.`}</p></div>
      <button type="button" className="primary" disabled={saving} onClick={() => void approve(ready)}><CaptureGlyph name="check"/>{!blocked && ready.length === 2 ? "Approve both" : blocked ? "Approve ready drafts" : "Approve visible"}</button></div>}
  </section>;
}
