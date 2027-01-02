import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACCOUNT_TYPES, BOOK_CURRENCIES, BUDGET_STATUSES, ENTRY_KINDS, ENTRY_STATUSES, INCOME_STATUSES,
  SCHEMA_VERSION, STAGE_LABELS, isSpendEntry,
} from "../app/book/money-types.mjs";
import * as model from "../app/book/model.mjs";
import { accountName, createAccount } from "../app/book/accounts-model.mjs";

const { balanceProfile, blankBudget, editExpense, exampleBudget, isSurpriseAtCreation, money, parseBook, serializeBook, totals, validateBudget } = model;

test("closed enums and stage labels match the Build 3 contract", () => {
  assert.deepEqual(ENTRY_STATUSES, ["planned", "committed", "paid"]);
  assert.deepEqual(INCOME_STATUSES, ["expected", "received"]);
  assert.deepEqual(BUDGET_STATUSES, ["draft", "approved"]);
  assert.deepEqual(ENTRY_KINDS, ["spend", "income", "transfer", "card_payment"]);
  assert.deepEqual(ACCOUNT_TYPES, ["cash", "bank", "credit_card", "ewallet", "other"]);
  assert.deepEqual(BOOK_CURRENCIES, ["USD", "SGD", "EUR", "GBP", "JPY", "AUD", "CAD"]);
  assert.equal(SCHEMA_VERSION, 3);
  assert.equal(STAGE_LABELS.committed, "Still to pay");
  assert.ok(Object.values(STAGE_LABELS).every((label) => label !== "Committed"));
  assert.ok(Object.isFrozen(ENTRY_STATUSES) && Object.isFrozen(STAGE_LABELS));
  assert.equal(model.STAGE_LABELS, STAGE_LABELS);
  assert.equal(model.ENTRY_STATUSES, ENTRY_STATUSES);
});

test("new books default to USD and keep the currency they were made with", () => {
  assert.equal(blankBudget().bookCurrency, "USD");
  const sgd = { ...blankBudget("Household", { bookCurrency: "SGD" }), total: 100 };
  assert.equal(parseBook(serializeBook(sgd)).bookCurrency, "SGD");
  assert.match(money(12.5, "SGD"), /^SGD.12\.50$/);
  assert.equal(money(12.5), "$12.50");
  assert.throws(() => validateBudget({ ...sgd, bookCurrency: "XYZ" }), /book currency/);
  assert.throws(() => validateBudget({ ...sgd, schemaVersion: 2 }), /earlier TabCheck build/);
  assert.doesNotThrow(() => validateBudget({ ...sgd, schemaVersion: 3 }));
});

function withAccounts() {
  const owner = { kind: "name", name: "Ellie" };
  const b = { ...exampleBudget(), sample: false, bookCurrency: "USD" };
  b.accounts = [
    createAccount({ id: "bank", name: "Bank", type: "bank", balance: 900, owner }),
    createAccount({ id: "card", name: "Visa", type: "credit_card", balance: 200, owner }),
  ];
  return b;
}

test("transfers and card payments are not spends", () => {
  const base = withAccounts();
  const move = (extra) => ({ description: "Move", amount: 300, status: "paid", history: ["paid"], date: "2026-11-05", ...extra });
  const withMoves = { ...base, expenses: [...base.expenses,
    move({ id: "t1", entryKind: "transfer", fromAccountId: "bank", toAccountId: "card" }),
    move({ id: "p1", entryKind: "card_payment", fromAccountId: "bank", toAccountId: "card" }),
  ] };
  validateBudget(withMoves);
  assert.deepEqual(totals(withMoves), totals(base));
  assert.deepEqual(balanceProfile(withMoves), balanceProfile(base));
  assert.equal(isSpendEntry({}), true);
  assert.equal(isSpendEntry({ entryKind: "spend" }), true);
  assert.equal(isSpendEntry({ entryKind: "transfer" }), false);
  assert.equal(accountName(withMoves.accounts, undefined), "No account");
});

test("transfers and card payments reject categories, stages and bad accounts", () => {
  const base = withAccounts();
  const payment = { id: "p1", entryKind: "card_payment", description: "Visa bill", amount: 50, status: "paid", history: ["paid"], date: "2026-11-05", fromAccountId: "bank", toAccountId: "card" };
  const check = (patch) => validateBudget({ ...base, expenses: [...base.expenses, { ...payment, ...patch }] });
  assert.doesNotThrow(() => check({}));
  assert.throws(() => check({ categoryId: "category-0" }), /spending history/);
  assert.throws(() => check({ status: "committed", history: ["committed"] }), /spending history/);
  assert.throws(() => check({ isSurprise: true }), /spending history/);
  assert.throws(() => check({ toAccountId: "bank" }), /credit card/);
  assert.throws(() => check({ fromAccountId: "missing" }), /no longer exists/);
  assert.throws(() => check({ entryKind: "income" }), /spending history/);
});

