import { round } from './model.mjs';
import { validRepeatDate } from './repeat-model.mjs';

export const entryStages = ['planned', 'committed', 'paid'];

const valid = validRepeatDate;
const utc = date => new Date(date + 'T00:00:00Z');
const iso = date => date.toISOString().slice(0, 10);

export function addTimelineDays(date, count) {
  const next = utc(date);
  next.setUTCDate(next.getUTCDate() + count);
  return iso(next);
}

export function timelineRange(budget) {
  if (!valid(budget.startDate) || !valid(budget.endDate) || budget.startDate > budget.endDate) return null;
  const days = [];
  for (let date = budget.startDate; date <= budget.endDate; date = addTimelineDays(date, 1)) days.push(date);
  return { start: budget.startDate, end: budget.endDate, days };
}

export function entriesByTimelineDate(expenses) {
  const grouped = {};
  for (const entry of expenses) {
    if (!valid(entry.date)) continue;
    (grouped[entry.date] ??= []).push(entry);
  }
  for (const rows of Object.values(grouped)) rows.sort((a, b) => a.description.localeCompare(b.description) || a.id.localeCompare(b.id));
  return grouped;
}

export function timelineDaySummary(entries) {
  const amounts = Object.fromEntries(entryStages.map(stage => [stage, 0]));
  let repeatCount = 0;
  for (const entry of entries) {
    if (entryStages.includes(entry.status)) amounts[entry.status] = round(amounts[entry.status] + entry.amount);
    if (entry.repeatId) repeatCount++;
  }
  return {
    count: entries.length,
    amounts,
    impact: round(amounts.paid + amounts.committed),
    repeatCount,
  };
}

export function spendingTimeline(budget) {
  const range = timelineRange(budget);
  if (!range) return null;
  const grouped = entriesByTimelineDate(budget.expenses);
  return range.days.map(date => {
    const entries = grouped[date] ?? [];
    return { date, entries, ...timelineDaySummary(entries) };
  });
}

function monthKey(date) { return date.slice(0, 7); }
function monthStart(key) { return key + '-01'; }
function nextMonth(key) {
  const date = utc(monthStart(key));
  date.setUTCMonth(date.getUTCMonth() + 1);
  return iso(date).slice(0, 7);
}

export function timelineCalendarMonths(budget) {
  const timeline = spendingTimeline(budget);
  if (!timeline) return [];
  const byDate = Object.fromEntries(timeline.map(day => [day.date, day]));
  const result = [];
  const endKey = monthKey(budget.endDate);
  for (let key = monthKey(budget.startDate); key <= endKey; key = nextMonth(key)) {
    const first = monthStart(key), last = addTimelineDays(monthStart(nextMonth(key)), -1);
    const leading = utc(first).getUTCDay();
    const start = addTimelineDays(first, -leading);
    const weeks = [];
    for (let weekStart = start; weekStart <= last && weeks.length < 6; weekStart = addTimelineDays(weekStart, 7)) {
      weeks.push(Array.from({ length: 7 }, (_, index) => {
        const date = addTimelineDays(weekStart, index);
        return {
          date,
          inMonth: monthKey(date) === key,
          inPeriod: date >= budget.startDate && date <= budget.endDate,
          day: byDate[date] ?? { entries: [], count: 0, amounts: { planned: 0, committed: 0, paid: 0 }, impact: 0, repeatCount: 0 },
        };
      }));
    }
    result.push({ key, weeks });
  }
  return result;
}

export function statementEntryProvenance(budget, library) {
  const book = library?.books.find(candidate => candidate.projects.some(project => project.id === budget.id));
  const projects = book?.projects ?? (library?.example?.id === budget.id ? [library.example] : [budget]);
  const accounts = new Map(projects.flatMap(project => (project.statementImports?.accounts ?? []).map(account => [account.id, account.label])));
  const provenance = {};
  for (const project of projects) {
    for (const batch of project.statementImports?.batches ?? []) {
      if (batch.undone) continue;
      for (const item of batch.items) {
        if ((item.projectId ?? project.id) !== budget.id) continue;
        provenance[item.entryId] = {
          kind: item.kind,
          bankDescription: item.bankDescription ?? '',
          accountLabel: accounts.get(batch.accountId) ?? 'Statement account',
          at: batch.at,
        };
      }
    }
  }
  return provenance;
}

export function timelineFilterEntries(expenses, status, date) {
  return expenses.filter(entry => (status === 'all' || entry.status === status) && (!date || entry.date === date));
}

const normalizeKey = value => (value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const cents = amount => Math.round(amount * 100);
const daysBetween = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000;

export function reconciliationCandidates(expenses, draft, excludeId) {
  const amount = Number(draft.amount);
  const description = normalizeKey(draft.description || draft.payee);
  if (!valid(draft.date) || !Number.isFinite(amount) || amount <= 0) return [];
  return expenses
    .filter(entry => entry.id !== excludeId && valid(entry.date) && daysBetween(entry.date, draft.date) <= 7)
    .filter(entry => cents(entry.amount) === cents(amount) || [entry.description, entry.payee].some(value => normalizeKey(value) === description))
    .sort((a, b) => Number(cents(b.amount) === cents(amount)) - Number(cents(a.amount) === cents(amount)) || daysBetween(a.date, draft.date) - daysBetween(b.date, draft.date) || a.description.localeCompare(b.description))
    .slice(0, 3);
}
