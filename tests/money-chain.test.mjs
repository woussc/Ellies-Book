import test from "node:test";
import assert from "node:assert/strict";
import {
  addEntry, advanceExpense, blankBudget, editExpense, leftToSpend, parseBook, removeExpense, serializeBook, totals, validateBudget,
} from "../app/book/model.mjs";
import { createAccount } from "../app/book/accounts-model.mjs";
import { resolveRoughRate } from "../app/book/currency-model.mjs";
import { approveBudgetDraft, deleteBudgetDraft, discardBudgetDraft, setBudgetDraft } from "../app/book/budget-draft-model.mjs";
import { payPart, reviewPartPayment } from "../app/book/part-payment-model.mjs";

const owner = { kind: "name", name: "Ellie" };
const human = { kind: "human", memberId: "owner" };
const NOW = "2027-01-02T10:00:00.000Z";

function book(extra = {}) {
  const b = {
    ...blankBudget("Household"), name: "Ellie", created: true, period: "2027-01", startDate: "2027-01-01", endDate: "2027-01-31",
    total: 1000, budgetSet: true, ...extra,
  };
  b.categories = b.categories.map((c, i) => ({ ...c, amount: i === 0 ? 1000 : 0 }));
  b.accounts = [
    createAccount({ id: "cash", name: "Cash", type: "cash", balance: 200, owner }),
    createAccount({ id: "bank", name: "Bank", type: "bank", balance: 900, owner }),
    createAccount({ id: "visa", name: "Visa", type: "credit_card", balance: 300, owner }),
  ];
  return b;
}
const spend = (patch = {}) => ({ description: "Lunch", amount: 20, categoryId: "category-0", date: "2027-01-05", ...patch });
const balances = (b) => Object.fromEntries(b.accounts.map((a) => [a.id, a.balance]));

test("a €12 cash lunch lands in a USD book at a rough rate, counts, and is a surprise", () => {
  let b = book();
  // An earlier card charge sets the rate: 13.80 USD for 12 EUR is 1.15.
  b = addEntry(b, spend({ description: "Dinner", originalAmount: 12, originalCurrency: "EUR", chargedAmount: 13.8, fromAccountId: "visa", date: "2027-01-03" }), { actor: human, now: NOW });
  assert.equal(resolveRoughRate(b, "EUR").source, "last_charge");
  b = addEntry(b, spend({ originalAmount: 12, originalCurrency: "EUR", fromAccountId: "cash" }), { actor: human, now: NOW });
  const lunch = b.expenses.at(-1);
  assert.equal(lunch.amount, 13.8);
  assert.equal(lunch.roughRate, 1.15);
  assert.equal(lunch.roughRateSource, "last_charge");
  assert.equal(lunch.chargedAmount, undefined);
  assert.equal(lunch.isSurprise, true);
  assert.equal(lunch.isNew, true);
  assert.equal(b.bookCurrency, "USD");
  assert.equal(leftToSpend(b), 972.4);
  assert.equal(balances(b).cash, 200 - 13.8);
});

test("no known rate and no typed rate refuses, a typed rate works, a charge wins over a rate", () => {
  const b = book();
  assert.throws(() => resolveRoughRate(b, "EUR"), /Enter a rough rate for EUR/);
  assert.throws(() => resolveRoughRate(b, "eur"), /currency code/);
  assert.throws(() => resolveRoughRate(b, "EUR", -1), /above zero/);
  assert.deepEqual(resolveRoughRate(b, "EUR", 1.1), { rate: 1.1, source: "typed" });
  const typed = addEntry(b, spend({ originalAmount: 10, originalCurrency: "EUR", roughRate: 1.1 }));
  assert.equal(typed.expenses[0].amount, 11);
  assert.equal(typed.expenses[0].roughRateSource, "typed");
  const charged = addEntry(b, spend({ originalAmount: 10, originalCurrency: "EUR", chargedAmount: 10.55, roughRate: 1.1 }));
  assert.equal(charged.expenses[0].amount, 10.55);
  assert.equal(charged.expenses[0].roughRate, undefined);
  assert.throws(() => addEntry(b, spend({ originalAmount: 10, originalCurrency: "USD", roughRate: 1 })), /already in the book currency/);
});

test("the newest charge in a currency sets the rate", () => {
  let b = book();
  b = addEntry(b, spend({ originalAmount: 10, originalCurrency: "GBP", chargedAmount: 12, date: "2027-01-02" }));
  b = addEntry(b, spend({ originalAmount: 10, originalCurrency: "GBP", chargedAmount: 13, date: "2027-01-09" }));
  b = addEntry(b, spend({ originalAmount: 10, originalCurrency: "GBP", roughRate: 1.2, date: "2027-01-20" }));
  assert.equal(resolveRoughRate(b, "GBP", 5).rate, 1.3);
});

