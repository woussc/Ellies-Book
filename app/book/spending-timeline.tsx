import { useState } from 'react';
import { localDate, money, STAGE_LABELS, type Budget, type Expense } from './model.mjs';
import { displayDate } from './repeat-entry';
import { SignalIcon } from './signal-display';
import { reconciliationCandidates, spendingTimeline, timelineCalendarMonths, type TimelineCalendarCell, type TimelineDay } from './spending-timeline-model.mjs';
import './spending-timeline.css';

// L3 mounts these from here or from their own files. Props only; neither reads the shell.
export { BreakdownStream, type BreakdownStreamProps } from './breakdown-stream';
export { EntryFocusCard, type EntryFocusCardProps, type BookChange } from './entry-focus-card';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'narrow', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const stages = ['planned', 'committed', 'paid'] as const;
const stageLabel = STAGE_LABELS;

function parseDay(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function dayDescription(day: TimelineDay) {
  const amounts = stages.filter(stage => day.amounts[stage] > 0).map(stage => `${stageLabel[stage]} ${money(day.amounts[stage])}`);
  return `${displayDate(day.date)}: ${day.count} ${day.count === 1 ? 'entry' : 'entries'}${amounts.length ? ` — ${amounts.join(', ')}` : ''}${day.repeatCount ? ` — ${day.repeatCount} repeating` : ''}`;
}

function EntryChip({ entry }: { entry: Expense }) {
  return <span className={`timeline-entry-chip timeline-${entry.status}`}>
    <SignalIcon kind={entry.status} size={12}/>
    <span>{entry.description}</span>
    <strong className="money">{money(entry.amount)}</strong>{entry.repeatId && <em className="timeline-entry-repeat" title="Repeating entry">↻</em>}
  </span>;
}

function TimelineStrip({ timeline, selectedDate, onSelectDate }: { timeline: TimelineDay[]; selectedDate: string | null; onSelectDate: (date: string | null) => void }) {
  const today = localDate();
  return <div className="timeline-strip-scroll" aria-label="Period timeline">
    <div className="timeline-strip">
      {timeline.map(day => {
        const selected = selectedDate === day.date, content = <>
          <span className="timeline-weekday">{weekday.format(parseDay(day.date))}</span>
          <strong>{Number(day.date.slice(8))}</strong>
          <span className="timeline-dots" aria-hidden="true">{stages.map(stage => day.amounts[stage] > 0 && <i key={stage} className={`timeline-dot timeline-${stage}`}/>)}{day.repeatCount > 0 && <em title="Repeating entry">↻</em>}</span>
        </>;
        if (!day.count) return <span key={day.date} aria-hidden="true" className={`timeline-day timeline-empty-day${day.date === today ? ' today' : ''}`}>{content}</span>;
        return <button type="button" key={day.date} className={`timeline-day${selected ? ' selected' : ''} has-entries${day.date === today ? ' today' : ''}`} aria-pressed={selected} aria-label={dayDescription(day)} onClick={() => onSelectDate(selected ? null : day.date)}>{content}</button>;
      })}
    </div>
  </div>;
}

function CalendarCell({ cell, selectedDate, onSelectDate }: { cell: TimelineCalendarCell; selectedDate: string | null; onSelectDate: (date: string | null) => void }) {
  const day = cell.day, selected = selectedDate === cell.date, today = localDate() === cell.date;
  if (!cell.inPeriod || !cell.inMonth) return <div className={`timeline-calendar-cell outside${cell.inMonth ? '' : ' other-month'}`} aria-hidden="true"><span>{Number(cell.date.slice(8))}</span></div>;
  const visible = day.entries.slice(0, 2);
  return <button type="button" className={`timeline-calendar-cell${selected ? ' selected' : ''}${today ? ' today' : ''}${cell.inMonth ? '' : ' other-month'}`} aria-pressed={selected} aria-label={dayDescription(day)} onClick={() => onSelectDate(selected ? null : cell.date)}>
    <span className="timeline-calendar-date">{Number(cell.date.slice(8))}</span>
    <span className="timeline-calendar-entries">
      {visible.map(entry => <EntryChip key={entry.id} entry={entry}/>)}
      {day.count > visible.length && <span className="timeline-more">+{day.count - visible.length} more</span>}
    </span>
    {(day.impact > 0 || day.amounts.planned > 0) && <span className="timeline-calendar-total money">
      {day.impact > 0 && money(day.impact)}
      {day.impact > 0 && day.amounts.planned > 0 && ' · '}
      {day.amounts.planned > 0 && `${money(day.amounts.planned)} plan`}
    </span>}
  </button>;
}

function TimelineCalendar({ budget, selectedDate, onSelectDate }: { budget: Budget; selectedDate: string | null; onSelectDate: (date: string | null) => void }) {
  const months = timelineCalendarMonths(budget);
  return <div className="timeline-calendar-stack">
    {months.map(month => <section className="timeline-calendar-month" key={month.key} aria-label={monthName.format(Date.parse(`${month.key}-01T00:00:00Z`))}>
      <h3>{monthName.format(Date.parse(`${month.key}-01T00:00:00Z`))}</h3>
      <div className="timeline-calendar-weekdays" aria-hidden="true">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => <span key={index}>{day}</span>)}</div>
      <div className="timeline-calendar-grid">
        {month.weeks.flat().map(cell => <CalendarCell key={cell.date} cell={cell} selectedDate={selectedDate} onSelectDate={onSelectDate}/>)}
      </div>
    </section>)}
  </div>;
}


