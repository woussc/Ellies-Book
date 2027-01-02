import test from "node:test";
import assert from "node:assert/strict";
import {
  accountName, applyEntryToAccounts, createAccount, defaultCashAccount, lastUsedAccountId,
  validAccount, validateAccounts, validateEntryAccounts,
} from "../app/book/accounts-model.mjs";

const owner = { kind: "name", name: "Ellie" };
const cash = createAccount({ id: "cash", name: "Cash", type: "cash", balance: 100, owner });
const bank = createAccount({ id: "bank", name: "Bank", type: "bank", balance: 500, owner });
const card = createAccount({ id: "card", name: "Visa", type: "credit_card", balance: 80, owner });
const accounts = [cash, bank, card];

test("accounts use the closed type list and default to the book currency", () => {
  assert.equal(createAccount({ name: " Wallet ", type: "ewallet", owner }, { bookCurrency: "SGD" }).currency, "SGD");
  assert.equal(createAccount({ name: "Wallet", type: "ewallet", owner }).name, "Wallet");
  assert.throws(() => createAccount({ name: "X", type: "crypto", owner }), /Choose an account type/);
  assert.throws(() => createAccount({ name: "", type: "cash", owner }), /name/);
  assert.throws(() => createAccount({ name: "Visa", type: "credit_card", balance: -1, owner }), /owe/);
  assert.equal(validAccount({ ...cash, owner: { kind: "member", memberId: "m1" } }), true);
  assert.equal(validAccount({ ...cash, owner: { kind: "other" } }), false);
  assert.equal(defaultCashAccount(owner, { id: "d" }).type, "cash");
  assert.throws(() => validateAccounts([cash, { ...bank, id: "cash" }]), /accounts/);
});

test("entries without an account read No account", () => {
  assert.equal(accountName(accounts, undefined), "No account");
  assert.equal(accountName(accounts, "gone"), "No account");
  assert.equal(accountName(accounts, "bank"), "Bank");
});

test("the last used account is the newest from-account that still exists", () => {
  const entries = [
    { fromAccountId: "cash", createdAt: "2026-11-01T10:00:00Z" },
    { fromAccountId: "gone", createdAt: "2026-11-03T10:00:00Z" },
    { fromAccountId: "bank", createdAt: "2026-11-02T10:00:00Z" },
  ];
  assert.equal(lastUsedAccountId(entries, accounts), "bank");
  assert.equal(lastUsedAccountId([], accounts), undefined);
});

test("transfer and card payment account rules", () => {
  const transfer = { entryKind: "transfer", fromAccountId: "bank", toAccountId: "cash" };
  assert.equal(validateEntryAccounts(transfer, accounts), transfer);
  assert.throws(() => validateEntryAccounts({ ...transfer, toAccountId: "bank" }, accounts), /two different/);
  assert.throws(() => validateEntryAccounts({ ...transfer, toAccountId: undefined }, accounts), /needs a from/);
  assert.throws(() => validateEntryAccounts({ ...transfer, toAccountId: "nope" }, accounts), /no longer exists/);
  const payment = { entryKind: "card_payment", fromAccountId: "bank", toAccountId: "card" };
  assert.equal(validateEntryAccounts(payment, accounts), payment);
  assert.throws(() => validateEntryAccounts({ ...payment, fromAccountId: "card" }, accounts), /not from a card/);
  assert.throws(() => validateEntryAccounts({ ...payment, toAccountId: "cash" }, accounts), /credit card/);
  assert.doesNotThrow(() => validateEntryAccounts({ entryKind: "spend", fromAccountId: "cash" }, accounts));
  assert.doesNotThrow(() => validateEntryAccounts({ entryKind: "spend" }, accounts));
});

test("only settled entries move balances, and a card balance is what is owed", () => {
  const spend = { entryKind: "spend", amount: 20.5, status: "paid", fromAccountId: "cash" };
  assert.equal(applyEntryToAccounts(accounts, { ...spend, status: "committed" }), accounts);
  assert.equal(applyEntryToAccounts(accounts, { ...spend, status: "planned" }), accounts);
  assert.equal(applyEntryToAccounts(accounts, spend).find((a) => a.id === "cash").balance, 79.5);
  assert.equal(applyEntryToAccounts(accounts, { ...spend, fromAccountId: "card" }).find((a) => a.id === "card").balance, 100.5);
  assert.deepEqual(applyEntryToAccounts(applyEntryToAccounts(accounts, spend), spend, -1), accounts);

  const transfer = applyEntryToAccounts(accounts, { entryKind: "transfer", amount: 50, status: "paid", fromAccountId: "bank", toAccountId: "cash" });
  assert.deepEqual(transfer.map((a) => a.balance), [150, 450, 80]);
  const payment = applyEntryToAccounts(accounts, { entryKind: "card_payment", amount: 30, status: "paid", fromAccountId: "bank", toAccountId: "card" });
  assert.deepEqual(payment.map((a) => a.balance), [100, 470, 50]);
  assert.throws(() => applyEntryToAccounts(accounts, { entryKind: "card_payment", amount: 81, status: "paid", fromAccountId: "bank", toAccountId: "card" }), /more than Visa owes/);

  assert.equal(applyEntryToAccounts(accounts, { entryKind: "income", amount: 10, status: "expected", toAccountId: "bank" }), accounts);
  assert.equal(applyEntryToAccounts(accounts, { entryKind: "income", amount: 10, status: "received", toAccountId: "bank" }).find((a) => a.id === "bank").balance, 510);
  assert.throws(() => applyEntryToAccounts(accounts, spend, 1, { bookCurrency: "SGD" }), /is in USD/);
});
