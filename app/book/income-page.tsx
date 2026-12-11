import { useRef, useState, type FormEvent } from 'react';
import { balanceProfile, displayDate, localDate, money, type Budget, type IncomeEntry } from './model.mjs';
import { addIncome, advanceIncome, editIncome, removeIncome } from './income-model.mjs';
import './income.css';

type IncomeDraft = {
  source: string;
  stream: string;
  description: string;
  amount: string;
  status: 'expected' | 'received';
  date: string;
  notes: string;
};
type Props = {
  budget: Budget;
  setBudget: (next: Budget) => boolean;
  notify: (text: string, kind?: 'success' | 'error' | 'info') => void;
  onAiAssist: () => void;
};
const initialDate = (budget: Budget) => budget.startDate && localDate() < budget.startDate ? budget.startDate : budget.endDate && localDate() > budget.endDate ? budget.endDate : localDate();
const blankDraft = (budget: Budget): IncomeDraft => ({ source: '', stream: '', description: '', amount: '', status: 'received', date: initialDate(budget), notes: '' });
const draftFrom = (entry: IncomeEntry): IncomeDraft => ({ source: entry.source ?? '', stream: entry.stream ?? '', description: entry.description, amount: String(entry.amount), status: entry.status, date: entry.date, notes: entry.notes ?? '' });
const statusLabel = (status: IncomeEntry['status']) => status === 'received' ? 'Received' : 'Expected';

function BalanceMetric({ label, value, hint, tone = '' }: { label: string; value: number | null; hint: string; tone?: string }) {
  return <div className={`income-metric ${tone}${value !== null && value < 0 ? ' negative' : ''}`}>
    <span>{label}</span>
    <strong className="money">{value === null ? 'Not set' : money(value)}</strong>
    <small>{hint}</small>
  </div>;
}

