import test from "node:test";
import assert from "node:assert/strict";
import { blankBudget, editExpense, totals } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { makeActivity, validActivityEvent } from "../app/book/activity-model.mjs";
import { validateAndNormalizeAgentProposal } from "../app/book/agent-proposal-model.mjs";
import { payPart, reviewPartPayment, undoPartPayment } from "../app/book/part-payment-model.mjs";
import { entryProvenance } from "../app/book/provenance-model.mjs";
import { stageDraft, listDrafts, reviewDrafts, approveDrafts } from "../app/book/draft-queue-model.mjs";

const date = "2026-12-14";
const bill = { id: "EX0042", description: "Printer", categoryId: "tools", status: "committed", history: ["planned", "committed"], amount: 620, date };
const fixture = (entry = bill) => changeLibrary(emptyLibrary(), { type: "book", name: "Home", project: {
  ...blankBudget(), id: "project", total: 1000, budgetSet: true, period: "2026-12", created: true,
  categories: [{ id: "tools", name: "Tools", owner: "", glCode: "", amount: 800 }],
  expenses: [entry], incomeEntries: [{ id: "IN0001", description: "Salary", amount: 1500, status: "received", history: ["received"], date }],
} });

test("legacy activity loads alongside validated agent attribution", () => {
  const old = { id: "old", at: date, actor: "Maya", category: "Tools", subject: "Printer", verb: "added" };
  assert.ok(validActivityEvent(old));
  const event = makeActivity("Claude", { category: "Draft", subject: "Printer", verb: "drafted",
    actorType: "agent", provider: "anthropic", model: "sonnet", proposalId: "AP1", evidence: [{ kind: "proposal", id: "AP1" }] });
  assert.ok(validActivityEvent(event));
  assert.ok(!validActivityEvent({ ...event, model: undefined }));
  assert.ok(!validActivityEvent({ ...event, evidence: [{ kind: "receipt" }] }));
  const library = fixture(), project = activeBudget(library);
  project.activity = { legacyCount: 0, events: [old, event] };
  assert.deepEqual(activeBudget(parseLibrary(serializeLibrary(library))).activity.events.slice(-2), [old, event]);
});

test("partial payments preserve exact cents, receipt ownership and the unpaid ID; chains undo in reverse", () => {
  const project = activeBudget(fixture());
  const first = reviewPartPayment(project, bill.id, 200.01, date);
  const paid = payPart(project, first, "Maya");
  const open = paid.expenses.find(e => e.id === bill.id);
  const installment = paid.expenses.find(e => e.id !== bill.id);
  assert.equal(open.amount, 419.99);
  assert.equal(installment.amount, 200.01);
  assert.equal(installment.status, "paid");
  assert.equal(totals(paid).left, totals(project).left);
  assert.throws(() => payPart(paid, first, "Maya"), /changed|already/);
  const second = reviewPartPayment(paid, bill.id, 100, date);
  const chained = payPart(paid, second, "Leo");
  assert.throws(() => undoPartPayment(chained, first.id, "Maya"), /changed/);
  const undone = undoPartPayment(undoPartPayment(chained, second.id, "Leo"), first.id, "Maya");
  assert.deepEqual(undone.expenses, project.expenses);
  assert.throws(() => payPart(undone, first, "Maya"), /already/);
});

const store = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};
const pasted = (description, amount = 15) => ({ kind: "paste", entry: { description, amount, date, categoryId: "tools", status: "planned" } });

test("draft staging persists separately and approval is restricted to exactly the visible selection", () => {
  const library = fixture(), storage = store(), prior = serializeLibrary(library);
  const a = stageDraft(storage, library, pasted("Cable"));
  const b = stageDraft(storage, library, pasted("Paper"));
  assert.equal(serializeLibrary(library), prior);
  assert.deepEqual(listDrafts(storage, library).map(draft => draft.id), [a.id, b.id]);
  const review = reviewDrafts(library, storage, [b.id]);
  assert.throws(() => approveDrafts(library, storage, review, [a.id], "Maya"), /visible/);
  const approved = approveDrafts(library, storage, review, [b.id], "Maya");
  const restored = parseLibrary(serializeLibrary(approved));
  assert.deepEqual(activeBudget(restored).expenses.map(entry => entry.description), ["Printer", "Paper"]);
  assert.deepEqual(listDrafts(storage, restored).map(draft => draft.id), [a.id]);
  assert.throws(() => approveDrafts(restored, storage, review, [b.id], "Maya"), /changed|already/);
});

test("batch applies independent visible drafts and rejects changed inputs without mutating either store", () => {
  const library = fixture(), storage = store(), first = stageDraft(storage, library, pasted("Cable"));
  const second = stageDraft(storage, library, pasted("Paper"));
  const review = reviewDrafts(library, storage, [first.id, second.id]);
  const changed = changeLibrary(library, { type: "update", project: editExpense(activeBudget(library), bill.id, { amount: 600 }) });
  assert.throws(() => approveDrafts(changed, storage, review, [first.id, second.id], "Maya"), /changed/);
  assert.equal(activeBudget(changed).expenses.length, 1);
  assert.equal(listDrafts(storage, changed).length, 2);
  const approved = approveDrafts(library, storage, review, [first.id, second.id], "Maya");
  assert.equal(activeBudget(approved).expenses.length, 3);
  assert.equal(listDrafts(storage, approved).length, 0);
});

