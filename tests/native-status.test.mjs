import test from "node:test";
import assert from "node:assert/strict";
import { exampleBudget, totals, balanceProfile } from "../app/book/model.mjs";
import { changeFolio } from "../app/book/folio-model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { nativeBudgetSnapshot, nativeRoomLeft } from "../app/book/native-status-model.mjs";
import { signalData } from "../app/book/signal-model.mjs";

test("native Room left uses the Board category figure, handles ambiguity and preserves unset", () => {
  const budget = exampleBudget(), category = budget.categories[0];
  const snapshot = nativeBudgetSnapshot(budget, 0, 3);
  assert.equal(snapshot.toCheckCount, 3);
  assert.equal(snapshot.remaining, signalData(budget, "budget").left);
  assert.equal(nativeRoomLeft(snapshot, ` ${category.name.toUpperCase()} `)?.left, signalData(budget, category.id).left);
  assert.equal(nativeRoomLeft(snapshot, category.id)?.currency, snapshot.currency);
  assert.equal(nativeRoomLeft(snapshot, "Missing"), null);
  const ambiguous = nativeBudgetSnapshot({ ...budget, budgetSet: false, categories: [...budget.categories, { ...category, id: "duplicate" }] });
  assert.equal(nativeRoomLeft(ambiguous, category.name), null);
  assert.equal(nativeRoomLeft(ambiguous, category.id)?.left, null);
  assert.equal(ambiguous.toCheckCount, null);
});

test("native budget snapshot delivers the same date bounds enforced by To check", () => {
  const budget = exampleBudget();
  assert.deepEqual(nativeBudgetSnapshot({ ...budget, period: "2024-02", startDate: undefined, endDate: undefined }).periodDates,
    { startDate: "2024-02-01", endDate: "2024-02-29" });
  assert.deepEqual(nativeBudgetSnapshot({ ...budget, startDate: "2024-01-31", endDate: "2024-03-01" }).periodDates,
    { startDate: "2024-01-31", endDate: "2024-03-01" });
  assert.deepEqual(nativeBudgetSnapshot({ ...budget, period: "Legacy", startDate: undefined, endDate: undefined }).periodDates, {});
});

test("native snapshots publish restored legacy month labels without enabling out-of-scope writes", () => {
  const project = { ...exampleBudget(), period: "2026-13", startDate: undefined, endDate: undefined };
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Legacy", project });
  const restored = activeBudget(parseLibrary(serializeLibrary(library)));
  const snapshot = JSON.parse(JSON.stringify(nativeBudgetSnapshot(restored, 0, 2)));
  assert.equal(snapshot.period, "2026-13");
  assert.equal(snapshot.bookId, restored.id);
  assert.equal(snapshot.remaining, totals(restored).left);
  assert.equal(snapshot.toCheckCount, 2);
  assert.equal("periodDates" in snapshot, false);
  assert.deepEqual(nativeBudgetSnapshot({ ...restored, startDate: "2026-12-01", endDate: "2026-12-31" }).periodDates,
    { startDate: "2026-12-01", endDate: "2026-12-31" });
});

test("native budget snapshot mirrors exact totals without mutating the book", () => {
  const budget = exampleBudget();
  const before = structuredClone(budget);
  const snapshot = nativeBudgetSnapshot(budget, 1796800000000);
  const expected = totals(budget);
  assert.equal(snapshot.bookId, budget.id);
  assert.equal(snapshot.bookName, budget.name);
  assert.equal(snapshot.period, budget.period);
  assert.equal(snapshot.remaining, expected.left);
  assert.equal(snapshot.paid, expected.spent);
  assert.equal(snapshot.committed, expected.committed);
  assert.equal(snapshot.planned, budget.expenses.filter((entry) => entry.status === "planned").reduce((sum, entry) => sum + entry.amount, 0));
  assert.notEqual(snapshot.planned, expected.plan, "widget Planned must not reuse category allocations when they differ");
  assert.equal(snapshot.committedCount, budget.expenses.filter((entry) => entry.status === "committed").length);
  const balance = balanceProfile(budget);
  assert.equal(snapshot.expectedIncome, balance.expectedIncome);
  assert.equal(snapshot.receivedIncome, balance.receivedIncome);
  assert.equal(snapshot.cashPosition, balance.cashPosition);
  assert.equal(snapshot.projectedPosition, balance.projectedPosition);
  assert.equal(snapshot.updatedAt, 1796800000);
  assert.deepEqual(budget, before);
  assert.ok(snapshot.blocks.length >= 1);
  const overview = snapshot.blocks.at(-1);
  assert.equal(overview.id, "budget/overview");
  assert.equal(overview.display, "ring");
  assert.deepEqual(overview.ring, { amount: expected.left, basis: budget.total });
});

test("widget book labels do not change the snapshot project name used by intents", () => {
  const budget = exampleBudget();
  const snapshot = nativeBudgetSnapshot(budget, 0, null, "Household");
  assert.equal(snapshot.widgetBookName, "Household");
  assert.equal(snapshot.bookName, budget.name);
});

test("native widget blocks mirror pulled board cards with exact entries and display context", () => {
  const budget = changeFolio(exampleBudget(), { type: "lift", owner: "budget", section: "paid" });
  const before = structuredClone(budget);
  const blocks = nativeBudgetSnapshot(budget).blocks;
  const paid = blocks[0];
  assert.equal(paid.id, "budget/section:paid");
  assert.equal(paid.ownerName, "Budget");
  assert.equal(paid.title, "Paid");
  assert.equal(paid.amount, totals(budget).spent);
  assert.equal(paid.count, budget.expenses.filter((entry) => entry.status === "paid").length);
  assert.equal(paid.display, "values");
  assert.deepEqual(paid.entries.map((entry) => [entry.description, entry.amount, entry.status]), budget.expenses.filter((entry) => entry.status === "paid").map((entry) => [entry.description, entry.amount, entry.status]));
  assert.equal(paid.figures.left, totals(budget).left);
  assert.equal(blocks.at(-1).pulled, false);
  assert.deepEqual(budget, before);
});

test("native widget blocks preserve not-set budget amounts", () => {
  const source = changeFolio(exampleBudget(), { type: "lift", owner: "budget", section: "left" });
  const budget = { ...source, total: 0, budgetSet: false };
  const blocks = nativeBudgetSnapshot(budget).blocks;
  assert.equal(blocks[0].section, "left");
  assert.equal(blocks[0].title, "Left to spend");
  assert.equal(blocks[0].amountLabel, "Not set");
  assert.equal(blocks.at(-1).amountLabel, "Not set");
});
