import test from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVITY_LOG_CAP, UNDO_TOAST_MS, activityHeadline, activityLogOf, aiAddEntry, aiCategoriseEntry, appendLogEntry, applyRequest,
  buildBudgetRequest, buildEntryEditRequest, capActivityLog, fromLogActor, logHumanChange, makeLogEntry, toLogActor, toastOpen,
  toastRemainingMs, undoActivity, undoToast, validLogEntry,
} from "../app/book/activity-model.mjs";
import { createAlwaysAllowRule, matchAlwaysAllow, shouldOfferAlwaysAllow } from "../app/book/ai-permissions.mjs";
import { exampleBudget, totals } from "../app/book/model.mjs";

const actor = { kind: "ai", providerId: "claude", model: "opus" };
const T0 = "2027-01-02T10:00:00.000Z";
const later = (seconds) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

function book() {
  const b = exampleBudget();
  return { ...b, members: [{ id: "owner", name: "Shuai" }] };
}
const addCoffee = (b, extra = {}) => aiAddEntry(b, { description: "Coffee", amount: 4.5, categoryId: b.categories[0].id, date: b.startDate, ...extra }, { actor, now: T0 });
const entryOf = (b, id) => b.expenses.find((row) => row.id === id);

test("the undo toast lasts exactly 5 seconds", () => {
  assert.equal(UNDO_TOAST_MS, 5000);
  const { entry } = addCoffee(book());
  const toast = undoToast(entry, 1_000_000);
  assert.equal(toast.logId, entry.id);
  assert.equal(toast.expiresAt - toast.shownAt, 5000);
  assert.equal(toastOpen(toast, 1_004_999), true);
  assert.equal(toastOpen(toast, 1_005_000), false);
  assert.equal(toastRemainingMs(toast, 1_002_000), 3000);
  assert.equal(toastRemainingMs(toast, 2_000_000), 0);
  assert.equal(toastRemainingMs(null), 0);
  assert.match(toast.label, /claude · opus added Coffee/);
});

test("an AI add is written at once, logged as autonomous, and undo removes it", () => {
  const start = book();
  const { budget, entry, record } = addCoffee(start);
  assert.equal(entry.tier, "autonomous");
  assert.equal(entry.action, "entry.add");
  assert.deepEqual(entry.actor, { type: "ai", label: "claude · opus" });
  assert.equal(entry.undoneAt, null);
  assert.equal(entry.undoPayload.op, "remove_entry");
  assert.equal(entryOf(budget, record.id).status, "planned");
  assert.equal(activityLogOf(start).length, 0, "the input book is not mutated");
  assert.equal(validLogEntry(entry), true);

  const undone = undoActivity(budget, entry.id, { now: later(3) });
  assert.equal(undone.kind, "undone");
  assert.equal(entryOf(undone.budget, record.id), undefined);
  const log = activityLogOf(undone.budget);
  assert.equal(log.length, 2, "the undo is logged too");
  assert.equal(log[0].undoneAt, later(3));
  assert.equal(log[1].undoOf, entry.id);
  assert.equal(log[1].actor.type, "human");
  assert.throws(() => undoActivity(undone.budget, entry.id), /already undone/);
  assert.equal(totals(undone.budget).left, totals(start).left);
});

test("a paid AI add moves Left to spend and undo gives it back", () => {
  const start = book();
  const { budget, entry } = addCoffee(start, { status: "paid" });
  assert.equal(totals(budget).left, Math.round((totals(start).left - 4.5) * 100) / 100);
  assert.equal(totals(undoActivity(budget, entry.id).budget).left, totals(start).left);
});

