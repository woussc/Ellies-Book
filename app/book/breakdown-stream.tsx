"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { money, displayDate } from "./model.mjs";
import {
  buildStream, isAllFilter, streamChips, toggleCategory, emptyFilter,
  type BreakdownFilter, type BreakdownItem, type StreamBook,
} from "./breakdown-model.mjs";
import EntryFocusCard, { type BookChange } from "./entry-focus-card";
import { SignalIcon } from "./signal-display";
import "./breakdown-stream.css";

export interface BreakdownStreamProps<B extends StreamBook = StreamBook> {
  book: B;
  filter: BreakdownFilter;
  onClose: () => void;
  /** Added prop: chip taps report here. Without it the stream keeps the chips itself, starting from `filter`. */
  onFilterChange?: (filter: BreakdownFilter) => void;
  /** Added prop: passed to the entry focus card for Edit, Move, Delete and Undo. Without it the card is read-only. */
  onBookChange?: (change: BookChange<B>) => void;
}

const Row = memo(function Row({ item, currency, onOpen }: { item: BreakdownItem; currency: string | undefined; onOpen: (id: string) => void }) {
  const kind = item.entry.entryKind ?? "spend";
  const glyph = kind === "spend" ? item.stage : "category";
  return <button type="button" className="tc-bd-row" data-stage={item.stage} data-over={item.overBy > 0 ? "" : undefined} onClick={() => onOpen(item.id)}>
    <span className="tc-bd-capsule" style={{ height: item.height }} aria-hidden="true"><SignalIcon kind={glyph} size={22}/></span>
    <span className="tc-bd-text">
      <span className="tc-bd-title">{item.entry.description}</span>
      <span className="tc-bd-sub">{item.categoryName} · {item.stageLabel}</span>
      {item.overBy > 0 && <span className="tc-bd-over"><SignalIcon kind="warning" size={14}/>Over by {money(item.overBy, currency)}</span>}
      {item.entry.surprise && <span className="tc-bd-surprise">Surprise</span>}
    </span>
    <span className="tc-bd-amount">{money(item.entry.amount, currency)}</span>
  </button>;
});

export function BreakdownStream<B extends StreamBook>({ book, filter, onClose, onFilterChange, onBookChange }: BreakdownStreamProps<B>) {
  const [local, setLocal] = useState<BreakdownFilter>(filter ?? emptyFilter());
  const active = onFilterChange ? filter : local;
  const [openId, setOpenId] = useState<string | null>(null);
  const change = (next: BreakdownFilter) => { setLocal(next); onFilterChange?.(next); };
  const groups = useMemo(() => buildStream(book, active), [book, active]);
  const chips = useMemo(() => streamChips(book, active), [book, active]);
  const all = isAllFilter(active);
  const selected = new Set(active?.categoryIds ?? []);
  const lastGroup = groups.length - 1;
  // Esc goes up one level. While the focus card is open, Esc closes the card first.
  useEffect(() => {
    if (openId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openId, onClose]);

  const sectionMarkup = <section className="tc-bd" aria-labelledby="tc-bd-title" data-focus-open={openId ? "" : undefined}>
    <header className="tc-bd-head">
      <button type="button" className="tc-bd-back" aria-label="Back" onClick={onClose}>‹</button>
      <h2 id="tc-bd-title">Entries by date</h2>
    </header>
    <div className="tc-bd-chips" role="group" aria-label="Filter by category">
      <button type="button" className="tc-bd-chip" aria-pressed={all} onClick={() => change(emptyFilter())}>All</button>
      {chips.map(chip => <button type="button" key={chip.id} className="tc-bd-chip" aria-pressed={selected.has(chip.id)} onClick={() => change(toggleCategory(active, chip.id))}>{chip.label}</button>)}
    </div>
    {groups.length === 0
      ? <p className="tc-bd-empty">{all ? "No entries yet." : "No entries in these categories."}</p>
      : <div className="tc-bd-stream">
        {groups.map((group, groupIndex) => <section key={group.date} className="tc-bd-group" aria-label={displayDate(group.date)}>
          <h3 className="tc-bd-date" data-first={groupIndex === 0 ? "" : undefined}>{displayDate(group.date)}</h3>
          <ul className="tc-bd-list">
            {group.items.map((item, index) => <li key={item.id} className="tc-bd-item"
              data-first={groupIndex === 0 && index === 0 ? "" : undefined}
              data-last={groupIndex === lastGroup && index === group.items.length - 1 ? "" : undefined}>
              <Row item={item} currency={book.bookCurrency} onOpen={setOpenId}/>
            </li>)}
          </ul>
        </section>)}
      </div>}
  </section>;
  // Render entry focus card outside the blurred parent using a portal.
  return <>
    {sectionMarkup}
    {openId && typeof document !== 'undefined' && createPortal(
      <EntryFocusCard entryId={openId} book={book} onBookChange={onBookChange} onClose={() => setOpenId(null)}/>,
      document.body
    )}
  </>;
}

export default BreakdownStream;