export function ReconciliationNotice({ entries, draft, excludeId, onReview }: {
  entries: Expense[];
  draft: { date: string; amount: string; description: string; payee?: string };
  excludeId?: string | null;
  onReview: (entry: Expense) => void;
}) {
  const candidates = reconciliationCandidates(entries, draft, excludeId);
  if (!candidates.length) return null;
  return <aside className="reconciliation-notice" role="note" aria-label="Possible matching entries">
    <strong>Could this already be in your book?</strong>
    <p>Review near-matches before saving a duplicate. Nothing is changed automatically.</p>
    <div className="reconciliation-actions">
      {candidates.map(candidate => <button type="button" className="outline-button" key={candidate.id} onClick={() => onReview(candidate)}>
        <SignalIcon kind={candidate.status} size={15}/>
        Review “{candidate.description}” · {money(candidate.amount)} · {stageLabel[candidate.status as keyof typeof stageLabel] ?? candidate.status} · {displayDate(candidate.date)}
      </button>)}
    </div>
    <p className="hint">If it is the same payment, update the existing entry or use statement import Match/Link. Separate purchases can still be saved.</p>
  </aside>;
}

export default function SpendingTimeline({ budget, selectedDate, onSelectDate }: { budget: Budget; selectedDate: string | null; onSelectDate: (date: string | null) => void }) {
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const timeline = spendingTimeline(budget);
  return <section className="spending-timeline" aria-labelledby="spending-timeline-title">
    <div className="spending-timeline-head">
      <div>
        <h2 id="spending-timeline-title">Timeline</h2>
        <p>{budget.startDate && budget.endDate ? `${displayDate(budget.startDate)} – ${displayDate(budget.endDate)}` : 'Period dates need confirmation'}</p>
      </div>
      <div className="timeline-view-choice" role="group" aria-label="Entries view">
        {(['list', 'calendar'] as const).map(choice => <button type="button" key={choice} aria-pressed={view === choice} onClick={() => setView(choice)}>{choice === 'list' ? 'List' : 'Calendar'}</button>)}
      </div>
    </div>
    {!timeline ? <p className="timeline-empty-note">Confirm the period dates to see when money is planned, committed and paid.</p> : view === 'list'
      ? <TimelineStrip timeline={timeline} selectedDate={selectedDate} onSelectDate={onSelectDate}/>
      : <TimelineCalendar budget={budget} selectedDate={selectedDate} onSelectDate={onSelectDate}/>}
    <div className="timeline-legend" aria-label="Timeline legend">
      {stages.map(stage => <span key={stage}><i className={`timeline-dot timeline-${stage}`}/><SignalIcon kind={stage} size={13}/>{stageLabel[stage]}</span>)}
      {selectedDate && <button type="button" className="timeline-clear" onClick={() => onSelectDate(null)}>Clear {displayDate(selectedDate)}</button>}
    </div>
  </section>;
}
