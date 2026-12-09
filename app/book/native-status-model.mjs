import { round, totals } from "./model.mjs";

export function nativeBudgetSnapshot(budget, now = Date.now()) {
  const total = totals(budget);
  return {
    bookName: budget.name || "Fenu budget",
    period: budget.period || "Current period",
    currency: "USD",
    budgetSet: budget.budgetSet !== false,
    remaining: round(total.left),
    paid: round(total.spent),
    committed: round(total.committed),
    planned: round(budget.expenses.filter((entry) => entry.status === "planned").reduce((sum, entry) => sum + entry.amount, 0)),
    committedCount: budget.expenses.filter((entry) => entry.status === "committed").length,
    updatedAt: Math.floor(now / 1000),
  };
}