test("spends still need a category and allow optional accounts, surprise flag and foreign fields", () => {
  const base = withAccounts();
  const spend = { id: "s1", entryKind: "spend", categoryId: "category-1", description: "Lunch", amount: 27.3, status: "paid", history: ["paid"], date: "2026-11-06", isSurprise: true, isNew: true, fromAccountId: "card" };
  const foreign = { originalAmount: 25, originalCurrency: "EUR", chargedAmount: 27.3, roughRate: 1.092, roughRateSource: "typed" };
  assert.doesNotThrow(() => validateBudget({ ...base, expenses: [...base.expenses, spend, { ...spend, id: "s2", ...foreign }] }));
  assert.throws(() => validateBudget({ ...base, expenses: [...base.expenses, { ...spend, categoryId: undefined }] }), /spending history/);
  assert.throws(() => validateBudget({ ...base, expenses: [...base.expenses, { ...spend, originalCurrency: "USD", originalAmount: 1, chargedAmount: 1 }] }), /spending history/);
  assert.throws(() => validateBudget({ ...base, expenses: [...base.expenses, { ...spend, amount: 27.301 }] }), /spending history/);
  assert.throws(() => validateBudget({ ...base, expenses: [...base.expenses, { ...spend, isSurprise: "yes" }] }), /spending history/);
});

test("income needs a real to-account and stays out of spending totals", () => {
  const base = withAccounts();
  const income = { id: "i1", entryKind: "income", description: "Pay", amount: 1000, status: "expected", history: ["expected"], date: "2026-11-25", toAccountId: "bank" };
  const next = { ...base, incomeEntries: [income] };
  assert.doesNotThrow(() => validateBudget(next));
  assert.deepEqual(totals(next), totals(base));
  assert.throws(() => validateBudget({ ...next, incomeEntries: [{ ...income, toAccountId: "gone" }] }), /no longer exists/);
  assert.throws(() => validateBudget({ ...next, incomeEntries: [{ ...income, entryKind: "spend" }] }), /income history/);
  assert.throws(() => validateBudget({ ...next, incomeEntries: [{ ...income, status: "paid", history: ["paid"] }] }), /income history/);
});

test("isSurprise is decided once from the first stage, and edits keep it", () => {
  assert.equal(isSurpriseAtCreation("spend", ["planned"]), false);
  assert.equal(isSurpriseAtCreation("spend", ["paid"]), true);
  assert.equal(isSurpriseAtCreation(undefined, ["committed"]), true);
  assert.equal(isSurpriseAtCreation("transfer", ["paid"]), false);
  const base = withAccounts();
  const spend = { id: "s1", categoryId: "category-1", description: "Lunch", amount: 20, status: "paid", history: ["paid"], date: "2026-11-06", isSurprise: true };
  const edited = editExpense({ ...base, expenses: [spend] }, "s1", { amount: 25, categoryId: "category-2" });
  assert.equal(edited.expenses[0].isSurprise, true);
  assert.equal(edited.expenses[0].amount, 25);
});

// Contract §0.4: the Committed stage is shown as "Still to pay". No .tsx may contain the visible string
// `Committed`. These files still did when L1 landed. Their owners remove the word and then delete the
// file from this list. The list may only shrink: a new file with the word fails the test.
const COMMITTED_DEBT = new Set([
  "app/book/board-cards.tsx",
  "app/book/budget-app.tsx",
  "app/book/budget-start-review.tsx",
  "app/book/capture-sheet.tsx",
  "app/book/check-ins.tsx",
  "app/book/income-page.tsx",
  "app/book/pay-part-sheet.tsx",
  "app/book/project-garden.tsx",
  "app/book/signal-display.tsx",
  "app/book/spending-timeline.tsx",
  "app/book/statement-import.tsx",
  "app/book/tabcheck-today.tsx",
]);

function tsxFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", "dist"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsxFiles(full));
    else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

test("no .tsx shows the stage word Committed (Still to pay) beyond the listed debt", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const withWord = tsxFiles(path.join(root, "app")).concat(tsxFiles(path.join(root, "pages-preview")))
    .filter((file) => fs.readFileSync(file, "utf8").includes("Committed"))
    .map((file) => path.relative(root, file).split(path.sep).join("/"));
  const fresh = withWord.filter((file) => !COMMITTED_DEBT.has(file));
  assert.deepEqual(fresh, [], `These files show "Committed". Use STAGE_LABELS.committed: ${fresh.join(", ")}`);
  const fixed = [...COMMITTED_DEBT].filter((file) => !withWord.includes(file));
  assert.deepEqual(fixed, [], `These files are clean now. Remove them from COMMITTED_DEBT: ${fixed.join(", ")}`);
  assert.equal(STAGE_LABELS.committed, "Still to pay");
});
