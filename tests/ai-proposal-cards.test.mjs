import test from "node:test";
import assert from "node:assert/strict";
import { exampleBudget } from "../app/book/model.mjs";
import {
  buildAskAiProposalMessages,
  cardsToOperations,
  parseAiProposalCards,
  proposalFromProviderText,
} from "../app/book/ai-proposal-cards.mjs";

const budget = { ...exampleBudget(), sample: false };

test("proposal card parser accepts spend, bill and allocation JSON", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    cards: [
      { kind: "spend", description: "Coffee", amount: 4.5, date: "2026-11-12", categoryName: budget.categories[1].name },
      { kind: "bill", description: "Internet", amount: 60, date: "2026-11-20", categoryName: budget.categories[0].name },
      { kind: "allocation", categoryName: budget.categories[1].name, amount: 800 },
    ],
  }), budget);
  assert.equal(parsed.cards.length, 3);
  assert.deepEqual(parsed.operations.map((operation) => operation.type), ["createPlannedExpense", "createPlannedExpense", "assignAllocation"]);
  assert.equal(parsed.operations[1].notes, "Bill reminder");
});

test("proposal card parser also accepts the existing operations contract", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    operations: [{ type: "createPlannedExpense", description: "Train", amount: 12, date: "2026-11-08", categoryName: budget.categories[2].name }],
  }), budget);
  assert.equal(parsed.cards[0].kind, "spend");
  assert.equal(cardsToOperations(parsed.cards)[0].status, "planned");
});

test("malformed provider output fails closed and never invents a ledger write", () => {
  assert.throws(() => parseAiProposalCards("not json", budget), /valid proposal JSON/);
  assert.throws(() => parseAiProposalCards(JSON.stringify({ cards: [{ kind: "spend" }] }), budget), /spend draft, bill reminder, or category adjustment/);
});

test("unknown category is never substituted", () => {
  const result = proposalFromProviderText({
    budget,
    text: JSON.stringify({ cards: [{ kind: "spend", description: "Market", amount: 18.2, date: "2026-11-09", categoryName: "Grocries" }] }),
    provider: "Grok",
    model: "grok-4",
    inputHash: "a".repeat(64),
  });
  assert.equal(result.cards[0].needs.category.reason, "unknown");
  assert.equal(result.cards[0].needs.category.original, "Grocries");
  assert.equal(Boolean(result.cards[0].categoryName), false);
  assert.equal(result.proposal, null);
});

test("missing category on allocation keeps card but no operation", () => {
  const result = proposalFromProviderText({
    budget,
    text: JSON.stringify({ cards: [{ kind: "allocation", amount: 80 }] }),
    provider: "Grok",
    model: "grok-4",
    inputHash: "a".repeat(64),
  });
  assert.equal(result.cards.length, 1);
  assert.equal(result.proposal, null);
  assert.equal(cardsToOperations(result.cards).length, 0);
});

test("ambiguous duplicate names need a pick", () => {
  const dup = { ...budget, categories: [...budget.categories, { ...budget.categories[0], id: "dup-home" }] };
  const parsed = parseAiProposalCards(JSON.stringify({
    cards: [{ kind: "spend", description: "Market", amount: 10, date: "2026-11-09", categoryName: budget.categories[0].name }],
  }), dup);
  assert.equal(parsed.cards[0].needs.category.reason, "ambiguous");
});

test("exact match is case-insensitive and resolves", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    cards: [{ kind: "spend", description: "Market", amount: 10, date: "2026-11-09", categoryName: budget.categories[1].name.toUpperCase() }],
  }), budget);
  assert.equal(parsed.cards[0].needs, undefined);
  assert.equal(parsed.cards[0].categoryName, budget.categories[1].name);
});

test("missing date is not defaulted to today", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    cards: [{ kind: "spend", description: "Market", amount: 10, categoryName: budget.categories[1].name }],
  }), budget);
  assert.equal(parsed.cards[0].date, "");
  assert.equal(parsed.cards[0].needs.date.reason, "missing");
});

test("2026-02-31 is invalid and out-of-period is not clamped", () => {
  const invalid = parseAiProposalCards(JSON.stringify({
    cards: [{ kind: "spend", description: "Market", amount: 10, date: "2026-02-31", categoryName: budget.categories[1].name }],
  }), budget);
  assert.equal(invalid.cards[0].date, "");
  assert.equal(invalid.cards[0].needs.date.reason, "invalid");
  const outside = parseAiProposalCards(JSON.stringify({
    cards: [{ kind: "spend", description: "Market", amount: 10, date: "2026-12-01", categoryName: budget.categories[1].name }],
  }), budget);
  assert.equal(outside.cards[0].date, "");
  assert.equal(outside.cards[0].needs.date.reason, "outside");
});

test("fallback operations derive from cards", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    operations: [{ type: "createPlannedExpense", description: "Train", amount: 12, date: "2026-11-08", categoryName: budget.categories[2].name }],
  }), budget);
  assert.deepEqual(parsed.operations, cardsToOperations(parsed.cards));
});

test("fallback with unsupported operation type is rejected", () => {
  assert.throws(() => parseAiProposalCards(JSON.stringify({
    operations: [{ type: "deleteExpense", targetId: "rent" }],
  }), budget), /can't review yet/);
});

test("dropped items are counted", () => {
  const parsed = parseAiProposalCards(JSON.stringify({
    cards: [
      { kind: "spend", description: "Market", amount: 10, date: "2026-11-09", categoryName: budget.categories[1].name },
      { kind: "spend", description: "", amount: 10, date: "2026-11-09" },
    ],
  }), budget);
  assert.equal(parsed.skipped, 1);
});

test("complete cards still produce a valid proposed review", () => {
  const result = proposalFromProviderText({
    budget,
    text: JSON.stringify({ cards: [{ kind: "spend", description: "Market", amount: 18.2, date: "2026-11-09", categoryName: budget.categories[1].name }] }),
    provider: "Grok",
    model: "grok-4",
    inputHash: "a".repeat(64),
  });
  assert.equal(result.proposal.validation.valid, true);
  assert.equal(result.incomplete.length, 0);
});

test("validated provider text becomes a reviewable proposal with an input hash", () => {
  const request = buildAskAiProposalMessages(budget, "# snapshot", "Flag groceries");
  assert.match(request.messages[1].content, /Flag groceries/);
  const result = proposalFromProviderText({
    budget,
    text: JSON.stringify({ cards: [{ kind: "spend", description: "Market", amount: 18.2, date: "2026-11-09", categoryName: budget.categories[1].name }] }),
    provider: "Grok",
    model: "grok-4",
    inputHash: request.inputHash,
  });
  assert.equal(result.proposal.provider, "Grok");
  assert.equal(result.proposal.validation.valid, true);
  assert.equal(result.proposal.reviewState, "proposed");
});