export default function IncomePage({ budget, setBudget, notify, onAiAssist }: Props) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [draft, setDraft] = useState<IncomeDraft>(() => blankDraft(budget));
  const form = useRef<HTMLFormElement>(null);
  const editNotesBaseline = useRef<string | null>(null);
  const entries = [...(budget.incomeEntries ?? [])].sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
  const balance = balanceProfile(budget);
  const editing = entries.find(entry => entry.id === editingId);
  const formOpen = adding || !!editing;

  function focusForm() {
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: 'start' });
      form.current?.querySelector('input')?.focus({ preventScroll: true });
    });
  }
  function openNew() {
    setDraft(blankDraft(budget));
    setEditingId(null);
    editNotesBaseline.current = null;
    setConfirmRemove(false);
    setAdding(true);
    focusForm();
  }
  function openEdit(entry: IncomeEntry) {
    setDraft(draftFrom(entry));
    setAdding(false);
    setConfirmRemove(false);
    setEditingId(entry.id);
    editNotesBaseline.current = entry.notes ?? '';
    focusForm();
  }
  function closeForm() {
    setAdding(false);
    setEditingId(null);
    editNotesBaseline.current = null;
    setConfirmRemove(false);
    setDraft(blankDraft(budget));
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const input = {
      source: draft.source,
      stream: draft.stream,
      description: draft.description,
      amount: Number(draft.amount),
      status: draft.status,
      date: draft.date,
      notes: editing && editNotesBaseline.current === draft.notes ? editing.notes ?? '' : draft.notes,
    };
    try {
      const next = editingId ? editIncome(budget, editingId, input) : addIncome(budget, input);
      if (next === budget) {
        notify('No income changes to save.', 'info');
        closeForm();
        return;
      }
      const saved = setBudget(next);
      notify(saved ? `Income ${editingId ? 'updated' : 'saved'}.` : 'Income changed on this page only. Download a book backup before leaving.', saved ? 'success' : 'error');
      closeForm();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save this income.', 'error');
    }
  }
  function receive(entry: IncomeEntry) {
    try {
      const next = advanceIncome(budget, entry.id);
      const saved = setBudget(next);
      if (editingId === entry.id) setDraft(current => ({ ...current, status: 'received' }));
      notify(saved ? `${entry.description} marked received.` : 'Income changed on this page only. Download a book backup before leaving.', saved ? 'success' : 'error');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update this income.', 'error');
    }
  }
  function remove() {
    if (!editingId) return;
    try {
      const next = removeIncome(budget, editingId);
      const saved = setBudget(next);
      notify(saved ? 'Income removed. Its audit event remains in the book.' : 'Income removed on this page only. Download a book backup before leaving.', saved ? 'success' : 'error');
      closeForm();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove this income.', 'error');
    }
  }

  return <div className="income-page">
    <section className="income-balance" aria-labelledby="income-balance-title">
      <div className="income-balance-head">
        <div>
          <h2 id="income-balance-title">Full balance profile</h2>
          <p>Income, approved budget and expenditure stay separate so cash and permission to spend are not confused.</p>
        </div>
        <div className="income-heading-actions"><button className="secondary" type="button" onClick={onAiAssist}>AI assist</button><button className="primary" type="button" onClick={openNew}>Add income</button></div>
      </div>
      <div className="income-metrics">
        <BalanceMetric label="Received income" value={balance.receivedIncome} hint="Cash in" tone="received"/>
        <BalanceMetric label="Expected income" value={balance.expectedIncome} hint="Not cash yet" tone="expected"/>
        <BalanceMetric label="Approved budget" value={balance.approvedBudget} hint="Spending authority" tone="budget"/>
        <BalanceMetric label="Allocated budget" value={balance.allocatedBudget} hint="Assigned to categories" tone="budget"/>
        <BalanceMetric label="Paid expenditure" value={balance.paidSpend} hint="Money out" tone="paid"/>
        <BalanceMetric label="Committed" value={balance.committedSpend} hint="Still to pay" tone="committed"/>
        <BalanceMetric label="Planned" value={balance.plannedSpend} hint="Estimates only" tone="planned"/>
        <BalanceMetric label="Cash position" value={balance.cashPosition} hint="Received − paid" tone="position"/>
        <BalanceMetric label="Projected position" value={balance.projectedPosition} hint="Includes expected, committed and planned" tone="position"/>
        <BalanceMetric label="Budget room" value={balance.budgetRoom} hint="Approved − paid − committed" tone="budget"/>
      </div>
      <p className="income-equation">Cash position = received income − paid expenditure. Projected position also subtracts committed and planned spending. Budget room remains approved budget − paid − committed.</p>
    </section>

    <div className={`income-workspace${formOpen ? ' editing' : ''}`}>
      <section className="income-ledger" aria-labelledby="income-ledger-title">
        <div className="income-ledger-head">
          <div>
            <h2 id="income-ledger-title">Income stream</h2>
            <p>{entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in this period.` : 'No income recorded yet.'}</p>
          </div>
        </div>
        {entries.length ? <div className="income-list">
          {entries.map(entry => <article className="income-row" key={entry.id}>
            <div className="income-row-main">
              <div>
                <h3>{entry.description}</h3>
                <p>{[entry.source, entry.stream].filter(Boolean).join(' · ') || 'No source'} · <time dateTime={entry.date}>{displayDate(entry.date)}</time></p>
              </div>
              <strong className="money">{money(entry.amount)}</strong>
            </div>
            <div className="income-row-foot">
              <span className={`income-status income-${entry.status}`}>{statusLabel(entry.status)}</span>
              {entry.notes && <span className="income-note-flag">Note</span>}
              <div className="income-row-actions">
                {entry.status === 'expected' && <button type="button" className="text-button" onClick={() => receive(entry)}>Mark received</button>}
                <button type="button" className="text-button" onClick={() => openEdit(entry)}>Edit</button>
              </div>
            </div>
          </article>)}
        </div> : <div className="income-empty">
          <h3>Start with the money coming in.</h3>
          <p>Add salary, invoices, reimbursements or other income. Expected income stays separate until you mark it received.</p>
          <button className="primary" type="button" onClick={openNew}>Add income</button>
        </div>}
      </section>

      {formOpen && <form ref={form} className="paper income-form" onSubmit={save}>
        <div className="spending-form-heading">
          <h2>{editing ? 'Edit income' : 'Add income'}</h2>
          <button type="button" className="text-button" onClick={closeForm}>Cancel</button>
        </div>
        <label className="field">Source (optional)<input maxLength={100} placeholder="e.g. Employer or client" value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value })}/></label>
        <label className="field">What is it for?<input required maxLength={100} placeholder="e.g. November salary" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label>
        <div className="form-pair">
          <label className="field">Amount
            <span className="input-wrap"><span>$</span><input aria-label="Income amount" type="number" min="0.01" max="1000000000" step="0.01" inputMode="decimal" required placeholder="0.00" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })}/><small>USD</small></span>
          </label>
          <label className="field">Stream (optional)<input maxLength={80} placeholder="e.g. Salary or freelance" value={draft.stream} onChange={e => setDraft({ ...draft, stream: e.target.value })}/></label>
        </div>
        <fieldset className="status-field">
          <legend>Where is it at?</legend>
          {([
            { id: 'expected' as const, title: 'Expected', desc: 'Anticipated, but not cash yet.' },
            { id: 'received' as const, title: 'Received', desc: 'Money has arrived.' },
          ]).map(option => <label key={option.id} className={draft.status === option.id ? 'status-option selected' : 'status-option'}>
            <input type="radio" aria-label={option.title} name="income-status" value={option.id} checked={draft.status === option.id} onChange={() => setDraft({ ...draft, status: option.id })}/>
            <span><strong>{option.title}</strong><small>{option.desc}</small></span>
          </label>)}
        </fieldset>
        <label className="field date-field">Date<input type="date" required value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })}/></label>
        <label className="field">Income note (Markdown)<textarea maxLength={50000} rows={4} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder="Contract, invoice or reconciliation details"/></label>
        <div className="income-form-actions">
          {editing && (confirmRemove ? <>
            <button type="button" className="outline-button danger-button" onClick={remove}>Confirm remove</button>
            <button type="button" className="outline-button" onClick={() => setConfirmRemove(false)}>Keep income</button>
          </> : <button type="button" className="outline-button danger-button" onClick={() => setConfirmRemove(true)}>Remove</button>)}
          <button className="primary" type="submit">{editing ? 'Save income' : 'Add income'}</button>
        </div>
      </form>}
    </div>
  </div>;
}
