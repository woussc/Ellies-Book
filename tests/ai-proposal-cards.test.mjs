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