test("a conflict discovered while preparing the second visible draft leaves the whole batch unapplied", () => {
  const library = fixture(), storage = store();
  const request = { id: "import1", projectId: "project", period: "2026-12", account: { id: "bank", label: "Checking" },
    rows: [{ id: "row1", sourceId: "manual:fixture:1", description: "USB cable", amount: 10, date, currency: "USD",
      direction: "out", checked: true, categoryId: "tools", decision: "new" }] };
  const first = stageDraft(storage, library, { kind: "statement", request });
  const second = stageDraft(storage, library, { kind: "statement", request: { ...request, id: "import2" } });
  const ids = [first.id, second.id], review = reviewDrafts(library, storage, ids);
  assert.deepEqual(review.visible.map(row => row.error), [null, null]);
  assert.throws(() => approveDrafts(library, storage, review, ids, "Maya"), /matches changed/);
  assert.equal(activeBudget(library).statementImports, undefined);
  assert.equal(listDrafts(storage, library).length, 2);
  const approved = approveDrafts(library, storage, review, [first.id], "Maya");
  const imported = activeBudget(approved).expenses.at(-1);
  assert.equal(imported.status, "paid");
  assert.equal(entryProvenance(approved, "project", imported.id).approval.actor, "Maya");
});

test("receipt and agent approvals join evidence and separate drafter from human approver", () => {
  const library = fixture(), storage = store();
  const proposal = validateAndNormalizeAgentProposal(activeBudget(library), { provider: "Anthropic", model: "Sonnet", inputHash: "fixture",
    operations: [{ type: "createPlannedExpense", description: "Scanner", amount: 120, date, categoryId: "tools" }] });
  const receipt = stageDraft(storage, library, { kind: "receipt", entry: { ...pasted("Ink").entry, status: "paid" },
    assets: [{ id: "a0eb0330-d971-45f5-92d8-db876ede5ad3", name: "Ink.jpg", size: 10, type: "image/jpeg", sha256: "a".repeat(64),
      addedAt: new Date().toISOString() }] });
  const agent = stageDraft(storage, library, { kind: "agent", proposal });
  const ids = [receipt.id, agent.id];
  const approved = approveDrafts(library, storage, reviewDrafts(library, storage, ids), ids, "Leo");
  const [, ink, scanner] = activeBudget(approved).expenses;
  assert.equal(ink.receiptIds.length, 1);
  const trail = entryProvenance(approved, "project", scanner.id);
  assert.equal(trail.approval.actor, "Leo");
  assert.deepEqual(trail.evidence, [{ kind: "proposal", id: proposal.id }]);
  assert.ok(trail.activity.some(event => event.actorType === "agent" && event.model === "Sonnet" && event.verb === "drafted"));
});

test("review rejects overpay, subcent amounts and stale terms; full Planned payment can be undone", () => {
  const project = activeBudget(fixture({ ...bill, status: "planned", history: ["planned"] }));
  assert.throws(() => reviewPartPayment(project, bill.id, 620.01, date), /amount/i);
  assert.throws(() => reviewPartPayment(project, bill.id, 0.001, date), /amount/i);
  const review = reviewPartPayment(project, bill.id, 620, date);
  assert.throws(() => payPart(editExpense(project, bill.id, { amount: 610 }), review, "Maya"), /changed/);
  const paid = payPart(project, review, "Maya");
  assert.equal(paid.expenses[0].id, bill.id);
  assert.deepEqual(paid.expenses[0].history, ["planned", "paid"]);
  assert.throws(() => undoPartPayment(editExpense(paid, bill.id, { notes: "new note" }), review.id, "Maya"), /changed/);
  assert.deepEqual(undoPartPayment(paid, review.id, "Maya").expenses, project.expenses);
});

test("provenance follows period context and identifies only a recorded approval by entry ID", () => {
  const library = fixture();
  let project = activeBudget(library);
  assert.equal(entryProvenance(library, project.id, bill.id).approval, null);
  project = payPart(project, reviewPartPayment(project, bill.id, 200, date), "Leo");
  const updated = changeLibrary(library, { type: "update", project });
  const installment = project.expenses.find(e => e.id !== bill.id);
  const trail = entryProvenance(parseLibrary(serializeLibrary(updated)), project.id, installment.id);
  assert.equal(trail.income.entries[0].id, "IN0001");
  assert.equal(trail.budget.total, 1000);
  assert.equal(trail.category.id, "tools");
  assert.equal(trail.entry.id, installment.id);
  assert.equal(trail.approval.actor, "Leo");
  assert.ok(trail.evidence.some(ref => ref.kind === "payment"));
});
