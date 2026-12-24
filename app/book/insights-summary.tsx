"use client";

import { money, totals, type Budget } from "./model.mjs";
import "./insights-summary.css";

export default function InsightsSummary({ budget }: { budget: Budget }) {
  const figures = totals(budget);
  const approved = budget.budgetSet === false ? null : budget.total;
  const paid = figures.spent;
  const ratio = approved && approved > 0 ? Math.min(1, paid / approved) : 0;
  const top = budget.categories
    .map((category) => ({ id: category.id, name: category.name, spent: totals(budget, category.id).spent }))
    .filter((category) => category.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 3);

  return (
    <section className="insights-summary" aria-label="Spending so far">
      <div className="insights-summary-paid">
        <p className="insights-summary-label">Paid vs budget</p>
        <p className="insights-summary-figures">
          <strong className="money">{money(paid)}</strong>
          <span>{approved === null ? "Budget not set" : `of ${money(approved)}`}</span>
        </p>
        <div
          className="insights-summary-bar"
          role="img"
          aria-label={approved === null ? `Paid ${money(paid)}` : `Paid ${money(paid)} of ${money(approved)}`}
        >
          <span style={{ width: `${ratio * 100}%` }} />
        </div>
      </div>
      <div className="insights-summary-top">
        <p className="insights-summary-label">Top categories</p>
        {top.length ? (
          <ol>
            {top.map((category) => (
              <li key={category.id}>
                <span>{category.name}</span>
                <strong className="money">{money(category.spent)}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <p className="insights-summary-empty">No paid spends yet.</p>
        )}
      </div>
    </section>
  );
}
