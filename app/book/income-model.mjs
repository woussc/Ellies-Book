import { round, settleAccounts, validateBudget } from './model.mjs';
import { formatMoney } from './currency-model.mjs';
import { nextLedgerId, observedLedgerIds } from './finance-id-model.mjs';
import { periodDateBounds, repeatDates } from './repeat-model.mjs';
import { INCOME_REPEATS, STAGE_LABELS } from './money-types.mjs';

const states = ['expected', 'received'];
const moneyIn = budget => value => formatMoney(value, budget.bookCurrency);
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
  if (input.repeat !== undefined && !INCOME_REPEATS.includes(input.repeat)) throw new Error('Choose how often this income repeats.');
  if (input.toAccountId !== undefined && (typeof input.toAccountId !== 'string' || !input.toAccountId)) throw new Error('Choose an account for this income.');
  return {
    ...(input.repeat !== undefined ? { repeat: input.repeat } : {}),
    toAccountId: input.toAccountId,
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
export function addIncome(budget, input, { actor, now = new Date().toISOString() } = {}) {
  const clean = periodInput(budget, input);
  const id = input.id ?? nextLedgerId('income',observedLedgerIds('income',budget),budget.idAlignment,budget.period);
  const repeats = clean.repeat !== undefined && clean.repeat !== 'none';
  const entry = withOptional({
    id,
    entryKind: 'income',
    ...clean,
    repeat: clean.repeat ?? 'none',
    ...(repeats ? { seriesId: input.seriesId ?? id, occurrenceDate: clean.date } : {}),
    history: [clean.status],
    isNew: true,
    createdAt: now,
    updatedAt: now,
    createdBy: actor,
    ...(input.repeatId ? { repeatId: input.repeatId } : {}),
  });
  const next = {
    ...budget,
    ...settleAccounts(budget, null, entry),
    incomeEntries: [...(budget.incomeEntries ?? []), entry],
    events: [...budget.events, {
      text: `Income saved as ${STAGE_LABELS[clean.status]} · ${entry.description}`,
      at: now,
      before: null,
      after: entry,
    }],
  };
  const saved = validateBudget(next);
  return repeats ? prepareRepeatingIncome(saved, { now }) : saved;
}
export function editIncome(budget, id, patch) {
  const before = (budget.incomeEntries ?? []).find(entry => entry.id === id);
  if (!before) return budget;
  const merged = periodInput(budget, { ...before, ...patch }, before);
  const changed = ['source', 'stream', 'description', 'amount', 'status', 'date', 'notes', 'repeat', 'toAccountId'].filter(key => (before[key] ?? '') !== (merged[key] ?? ''));
  if (!changed.length) return budget;
  const after = withOptional({ ...before, ...merged, updatedAt: new Date().toISOString() });
  if (after.repeat && after.repeat !== 'none') { after.seriesId ??= before.id; after.occurrenceDate ??= before.date; }
  if (before.status !== after.status) {
    after.history = [...before.history.filter(status => states.indexOf(status) < states.indexOf(after.status)), after.status];
  }
  const money = moneyIn(budget);
  const labels = { source: 'Source', stream: 'Stream', description: 'Description', amount: 'Amount', status: 'Status', date: 'Date', notes: 'Note', repeat: 'Repeats', toAccountId: 'Account' };
  const value = (key, entry) => key === 'amount' ? money(entry[key] ?? 0) : key === 'status' ? STAGE_LABELS[entry[key]] : entry[key] ?? '';
  const next = {
    ...budget,
    ...settleAccounts(budget, before, after),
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
  const money = moneyIn(budget);
  // A removed occurrence of a repeating income stays removed, so it is not generated again.
  const skipKey = before.seriesId && before.repeat && before.repeat !== 'none' ? occurrenceKey(before) : null;
  const next = {
    ...budget,
    ...settleAccounts(budget, before, null),
    ...(skipKey ? { incomeSkipped: [...new Set([...(budget.incomeSkipped ?? []), skipKey])] } : {}),
    incomeEntries: (budget.incomeEntries ?? []).filter(entry => entry.id !== id),
    events: [...budget.events, {
      text: `Removed income ${before.description} · ${money(before.amount)} · ${STAGE_LABELS[before.status]} · ${before.date}. Kept in the audit trail, excluded from totals.`,
      at: new Date().toISOString(),
      before,
      after: null,
    }],
  };
  return validateBudget(next);
}

const occurrenceKey = entry => `${entry.seriesId}:${entry.occurrenceDate ?? entry.date}`;

/**
 * Repeating income (contract §1.3). Every period gets one Expected entry for each occurrence of each
 * series that is still repeating. Idempotent on `${seriesId}:${date}`, as for repeating bills, so calling
 * it again changes nothing. A series continues while its newest entry repeats. Stop it with
 * `stopRepeatingIncome`. A removed occurrence stays in `incomeSkipped` and is not made again.
 * Returns the same object when nothing needs adding.
 */
export function prepareRepeatingIncome(budget, { now = new Date().toISOString() } = {}) {
  const periods = [budget, ...(budget.periods ?? [])];
  const bySeries = new Map();
  for (const entry of periods.flatMap(p => p.incomeEntries ?? [])) {
    if (!entry.seriesId) continue;
    bySeries.set(entry.seriesId, [...(bySeries.get(entry.seriesId) ?? []), entry]);
  }
  if (![...bySeries.values()].some(rows => rows.some(row => row.repeat && row.repeat !== 'none'))) return budget;
  const taken = new Set([...bySeries.values()].flat().map(occurrenceKey));
  for (const key of budget.incomeSkipped ?? []) taken.add(key);
  const ids = observedLedgerIds('income', budget);
  const added = new Map();
  for (const [seriesId, rows] of bySeries) {
    const sorted = rows.toSorted((a, b) => (a.occurrenceDate ?? a.date).localeCompare(b.occurrenceDate ?? b.date));
    const head = sorted.at(-1);
    if (!head.repeat || head.repeat === 'none') continue;
    const anchor = sorted[0].occurrenceDate ?? sorted[0].date;
    const rule = { id: seriesId, frequency: head.repeat, startDate: anchor, anchorDate: anchor };
    for (const [index, period] of periods.entries()) {
      const range = periodDateBounds(period);
      if (!range) continue;
      for (const date of repeatDates(rule, range.startDate, range.endDate)) {
        const key = `${seriesId}:${date}`;
        if (taken.has(key)) continue;
        taken.add(key);
        const id = nextLedgerId('income', ids, budget.idAlignment, period.period);
        ids.push(id);
        const entry = withOptional({
          id, entryKind: 'income', description: head.description, amount: head.amount, source: head.source, stream: head.stream,
          status: 'expected', history: ['expected'], date, repeat: head.repeat, seriesId, occurrenceDate: date,
          toAccountId: head.toAccountId, isNew: true, createdAt: now, updatedAt: now, createdBy: head.createdBy,
        });
        added.set(index, [...(added.get(index) ?? []), entry]);
      }
    }
  }
  if (!added.size) return budget;
  const withAdded = (period, index) => added.has(index) ? { ...period, incomeEntries: [...(period.incomeEntries ?? []), ...added.get(index)] } : period;
  const next = { ...withAdded(budget, 0), periods: budget.periods?.map((period, i) => withAdded(period, i + 1)) };
  if (!budget.periods) delete next.periods;
  return validateBudget(next);
}

/**
 * Stop a repeating income after the given entry. Later Expected occurrences are removed. Received ones are
 * kept as history. The audit trail records the change.
 */
export function stopRepeatingIncome(budget, id) {
  const all = [budget, ...(budget.periods ?? [])];
  const entry = all.flatMap(p => p.incomeEntries ?? []).find(e => e.id === id);
  if (!entry?.seriesId || !entry.repeat || entry.repeat === 'none') return budget;
  const cutoff = entry.occurrenceDate ?? entry.date, series = entry.seriesId;
  const later = e => e.seriesId === series && (e.occurrenceDate ?? e.date) > cutoff;
  const fix = p => p.incomeEntries === undefined ? p : {
    ...p,
    incomeEntries: p.incomeEntries.filter(e => !(later(e) && e.status === 'expected'))
      .map(e => e.seriesId === series && (e.id === id || later(e)) ? { ...e, repeat: 'none' } : e),
  };
  const next = { ...budget, ...fix(budget), ...(budget.periods ? { periods: budget.periods.map(fix) } : {}) };
  return validateBudget({
    ...next,
    events: [...budget.events, {
      text: `Stopped repeating income ${entry.description} after ${cutoff}. Later Expected entries removed; history kept.`,
      at: new Date().toISOString(), before: entry, after: null,
    }],
  });
}