test("surprise is set once at creation and never recomputed", () => {
  let b = book();
  b = addEntry(b, spend({ id: "a", status: "planned" }));
  b = addEntry(b, spend({ id: "b", status: "committed" }));
  b = addEntry(b, spend({ id: "c", status: "paid" }));
  const flag = (id) => b.expenses.find((e) => e.id === id).isSurprise;
  assert.deepEqual([flag("a"), flag("b"), flag("c")], [false, true, true]);
  b = advanceExpense(advanceExpense(b, "a"), "a");
  b = editExpense(b, "c", { amount: 25 });
  assert.equal(flag("a"), false, "a planned bill that is paid later is not a surprise");
  assert.equal(flag("c"), true);
});

test("surprise is true only for a spend created straight at paid", () => {
  let b = book();
  b = addEntry(b, spend({ id: "direct", status: "paid" }));
  b = addEntry(b, spend({ id: "plan", status: "planned" }));
  b = addEntry(b, spend({ id: "bill", status: "committed" }));
  b = addEntry(b, spend({ id: "default" }));
  const flag = (id) => b.expenses.find((e) => e.id === id).surprise;
  assert.deepEqual(["direct", "plan", "bill", "default"].map(flag), [true, false, false, true]);
  // planned -> committed -> paid, and committed -> paid: never a surprise.
  b = advanceExpense(advanceExpense(b, "plan"), "plan");
  b = advanceExpense(b, "bill");
  assert.deepEqual(b.expenses.find((e) => e.id === "plan").history, ["planned", "committed", "paid"]);
  assert.equal(flag("plan"), false, "planned -> paid is not a surprise");
  assert.equal(b.expenses.find((e) => e.id === "bill").status, "paid");
  assert.equal(flag("bill"), false, "committed -> paid is not a surprise");
  // Editing the stage or amount never recomputes it.
  b = editExpense(b, "direct", { amount: 25 });
  b = editExpense(b, "plan", { status: "planned" });
  assert.equal(flag("direct"), true);
  assert.equal(flag("plan"), false);
  // Transfers and card payments are never surprises.
  b = addEntry(b, { entryKind: "transfer", description: "Top up", amount: 10, date: "2027-01-06", fromAccountId: "bank", toAccountId: "cash" });
  assert.equal(b.expenses.at(-1).surprise, false);
  assert.throws(() => validateBudget({ ...b, expenses: b.expenses.map((e) => e.entryKind === "transfer" ? { ...e, surprise: true } : e) }), /spending history/);
  assert.throws(() => validateBudget({ ...b, expenses: b.expenses.map((e, i) => i ? e : { ...e, surprise: "yes" }) }), /spending history/);
});

test("surprise survives a save and open, and a part payment keeps the bill's value", () => {
  let b = book();
  b = addEntry(b, spend({ id: "direct", status: "paid" }));
  b = addEntry(b, spend({ id: "bill", status: "committed", amount: 100 }));
  const back = parseBook(serializeBook(b));
  assert.deepEqual(back.expenses.map((e) => e.surprise), [true, false]);
  assert.deepEqual(back, b);
  const review = reviewPartPayment(b, "bill", 40, "2027-01-08");
  const paid = payPart(b, { ...review, id: "pay-1" }, "Ellie");
  assert.ok(paid.expenses.every((e) => e.surprise === false || e.id === "direct"));
});

test("Left to spend is approved - paid - still to pay, null without a budget, and may go negative", () => {
  let b = book();
  b = addEntry(b, spend({ id: "p", amount: 100, status: "paid" }));
  b = addEntry(b, spend({ id: "c", amount: 50, status: "committed" }));
  b = addEntry(b, spend({ id: "n", amount: 400, status: "planned" }));
  assert.equal(leftToSpend(b), 850);
  assert.equal(leftToSpend({ ...b, budgetSet: false }), null);
  assert.equal(leftToSpend({ ...b, budgetSet: undefined, total: 0 }), null);
  b = addEntry(b, spend({ id: "big", amount: 900 }));
  assert.equal(leftToSpend(b), -50);
  // Only spends dated inside the period count. Narrowing the period to end 4 Jan drops all of them.
  assert.equal(leftToSpend({ ...b, endDate: "2027-01-04" }), 1000);
  assert.equal(leftToSpend({ ...b, startDate: "2027-01-06" }), 1000);
});

