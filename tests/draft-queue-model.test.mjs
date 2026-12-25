import test from "node:test";
import assert from "node:assert/strict";
import { blankBudget } from "../app/book/model.mjs";
import { changeLibrary, emptyLibrary, activeBudget } from "../app/book/library-model.mjs";
import { validateAndNormalizeAgentProposal } from "../app/book/agent-proposal-model.mjs";
import {
  agentCardBlockers,
  approveDrafts,
  listDrafts,
  reviewAgentCard,
  reviewDrafts,
  stageDraft,
} from "../app/book/draft-queue-model.mjs";

const date = "2026-12-14";
const fixture = () => changeLibrary(emptyLibrary(), { type: "book", name: "Home", project: {
  ...blankBudget(), id: "project", total: 1000, budgetSet: true, period: "2026-12", created: true,
  startDate: "2026-12-01", endDate: "2026-12-31",
  categories: [
    { id: "tools", name: "Tools", owner: "", glCode: "", amount: 800 },
    { id: "food", name: "Food", owner: "", glCode: "", amount: 200 },
  ],
  expenses: [], incomeEntries: [],
} });
const store = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};
const card = (needs, extra = {}) => ({
  kind: "agent-card",
  intake: {
    card: { kind: extra.kind || "spend", description: extra.description || "Market", amount: extra.amount || 12, notes: "", categoryName: extra.categoryName, date: extra.date || date },
    needs,
    provider: "Grok",
    model: "grok-4",
    inputHash: "fixture-hash",
  },
});

test("agent-card stages though category is unresolved", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "unknown", original: "Grocries" } }));
  assert.equal(draft.kind, "agent-card");
  assert.throws(() => stageDraft(storage, library, { kind: "agent", proposal: { reviewState: "proposed", createdAt: new Date().toISOString() } }));
});

test("agent-card approve throws until category chosen", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "unknown", original: "Grocries" } }));
  const review = reviewDrafts(library, storage, [draft.id]);
  assert.equal(review.visible[0].error, null);
  assert.throws(() => approveDrafts(library, storage, review, [draft.id], "Maya"), /Choose a category before approving this item/);
});

test("agent-card approve throws until date chosen", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ date: { reason: "missing", original: "" } }, { categoryName: "Tools" }));
  const review = reviewDrafts(library, storage, [draft.id]);
  assert.throws(() => approveDrafts(library, storage, review, [draft.id], "Maya"), /Choose a date inside this book's dates/);
});

test("reviewAgentCard rejects foreign category id and out-of-period date", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "missing", original: "" }, date: { reason: "missing", original: "" } }));
  assert.throws(() => reviewAgentCard(storage, library, draft, { categoryId: "missing" }), /Choose a category in the open project/);
  assert.throws(() => reviewAgentCard(storage, library, draft, { date: "2026-11-01" }), /Choose a date inside this book's dates/);
});

test("approved agent-card applies chosen categoryId to the allocation", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "unknown", original: "Grocries" } }, { kind: "allocation", description: "Category allocation", amount: 150 }));
  reviewAgentCard(storage, library, draft, { categoryId: "food" });
  const current = listDrafts(storage, library)[0];
  const approved = activeBudget(approveDrafts(library, storage, reviewDrafts(library, storage, [current.id]), [current.id], "Maya"));
  assert.equal(approved.categories.find(category => category.id === "food").amount, 150);
  assert.equal(approved.categories.find(category => category.id === "tools").amount, 800);
});

test("stale or deleted chosen category re-blocks approve", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "unknown", original: "Grocries" } }));
  reviewAgentCard(storage, library, draft, { categoryId: "food" });
  const current = listDrafts(storage, library)[0];
  const shrunk = changeLibrary(library, { type: "update", project: { ...activeBudget(library), categories: activeBudget(library).categories.filter(category => category.id !== "food") } });
  assert.equal(agentCardBlockers(current, activeBudget(shrunk)).length > 0, true);
});

test("agentCardBlockers is empty only when all needs satisfied", () => {
  const library = fixture(), storage = store();
  const draft = stageDraft(storage, library, card({ category: { reason: "missing", original: "" }, date: { reason: "missing", original: "" } }));
  assert.equal(agentCardBlockers(draft, activeBudget(library)).length, 2);
  reviewAgentCard(storage, library, draft, { categoryId: "tools" });
  const withCategory = listDrafts(storage, library)[0];
  assert.equal(agentCardBlockers(withCategory, activeBudget(library)).length, 1);
  reviewAgentCard(storage, library, withCategory, { date });
  const ready = listDrafts(storage, library)[0];
  assert.equal(agentCardBlockers(ready, activeBudget(library)).length, 0);
});

test("agent path still rejects an invalid proposal", () => {
  const library = fixture();
  const proposal = validateAndNormalizeAgentProposal(activeBudget(library), {
    provider: "Grok", model: "grok-4", inputHash: "fixture",
    operations: [{ type: "createPlannedExpense", description: "Nope", amount: 1, date, categoryName: "Missing" }],
  });
  assert.equal(proposal.validation.valid, false);
});
