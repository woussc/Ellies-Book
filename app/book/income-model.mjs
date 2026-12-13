import { money, round, validateBudget } from './model.mjs';
import { nextLedgerId, observedLedgerIds } from './finance-id-model.mjs';

const states = ['expected', 'received'];
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const validAmount = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e9 && Math.abs(value - round(value)) <= Math.max(1e-12, Math.abs(value) * Number.EPSILON * 4);
const cleanText = (value, length, label, optional = false) => {
  if (value === undefined || value === '' || (optional && typeof value === 'string' && !value.trim())) {
    if (optional) return undefined;
    throw new Error(`Enter ${label}.`);
  }
  if (typeof value !== 'string' || !value.trim() || value.length > length) throw new Error(`Enter ${label} of up to ${length} characters.`);
  return value.trim();
};
const entryInput = input => {
  if (!validAmount(input.amount)) throw new Error('Enter an income amount between $0.01 and $1,000,000,000.');
  if (!validDate(input.date)) throw new Error('Choose a valid income date.');
  if (!states.includes(input.status)) throw new Error('Choose Expected or Received income.');
  return {
    source: cleanText(input.source, 100, 'an income source', true),
    stream: cleanText(input.stream, 80, 'an income stream', true),
    description: cleanText(input.description, 100, 'an income description'),
    amount: round(input.amount),
    status: input.status,
    date: input.date,
    notes: input.notes === undefined || input.notes === '' ? undefined : cleanText(input.notes, 50000, 'an income note', true),
  };
};
const insideOpenPeriod = (budget, date) => {
  if (budget.startDate || budget.endDate) return (!budget.startDate || date >= budget.startDate) && (!budget.endDate || date <= budget.endDate);
  return !/^\d{4}-\d{2}$/.test(budget.period) || date.startsWith(`${budget.period}-`);
};
const periodInput = (budget, input, current) => {
  const clean = entryInput(input);
  if (clean.date !== current?.date && !insideOpenPeriod(budget, clean.date)) throw new Error('Choose an income date inside the open budget period. Open that period first, then save the income there.');
  return clean;
};
const withOptional = entry => Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined && value !== ''));
export function addIncome(budget, input) {
  const clean = periodInput(budget, input);
  const entry = withOptional({
    id: input.id ?? nextLedgerId('income',observedLedgerIds('income',budget),budget.idAlignment,budget.period),
    ...clean,
    history: [clean.status],
    ...(input.repeatId ? { repeatId: input.repeatId } : {}),
  });
  const next = {
    ...budget,
    incomeEntries: [...(budget.incomeEntries ?? []), entry],
    events: [...budget.events, {
      text: `Income saved as ${clean.status === 'received' ? 'Received' : 'Expected'} · ${entry.description}`,
      at: new Date().toISOString(),
      before: null,
      after: entry,
    }],
  };
  return validateBudget(next);
}
export function editIncome(budget, id, patch) {
  const before = (budget.incomeEntries ?? []).find(entry => entry.id === id);
  if (!before) return budget;
  const merged = periodInput(budget, { ...before, ...patch }, before);
  const changed = ['source', 'stream', 'description', 'amount', 'status', 'date', 'notes'].filter(key => (before[key] ?? '') !== (merged[key] ?? ''));
  if (!changed.length) return budget;
  const after = withOptional({ ...before, ...merged });
  if (before.status !== after.status) {
    after.history = [...before.history.filter(status => states.indexOf(status) < states.indexOf(after.status)), after.status];
  }
  const labels = { source: 'Source', stream: 'Stream', description: 'Description', amount: 'Amount', status: 'Status', date: 'Date', notes: 'Note' };
  const value = (key, entry) => key === 'amount' ? money(entry[key] ?? 0) : key === 'status' ? (entry[key] === 'received' ? 'Received' : 'Expected') : entry[key] ?? '';
  const next = {
    ...budget,
    incomeEntries: (budget.incomeEntries ?? []).map(entry => entry.id === id ? after : entry),
    events: [...budget.events, {
      text: `Corrected income ${before.description}: ${changed.map(key => `${labels[key]}: ${value(key, before)} → ${value(key, after)}`).join('; ')}`,
      at: new Date().toISOString(),
      before,
      after,
    }],
  };
  return validateBudget(next);
}
export function advanceIncome(budget, id) {
  const before = (budget.incomeEntries ?? []).find(entry => entry.id === id);
  if (!before || before.status !== 'expected') return budget;
  return editIncome(budget, id, { status: 'received' });
}
export function removeIncome(budget, id) {
  const before = (budget.incomeEntries ?? []).find(entry => entry.id === id);
  if (!before) return budget;
  const next = {
    ...budget,
    incomeEntries: (budget.incomeEntries ?? []).filter(entry => entry.id !== id),
    events: [...budget.events, {
      text: `Removed income ${before.description} · ${money(before.amount)} · ${before.status === 'received' ? 'Received' : 'Expected'} · ${before.date}. Kept in the audit trail, excluded from totals.`,
      at: new Date().toISOString(),
      before,
      after: null,
    }],
  };
  return validateBudget(next);
}
