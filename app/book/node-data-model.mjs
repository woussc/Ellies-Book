// Maps a Budget onto the plain figures the node components draw (nodes/node-data.ts).
// Pure: no React, no storage, no writes. Money is never recomputed here. Left to spend and the
// period figures come from tabcheck-today-model.mjs, and category totals from model.mjs totals().

import { incomeTotals, totals } from "./model.mjs";
import { buildWidgetSnapshotData } from "./tabcheck-today-model.mjs";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dayLabel = (month, day) => `${MONTH_SHORT[month - 1] ?? ""} ${day}`;

/**
 * @param {import("./model.mjs").Budget} budget
 * @param {{ pendingInbox?: number, todayIso?: string }} [options]
 */
export function buildNodeData(budget, { pendingInbox = 0, todayIso } = {}) {
  const snapshot = buildWidgetSnapshotData(budget, todayIso, pendingInbox);
  const left = snapshot.leftToSpend;
  const budgetSet = budget.budgetSet !== false && left.budgetSet !== false;

  const categories = {};
  for (const category of budget.categories) {
    const figures = totals(budget, category.id);
    categories[category.id] = {
      id: category.id,
      name: category.name,
      allocated: category.amount,
      paid: figures.spent,
      stillToPay: figures.committed,
    };
  }

  const income = incomeTotals(budget);

  // Days that have happened, oldest first. Future days of the month are not drawn.
  const past = snapshot.spendingDays.days.filter((day) => !day.isFuture);
  const month = snapshot.spendingDays.month;
  const days = past.map((day) => ({ date: day.iso, label: dayLabel(month, day.day), paid: day.amount }));

  let running = 0;
  const trend = past.map((day) => {
    running += day.amount;
    return { label: dayLabel(month, day.day), paid: Math.round(running * 100) / 100 };
  });

  const slices = Object.values(categories)
    .filter((category) => category.paid > 0)
    .map((category) => ({ id: category.id, name: category.name, paid: category.paid }));

  const line = (item) => ({ id: item.id, label: item.description || item.categoryName || "Spend", amount: item.amount, dueLabel: item.dateLabel });
  const items = snapshot.comingUp.items;

  return {
    leftToSpend: {
      leftToSpend: left.left,
      budget: budgetSet ? left.budget : null,
      paid: left.paid,
      stillToPay: left.committed,
    },
    comingUp: {
      stillToPay: items.filter((item) => item.status === "committed").map(line),
      planned: items.filter((item) => item.status === "planned").map(line),
    },
    categories,
    incomeMonth: { expected: income.expected, received: income.received },
    aiInbox: { pending: Math.max(0, Math.floor(pendingInbox)) },
    spendingDays: { days },
    trend: { points: trend },
    breakdown: { slices },
    pace: { budget: budgetSet ? left.budget : null, paid: left.paid, elapsed: Math.min(1, Math.max(0, left.elapsedPct / 100)) },
  };
}