test("a transfer and a card payment leave totals and Left to spend unchanged, and move balances", () => {
  const base = addEntry(book(), spend({ amount: 100, fromAccountId: "bank" }));
  const before = { totals: totals(base), left: leftToSpend(base) };
  let b = addEntry(base, { entryKind: "transfer", description: "To savings", amount: 300, date: "2027-01-06", fromAccountId: "bank", toAccountId: "cash" });
  b = addEntry(b, { entryKind: "card_payment", description: "Visa bill", amount: 120, date: "2027-01-07", fromAccountId: "bank", toAccountId: "visa" });
  assert.deepEqual(totals(b), before.totals);
  assert.equal(leftToSpend(b), before.left);
  const [transfer, payment] = b.expenses.slice(-2);
  for (const e of [transfer, payment]) {
    assert.deepEqual(e.history, ["paid"]);
    assert.equal(e.isSurprise, false);
    assert.equal(e.categoryId, undefined);
  }
  // spend 100 from bank, transfer 300 bank to cash, pay 120 of the Visa bill from bank.
  assert.deepEqual(balances(b), { cash: 500, bank: 900 - 100 - 300 - 120, visa: 300 - 120 });
  assert.throws(() => addEntry(base, { entryKind: "transfer", description: "x", amount: 1, date: "2027-01-06", fromAccountId: "bank", toAccountId: "bank" }), /two different accounts/);
  assert.throws(() => addEntry(base, { entryKind: "card_payment", description: "x", amount: 1, date: "2027-01-06", fromAccountId: "visa", toAccountId: "visa" }), /not from a card/);
  assert.throws(() => addEntry(base, { entryKind: "card_payment", description: "x", amount: 1, date: "2027-01-06", fromAccountId: "bank", toAccountId: "cash" }), /credit card/);
  assert.throws(() => addEntry(base, { entryKind: "transfer", description: "x", amount: 1, date: "2027-01-06", categoryId: "category-0", fromAccountId: "bank", toAccountId: "cash" }), /no category/);
  assert.throws(() => addEntry(base, { entryKind: "transfer", description: "x", amount: 1, date: "2027-01-06", status: "committed", fromAccountId: "bank", toAccountId: "cash" }), /always Paid/);
  assert.throws(() => addEntry(base, { entryKind: "card_payment", description: "x", amount: 500, date: "2027-01-06", fromAccountId: "bank", toAccountId: "visa" }), /more than Visa owes/);
});

test("paid spends lower a bank balance and raise a card's owed amount, and removing one puts it back", () => {
  let b = addEntry(book(), spend({ id: "s1", amount: 40, fromAccountId: "bank" }));
  b = addEntry(b, spend({ id: "s2", amount: 60, fromAccountId: "visa" }));
  b = addEntry(b, spend({ id: "s3", amount: 70, status: "committed", fromAccountId: "bank" }));
  assert.deepEqual(balances(b), { cash: 200, bank: 860, visa: 360 });
  b = advanceExpense(b, "s3");
  assert.equal(balances(b).bank, 790);
  b = editExpense(b, "s1", { amount: 50 });
  assert.equal(balances(b).bank, 780);
  b = removeExpense(b, "s2");
  assert.deepEqual(balances(b), { cash: 200, bank: 780, visa: 300 });
});

test("paying part of a bill keeps its surprise flag and moves the paid part", () => {
  let b = addEntry(book(), spend({ id: "bill", amount: 100, status: "committed", fromAccountId: "bank" }));
  const review = reviewPartPayment(b, "bill", 40, "2027-01-10");
  b = payPart(b, review, "Ellie");
  const paid = b.expenses.find((e) => e.id !== "bill");
  assert.equal(paid.entryKind, "spend");
  assert.equal(paid.isSurprise, true);
  assert.equal(paid.fromAccountId, "bank");
  assert.equal(b.accounts.find((a) => a.id === "bank").balance, 860);
  assert.equal(leftToSpend(b), 900);
});

test("a draft changes no total until approved, and discard and delete are one function", () => {
  const b = addEntry(book(), spend({ amount: 100 }));
  const drafted = setBudgetDraft(b, { total: 2000, allocations: [{ categoryId: "category-1", amount: 500 }], actor: human, now: NOW });
  assert.equal(leftToSpend(drafted), leftToSpend(b));
  assert.deepEqual(totals(drafted), totals(b));
  assert.equal(deleteBudgetDraft, discardBudgetDraft);
  assert.equal(leftToSpend(deleteBudgetDraft(drafted)), 900);
  const approved = approveBudgetDraft(drafted, { now: NOW });
  assert.equal(leftToSpend(approved), 1900);
  assert.equal(approved.budgetDraft, undefined);
  assert.equal(approved.events.at(-1).at, NOW);
});

test("a book saved as SGD round-trips as SGD, and a new book is USD", () => {
  const sgd = addEntry({ ...book(), bookCurrency: "SGD", accounts: [] }, spend({ amount: 12.5 }));
  const restored = parseBook(serializeBook(sgd));
  assert.equal(restored.bookCurrency, "SGD");
  assert.equal(restored.schemaVersion, 3);
  assert.equal(blankBudget().bookCurrency, "USD");
  assert.match(restored.events.at(-1).text, /Paid/);
  assert.throws(() => validateBudget({ ...restored, bookCurrency: "XYZ" }), /book currency/);
});

test("a Build 2 book is rejected with the exact Build 3 message, and nothing is migrated", () => {
  const message = "This book was made by an earlier TabCheck build and can't be opened in Build 3.";
  const current = serializeBook(book());
  const old = current.replace(/"schemaVersion":3,?/, "");
  assert.notEqual(old, current);
  assert.throws(() => parseBook(old), (error) => error.message === message);
  assert.throws(() => parseBook(current.replace('"schemaVersion":3', '"schemaVersion":2')), (error) => error.message === message);
  assert.throws(() => validateBudget({ ...book(), schemaVersion: undefined }), (error) => error.message === message);
});