test("sorting a new entry is autonomous and reversible, sorting an old entry asks", () => {
  const { budget, record } = addCoffee(book());
  const target = budget.categories[1].id;
  const sorted = aiCategoriseEntry(budget, { entryId: record.id, categoryId: target }, { actor, now: later(1) });
  assert.equal(sorted.kind, "applied");
  assert.equal(entryOf(sorted.budget, record.id).categoryId, target);
  assert.equal(sorted.entry.tier, "autonomous");
  const back = undoActivity(sorted.budget, sorted.entry.id);
  assert.equal(back.kind, "undone");
  assert.equal(entryOf(back.budget, record.id).categoryId, budget.categories[0].id);
  assert.equal(aiCategoriseEntry(budget, { entryId: record.id, categoryId: budget.categories[0].id }, { actor }).kind, "unchanged");

  const existing = budget.expenses.find((row) => row.id !== record.id);
  const other = budget.categories.find((category) => category.id !== existing.categoryId).id;
  const ask = aiCategoriseEntry(budget, { entryId: existing.id, categoryId: other }, { actor });
  assert.equal(ask.kind, "ask");
  assert.equal(entryOf(budget, existing.id).categoryId, existing.categoryId, "nothing was written");
  assert.equal(activityLogOf(budget).length, 1);
});

test("editing an existing entry asks first and writes only after Approve", () => {
  const start = book();
  const existing = start.expenses[0];
  const req = buildEntryEditRequest(start, { entryId: existing.id, patch: { description: "Renamed" } }, { actor, now: T0 });
  assert.equal(req.amountChanged, false);
  assert.deepEqual(req.changes.map((change) => [change.label, change.after]), [["Description", "Renamed"]]);
  assert.equal(entryOf(start, existing.id).description, existing.description, "building a request writes nothing");

  const { budget, entry } = applyRequest(start, req, { now: later(2) });
  assert.equal(entry.tier, "approved");
  assert.equal(entryOf(budget, existing.id).description, "Renamed");
  assert.equal(undoActivity(budget, entry.id).kind, "undone");
  assert.equal(entryOf(undoActivity(budget, entry.id).budget, existing.id).description, existing.description);
});

test("an amount edit and a budget change are flagged as money and always ask", () => {
  const start = book();
  const existing = start.expenses[0];
  const amountReq = buildEntryEditRequest(start, { entryId: existing.id, patch: { amount: existing.amount + 10 } }, { actor });
  assert.equal(amountReq.amountChanged, true);
  const budgetReq = buildBudgetRequest(start, { total: start.total + 100 }, { actor });
  assert.equal(budgetReq.budgetChanged, true);
  assert.equal(budgetReq.amountChanged, true);
  const applied = applyRequest(start, budgetReq);
  assert.equal(applied.budget.total, start.total + 100);
  assert.equal(applied.entry.budgetChanged, true);
  assert.equal(undoActivity(applied.budget, applied.entry.id).budget.total, start.total);
  assert.throws(() => buildEntryEditRequest(start, { entryId: existing.id, patch: { history: [] } }, { actor }), /cannot be changed by AI/);
});

test("undo becomes an ask card when the target changed after it was logged", () => {
  const { budget, entry, record } = addCoffee(book());
  const changed = { ...budget, expenses: budget.expenses.map((row) => (row.id === record.id ? { ...row, description: "Latte" } : row)) };
  const result = undoActivity(changed, entry.id);
  assert.equal(result.kind, "ask");
  assert.equal(entryOf(changed, record.id).description, "Latte", "nothing was overwritten");
  assert.equal(result.request.undoOf, entry.id);
  assert.equal(result.request.amountChanged, true);
  assert.match(result.request.changes[0].before, /Latte/);
  const approved = applyRequest(changed, result.request, { now: later(9) });
  assert.equal(entryOf(approved.budget, record.id), undefined);
  assert.equal(activityLogOf(approved.budget).find((row) => row.id === entry.id).undoneAt, later(9));
  // An old request never overwrites newer work.
  assert.throws(() => applyRequest(approved.budget, result.request), /changed after the AI asked/);
});

test("undo stays in the log after the toast closes, and already-gone targets are marked undone", () => {
  const { budget, entry, record } = addCoffee(book());
  const toast = undoToast(entry, 0);
  assert.equal(toastOpen(toast, 6000), false);
  assert.equal(activityLogOf(budget).find((row) => row.id === entry.id).undoPayload.op, "remove_entry");
  const removedByHand = { ...budget, expenses: budget.expenses.filter((row) => row.id !== record.id) };
  const result = undoActivity(removedByHand, entry.id, { now: later(4) });
  assert.equal(result.kind, "undone");
  assert.equal(activityLogOf(result.budget)[0].undoneAt, later(4));
});

