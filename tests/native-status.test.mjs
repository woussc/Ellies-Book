import test from "node:test";
import assert from "node:assert/strict";
import { exampleBudget, totals } from "../app/book/model.mjs";
import { nativeBudgetSnapshot } from "../app/book/native-status-model.mjs";

test("native budget snapshot mirrors exact totals without mutating the book", () => {
  const budget = exampleBudget();
  const before = structuredClone(budget);
  const snapshot = nativeBudgetSnapshot(budget, 1796800000000);
  const expected = totals(budget);
  assert.equal(snapshot.bookName, budget.name);
  assert.equal(snapshot.period, budget.period);
  assert.equal(snapshot.remaining, expected.left);
  assert.equal(snapshot.paid, expected.spent);
  assert.equal(snapshot.committed, expected.committed);
  assert.equal(snapshot.planned, expected.plan);
  assert.equal(snapshot.committedCount, budget.expenses.filter((entry) => entry.status === "committed").length);
  assert.equal(snapshot.updatedAt, 1796800000);
  assert.deepEqual(budget, before);
});
