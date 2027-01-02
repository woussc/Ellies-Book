import test from "node:test";
import assert from "node:assert/strict";
import {
  approveBudgetDraft, approvedPlanSnapshot, discardBudgetDraft, setBudgetDraft, validateBudgetPlan,
} from "../app/book/budget-draft-model.mjs";
import { blankBudget, parseBook, serializeBook, totals, validateBudget } from "../app/book/model.mjs";

const actor = { kind: "ai", providerId: "openrouter", model: "m" };
const human = { kind: "human", memberId: "owner" };
const NOW = "2027-01-02T10:00:00.000Z";

function book() {
  const b = { ...blankBudget(), total: 1000, budgetSet: true, created: true };
  b.categories = b.categories.map((c, i) => ({ ...c, amount: i === 0 ? 1000 : 0 }));
  b.expenses = [{ id: "e1", categoryId: "category-0", description: "Rent", amount: 400, status: "paid", history: ["paid"], date: "2027-01-01" }];
  return b;
}

test("a draft changes nothing until it is approved", () => {
  const before = book();
  const drafted = setBudgetDraft(before, { total: 2000, allocations: [{ categoryId: "category-1", amount: 500 }], actor, now: NOW });
  assert.equal(drafted.budgetDraft.status, "draft");
  assert.equal(drafted.total, 1000);
  assert.deepEqual(drafted.categories, before.categories);
  assert.deepEqual(totals(drafted), totals(before));
  assert.equal(validateBudget(drafted), drafted);
  assert.equal(parseBook(serializeBook(drafted)).budgetDraft.total, 2000);
});

test("setting a draft again replaces the only draft", () => {
  const first = setBudgetDraft(book(), { total: 2000, actor, now: NOW });
  const second = setBudgetDraft(first, { total: 3000, actor: human, now: NOW });
  assert.equal(second.budgetDraft.total, 3000);
  assert.deepEqual(second.budgetDraft.createdBy, human);
});

test("approving copies the draft into total and categories and removes it", () => {
  const drafted = setBudgetDraft(book(), { total: 2000, allocations: [{ categoryId: "category-1", amount: 500 }, { categoryId: "category-0", amount: 1200 }], actor, now: NOW });
  const approved = approveBudgetDraft(drafted, { now: NOW });
  assert.equal(approved.budgetDraft, undefined);
  assert.equal(approved.total, 2000);
  assert.deepEqual(approved.categories.map((c) => c.amount), [1200, 500, 0, 0, 0]);
  assert.equal(approved.budgetSet, true);
  assert.equal(approved.expenses, drafted.expenses);
  assert.equal(approved.events.at(-1).at, NOW);
  assert.equal(totals(approved).left, 1600);
  validateBudget(approved);
  assert.throws(() => approveBudgetDraft(approved), /no draft/);
});

test("approving keeps every category the draft does not name, and an explicit 0 is a change", () => {
  const b = book();
  b.categories = b.categories.slice(0, 3).map((c, i) => ({ ...c, amount: [600, 300, 100][i] }));
  const update = approveBudgetDraft(setBudgetDraft(b, { total: 1000, allocations: [{ categoryId: "category-1", amount: 450 }], actor, now: NOW }), { now: NOW });
  assert.deepEqual(update.categories.map((c) => c.amount), [600, 450, 100], "only the named category changes");
  const zero = approveBudgetDraft(setBudgetDraft(b, { total: 1000, allocations: [{ categoryId: "category-1", amount: 0 }], actor, now: NOW }), { now: NOW });
  assert.deepEqual(zero.categories.map((c) => c.amount), [600, 0, 100], "an explicit 0 sets that category to 0");
  assert.deepEqual(zero.events.at(-1).before.categories.map((c) => c.amount), [600, 300, 100]);
  validateBudget(zero);
});

test("discarding deletes the draft and leaves the approved budget, entries and events alone", () => {
  const drafted = setBudgetDraft(book(), { total: 2000, actor, now: NOW });
  const discarded = discardBudgetDraft(drafted);
  assert.equal("budgetDraft" in discarded, false);
  assert.equal(discarded.total, 1000);
  assert.equal(discarded.expenses, drafted.expenses);
  assert.equal(discarded.events, drafted.events);
  assert.equal(discardBudgetDraft(discarded), discarded);
});

test("bad drafts are rejected in plain language", () => {
  const b = book();
  assert.throws(() => setBudgetDraft(b, { total: 0, actor }), /above zero/);
  assert.throws(() => setBudgetDraft(b, { total: 100, actor: { kind: "robot" } }), /who made/);
  assert.throws(() => setBudgetDraft(b, { total: 100, actor, allocations: [{ categoryId: "nope", amount: 1 }] }), /no longer exists/);
  assert.throws(() => setBudgetDraft(b, { total: 100, actor, allocations: [{ categoryId: "category-0", amount: 1 }, { categoryId: "category-0", amount: 2 }] }), /only once/);
  assert.throws(() => setBudgetDraft(b, { total: 100, actor, allocations: [{ categoryId: "category-0", amount: -1 }] }), /category amounts/);
  const jpy = { ...b, bookCurrency: "JPY" };
  assert.equal(setBudgetDraft(jpy, { total: 1000.4, actor }).budgetDraft.total, 1000);
  assert.throws(() => validateBudget({ ...b, budgetDraft: { ...setBudgetDraft(b, { total: 5, actor }).budgetDraft, status: "approved", approvedAt: NOW } }), /Only a draft/);
});

test("approved plan snapshot carries approvedAt and validates as a plan", () => {
  const snap = approvedPlanSnapshot(book(), { actor: human, now: NOW });
  assert.equal(snap.status, "approved");
  assert.equal(snap.approvedAt, NOW);
  assert.equal(validateBudgetPlan(snap), snap);
  assert.throws(() => validateBudgetPlan({ ...snap, approvedAt: undefined }), /approval time/);
});