test("always allow: three approvals offer it, a rule then covers the small change, never a money change", () => {
  let b = book();
  const rows = b.expenses.slice(0, 4);
  const log = () => activityLogOf(b);
  let lastRequest;
  for (const [index, row] of rows.slice(0, 3).entries()) {
    lastRequest = buildEntryEditRequest(b, { entryId: row.id, patch: { description: `Renamed ${index}` } }, { actor, now: later(index) });
    assert.equal(matchAlwaysAllow([], lastRequest), null);
    b = applyRequest(b, lastRequest, { now: later(index) }).budget;
    assert.equal(shouldOfferAlwaysAllow(log(), lastRequest), index === 2, `after approval ${index + 1}`);
  }
  const rule = createAlwaysAllowRule(lastRequest, { id: "AA1", now: T0 });
  const next = buildEntryEditRequest(b, { entryId: rows[3].id, patch: { description: "Covered" } }, { actor });
  assert.equal(matchAlwaysAllow([rule], next)?.id, "AA1");
  const auto = applyRequest(b, next, { ruleId: rule.id });
  assert.equal(auto.entry.ruleId, "AA1");
  assert.equal(auto.entry.tier, "approved");
  assert.equal(shouldOfferAlwaysAllow([...log(), auto.entry], next, { rules: [rule] }), false);
  // The same row asking to change its amount is not covered.
  const money = buildEntryEditRequest(auto.budget, { entryId: rows[3].id, patch: { amount: rows[3].amount + 1 } }, { actor });
  assert.equal(matchAlwaysAllow([rule], money), null);
  assert.equal(matchAlwaysAllow([rule], buildBudgetRequest(auto.budget, { total: auto.budget.total + 1 }, { actor })), null);
});

test("the log never stores secrets, and is capped with undone rows dropped first", () => {
  assert.throws(() => makeLogEntry({
    actor: { type: "ai", label: "claude" }, tier: "autonomous", action: "entry.add", target: { kind: "entry", id: "x" },
    after: { description: "x", apiKey: "sk-123" },
  }), /never go in the activity log/);
  const make = (n, undone) => ({ ...makeLogEntry({ actor: { type: "human", label: "You" }, tier: "human", action: "entry.edit", target: { kind: "entry", id: `e${n}` }, now: later(n) }), undoneAt: undone ? later(n) : null });
  const rows = [make(1, false), make(2, true), make(3, false), make(4, false)];
  assert.deepEqual(capActivityLog(rows, 3).map((row) => row.target.id), ["e1", "e3", "e4"]);
  assert.deepEqual(capActivityLog(rows, 2).map((row) => row.target.id), ["e3", "e4"]);
  assert.equal(ACTIVITY_LOG_CAP, 2000);
  let b = book();
  b = appendLogEntry(b, rows[0]);
  assert.equal(activityLogOf(b).length, 1);
  assert.throws(() => appendLogEntry(b, { id: "bad" }), /activity log/);
});

test("human changes share the one log, and actors round-trip with their ids", () => {
  const b = book();
  const row = b.expenses[0];
  const { budget, entry } = logHumanChange(b, {
    action: "entry.edit", target: { kind: "entry", id: row.id }, before: row, after: { ...row, description: "By hand" },
    undoPayload: { op: "restore_entry", targetId: row.id, snapshot: row }, now: T0,
  });
  assert.equal(entry.tier, "human");
  assert.deepEqual(entry.actor, { type: "human", label: "Shuai" });
  assert.equal(activityLogOf(budget).length, 1);
  assert.match(activityHeadline(entry), /^You changed/);
  assert.deepEqual(fromLogActor(toLogActor(actor), { providerId: "claude" }), actor);
  assert.throws(() => toLogActor({ kind: "robot" }), TypeError);
  assert.throws(() => aiAddEntry(b, { description: "x", amount: 1 }, { actor: { kind: "human", memberId: "owner" } }), /Only an AI actor/);
});
