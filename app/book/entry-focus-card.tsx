"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ActivityEntry } from "./money-types.mjs";
import { STAGE_LABELS } from "./money-types.mjs";
import {
  UNDO_MS, deleteEntry, editEntry, focusModel, moveEntry, undoActivity,
  type EntryChange, type FocusModel, type StreamBook,
} from "./breakdown-model.mjs";
import { SignalIcon } from "./signal-display";
import "./entry-focus-card.css";

/** What the card hands back to its host. The host stores `book`. `activity` is already inside `book.activityLog`. */
export type BookChange<B extends StreamBook = StreamBook> = EntryChange<B> & { undone: boolean };

export interface EntryFocusCardProps<B extends StreamBook = StreamBook> {
  entryId: string;
  /** Added prop: the card reads everything from this book. */
  book: B;
  /** Added prop: called when the card should go away. */
  onClose?: () => void;
  /**
   * Added prop: called after Edit, Move, Delete and Undo with the next book and the log row.
   * Without it the card is read-only and hides Edit, Move and Delete.
   */
  onBookChange?: (change: BookChange<B>) => void;
}

type Toast = { activity: ActivityEntry; text: string; failed?: boolean };

function UndoToast({ toast, onUndo, onExpire }: { toast: Toast; onUndo: () => void; onExpire: () => void }) {
  const expire = useRef(onExpire);
  useEffect(() => { expire.current = onExpire; });
  useEffect(() => {
    const timer = window.setTimeout(() => expire.current(), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);
  return <div className="tc-undo-toast" role={toast.failed ? "alert" : "status"}>
    <span>{toast.text}</span>
    {!toast.failed && <button type="button" onClick={onUndo}>Undo</button>}
  </div>;
}

const stageKind = (model: FocusModel) => (model.kind === "income" ? "income" : model.kind === "spend" ? model.stage : "category");

export function EntryFocusCard<B extends StreamBook>({ entryId, book, onClose, onBookChange }: EntryFocusCardProps<B>) {
  const model = useMemo(() => focusModel(book, entryId), [book, entryId]);
  const [mode, setMode] = useState<"view" | "edit" | "move">("view");
  const [error, setError] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [gone, setGone] = useState(false);
  const [draft, setDraft] = useState({ description: "", amount: "", date: "", status: "" });
  const [categoryId, setCategoryId] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const latest = useRef(book);
  useEffect(() => { latest.current = book; });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !gone) onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [gone, onClose]);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    heading.current?.focus({ preventScroll: true });
    return () => { trigger?.focus?.({ preventScroll: true }); };
  }, []);

  const apply = (change: EntryChange<B> | null, text: string, remove = false) => {
    if (!change) { setMode("view"); return; }
    onBookChange?.({ ...change, undone: false });
    setToast({ activity: change.activity, text });
    setGone(remove);
    setMode("view");
    setError("");
  };
  const attempt = (run: () => void) => {
    try { run(); } catch (problem) { setError(problem instanceof Error ? problem.message : "That change could not be saved."); }
  };
  const canChange = Boolean(onBookChange);

  const startEdit = () => {
    if (!model) return;
    const entry = model.entry;
    setDraft({ description: model.title, amount: String(entry.amount), date: entry.date, status: model.stage });
    setError("");
    setMode("edit");
  };
  const startMove = () => { setCategoryId(model?.categoryId ?? ""); setError(""); setMode("move"); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    attempt(() => apply(editEntry(book, entryId, {
      description: draft.description, amount: Number(draft.amount), date: draft.date, status: draft.status as never,
    }), `Saved changes to ${draft.description.trim()}`));
  };
  const remove = () => {
    if (!model) return;
    attempt(() => apply(deleteEntry(book, entryId), `Removed ${model.title} · ${model.tiles[0].value}`, true));
  };
  const undo = () => {
    if (!toast) return;
    const result = undoActivity(latest.current, toast.activity);
    if (result.status === "undone") {
      onBookChange?.({ book: result.book, activity: result.activity, undone: true });
      setToast(null);
      if (gone) onClose?.();
    } else {
      setToast({ ...toast, failed: true, text: "This entry changed since. Undo it from the activity log." });
    }
  };
  const expire = () => { setToast(null); if (gone) onClose?.(); };

  const toastNode = toast && <UndoToast toast={toast} onUndo={undo} onExpire={expire}/>;
  if (gone) return toastNode || null;
  if (!model) {
    return <section className="tc-ef" role="dialog" aria-label="Entry detail">
      <h2 ref={heading} tabIndex={-1}>This entry is no longer in the book</h2>
      <div className="tc-ef-actions"><button type="button" onClick={onClose}>Close</button></div>
      {toastNode}
    </section>;
  }

  const current = model.steps.findIndex(step => step.state === "current");
  const stages = model.kind === "income" ? (["expected", "received"] as const) : (["planned", "committed", "paid"] as const);
  return <>
    <section className="tc-ef" role="dialog" aria-label="Entry detail" data-toast={toast ? "" : undefined}>
      <header className="tc-ef-head">
        <span className="tc-ef-glyph" aria-hidden="true"><SignalIcon kind={stageKind(model)} size={22}/></span>
        <div>
          <h2 ref={heading} tabIndex={-1}>{model.title}</h2>
          <p>{model.stageLabel}</p>
        </div>
        {onClose && <button type="button" className="tc-ef-close" aria-label="Close" onClick={onClose}>×</button>}
      </header>
      <dl className="tc-ef-tiles">
        {model.tiles.map(tile => <div key={tile.key} className="tc-ef-tile" data-tile={tile.key}>
          <dt>{tile.label}</dt>
          <dd>{tile.value}</dd>
        </div>)}
      </dl>
      {model.overText && <p className="tc-ef-over" role="status"><SignalIcon kind="warning" size={16}/>{model.overText}</p>}
      <div className="tc-ef-progress" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={stages.length} aria-valuenow={current + 1}
        aria-valuetext={`${model.stageLabel}, step ${current + 1} of ${stages.length}`}>
        <ol>
          {model.steps.map(step => <li key={step.stage} data-state={step.state}>
            <span className="tc-ef-bar" aria-hidden="true"/>
            <span>{STAGE_LABELS[step.stage]}</span>
          </li>)}
        </ol>
      </div>
      {mode === "edit" && <form className="tc-ef-form" onSubmit={save}>
        <label>Description<input value={draft.description} maxLength={100} required onChange={event => setDraft({ ...draft, description: event.target.value })}/></label>
        <label>Amount<input value={draft.amount} inputMode="decimal" required onChange={event => setDraft({ ...draft, amount: event.target.value })}/></label>
        <label>Date<input type="date" value={draft.date} required onChange={event => setDraft({ ...draft, date: event.target.value })}/></label>
        {model.kind !== "card_payment" && model.kind !== "transfer" && <label>Stage
          <select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
            {stages.map(stage => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
          </select>
        </label>}
        {error && <p className="tc-ef-error" role="alert">{error}</p>}
        <div className="tc-ef-actions">
          <button type="button" onClick={() => { setMode("view"); setError(""); }}>Cancel</button>
          <button type="submit" data-primary>Save</button>
        </div>
      </form>}
      {mode === "move" && <form className="tc-ef-form" onSubmit={event => {
        event.preventDefault();
        attempt(() => {
          const target = book.categories.find(category => category.id === categoryId);
          apply(categoryId === model.categoryId ? null : moveEntry(book, entryId, categoryId), `Moved ${model.title} to ${target?.name ?? "another category"}`);
        });
      }}>
        <label>Move to category
          <select value={categoryId} onChange={event => setCategoryId(event.target.value)}>
            {book.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        {error && <p className="tc-ef-error" role="alert">{error}</p>}
        <div className="tc-ef-actions">
          <button type="button" onClick={() => { setMode("view"); setError(""); }}>Cancel</button>
          <button type="submit" data-primary>Move</button>
        </div>
      </form>}
      {mode === "view" && canChange && <div className="tc-ef-actions">
        {model.canEdit && <button type="button" onClick={startEdit}>Edit</button>}
        {model.canMove && <button type="button" onClick={startMove}>Move</button>}
        <button type="button" data-danger onClick={remove}>Delete</button>
      </div>}
      {mode === "view" && canChange && <p className="tc-ef-undo-hint">Delete can be undone for 5 seconds</p>}
      {mode === "view" && error && <p className="tc-ef-error" role="alert">{error}</p>}
    </section>
    {toastNode}
  </>;
}

export default EntryFocusCard;
