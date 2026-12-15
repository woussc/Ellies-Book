import { localDate, totals } from "./model.mjs";
import { periodId, periodRange, validRepeatDate } from "./repeat-model.mjs";

const dayMs = 86_400_000;
const alertId = (...parts) => JSON.stringify(parts);
const targetFor = (projectId, period, kind, recordId) => ({ projectId, period, kind, recordId });

export const monthCloseId = (projectId, period) => alertId("month-close", projectId, period);

function flaggedCategories(budget) {
  return budget.categories.flatMap(category => {
    const { forecast, plan: allocation } = totals(budget, category.id);
    if (allocation <= 0 || Math.round(forecast * 100) * 5 < Math.round(allocation * 100) * 4) return [];
    return [{ categoryId: category.id, name: category.name, forecast, allocation }];
  });
}

export function checkInAlerts(budget, now) {
  const period = periodId(budget);
  const today = Date.parse(localDate(now));
  const periods = [budget, ...(budget.periods ?? []).filter(item => periodId(item) !== period)];
  const bills = periods.flatMap(item => item.expenses.flatMap(entry => {
    if (!["planned", "committed"].includes(entry.status) || !validRepeatDate(entry.date)) return [];
    const daysUntilDue = (Date.parse(entry.date) - today) / dayMs;
    if (daysUntilDue < 0 || daysUntilDue > 3) return [];
    const entryPeriod = periodId(item);
    return [{
      id: alertId("bill", budget.id, entryPeriod, entry.id, entry.date),
      kind: "bill", target: targetFor(budget.id, entryPeriod, "entry", entry.id),
      description: entry.description, dueDate: entry.date, daysUntilDue, amount: entry.amount,
    }];
  }));
  const categories = flaggedCategories(budget).map(category => ({
    id: alertId("category", budget.id, period, category.categoryId),
    kind: "category", target: targetFor(budget.id, period, "category", category.categoryId), ...category,
  }));
  return [...bills, ...categories];
}

export function draftMonthClose(budget, now) {
  const range = budget.startDate && budget.endDate ? budget
    : validRepeatDate(budget.period + "-01") ? periodRange(budget.period) : null;
  if (!range || !validRepeatDate(range.startDate) || !validRepeatDate(range.endDate) ||
      range.startDate > range.endDate || localDate(now) < range.endDate) return null;
  const period = periodId(budget);
  const { spent: paid, committed, left } = totals(budget);
  const approved = budget.budgetSet === false ? null : budget.total;
  return {
    id: monthCloseId(budget.id, period),
    kind: "month-close", projectId: budget.id, period, createdAt: now.toISOString(), evidence: [],
    summary: {
      startDate: range.startDate, endDate: range.endDate,
      approved, paid, committed, roomLeft: approved === null ? null : left,
      flaggedCategories: flaggedCategories(budget),
    },
  };
}

export function monthCloseAlert(draft) {
  return {
    id: draft.id, kind: "month-close", endDate: draft.summary.endDate,
    target: targetFor(draft.projectId, draft.period, "draft", draft.id),
  };
}

function timeOfDay(value) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Set quiet hours in HH:mm format.");
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function atLocalTime(now, offset, time) {
  const day = new Date(now);
  day.setDate(day.getDate() + offset);
  day.setHours(Math.floor(time / 60), time % 60, 0, 0);
  return day;
}

export function quietHoursEnd(now, quietHours) {
  if (!quietHours) return null;
  const start = timeOfDay(quietHours.start), end = timeOfDay(quietHours.end);
  if (start === end) return null;
  for (const offset of [0, -1]) {
    const opens = atLocalTime(now, offset, start);
    const closes = atLocalTime(now, offset + Number(end < start), end);
    if (opens <= now && now < closes) return closes;
  }
  return null;
}

export function advanceCheckIns(alerts, state, now, quietHours) {
  const seen = new Set(state.deliveredIds);
  const previous = new Set(state.heldIds);
  const heldIds = [], delivered = [];
  const end = quietHoursEnd(now, quietHours);
  for (const alert of new Map(alerts.map(item => [item.id, item])).values()) {
    if (seen.has(alert.id)) continue;
    if (end) heldIds.push(alert.id);
    else {
      seen.add(alert.id);
      delivered.push({ ...alert, deliveredAt: now.toISOString(), held: previous.has(alert.id) });
    }
  }
  return { state: { heldIds, deliveredIds: [...seen] }, delivered, resumeAt: end?.toISOString() ?? null };
}
