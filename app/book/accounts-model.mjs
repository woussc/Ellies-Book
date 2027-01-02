// Pure account helpers (docs/design/build3-contract.md §1.2 and §1.3). No DOM, no storage.
//
// Balance rules, all amounts in the book currency:
//   - cash, bank, ewallet, other: balance is money held. A debit lowers it, a credit raises it.
//   - credit_card: balance is the amount owed (>= 0). A debit (spending) raises it, a credit (paying) lowers it.
// Only money that has moved changes a balance: a paid spend, a received income, a transfer
// or a card payment. Planned and still-to-pay spends and expected income change nothing.
import { ACCOUNT_TYPES, DEFAULT_BOOK_CURRENCY, isAccountType } from "./money-types.mjs";
import { roundMoney, validCurrencyCode, isWholeMinorUnits } from "./currency-model.mjs";

const MAX_BALANCE = 1e9;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim().length > 0;

export const NO_ACCOUNT_LABEL = "No account";

export function validOwner(owner) {
  if (!isObject(owner)) return false;
  if (owner.kind === "member") return isText(owner.memberId);
  if (owner.kind === "name") return isText(owner.name) && owner.name.length <= 100;
  return false;
}

export function validAccount(account) {
  if (!isObject(account) || !isText(account.id) || !isText(account.name) || account.name.length > 100) return false;
  if (!isAccountType(account.type) || !validCurrencyCode(account.currency) || !validOwner(account.owner)) return false;
  const balance = account.balance;
  if (typeof balance !== "number" || !Number.isFinite(balance) || Math.abs(balance) > MAX_BALANCE) return false;
  if (!isWholeMinorUnits(balance, account.currency)) return false;
  if (account.type === "credit_card" && balance < 0) return false;
  return true;
}

export function validateAccounts(accounts) {
  if (!Array.isArray(accounts) || accounts.length > 200 || !accounts.every(validAccount) ||
      new Set(accounts.map((a) => a.id)).size !== accounts.length)
    throw new Error("Could not read the accounts in this backup.");
  return accounts;
}

/**
 * Build a valid account. `id` defaults to a fresh UUID. `currency` defaults to the book currency.
 * Throws a plain-language error for input a person could fix.
 */
export function createAccount(input, { bookCurrency = DEFAULT_BOOK_CURRENCY } = {}) {
  const currency = input.currency ?? bookCurrency;
  const account = {
    id: input.id ?? crypto.randomUUID(),
    name: typeof input.name === "string" ? input.name.trim() : input.name,
    type: input.type,
    balance: roundMoney(input.balance ?? 0, currency),
    currency,
    owner: input.owner,
  };
  if (!isText(account.name) || account.name.length > 100) throw new Error("Give this account a name of up to 100 characters.");
  if (!isAccountType(account.type)) throw new Error(`Choose an account type: ${ACCOUNT_TYPES.join(", ")}.`);
  if (account.type === "credit_card" && account.balance < 0) throw new Error("A credit card balance is what you owe, so it can't be negative.");
  if (!validAccount(account)) throw new Error("Could not use these account details.");
  return account;
}

/** Onboarding skip: one default cash account so every book has somewhere to spend from. */
export function defaultCashAccount(owner, { bookCurrency = DEFAULT_BOOK_CURRENCY, id } = {}) {
  return createAccount({ id, name: "Cash", type: "cash", balance: 0, owner }, { bookCurrency });
}

export function findAccount(accounts, id) {
  return (accounts ?? []).find((a) => a.id === id);
}

/** Display name for an account id. Entries with no account show "No account". */
export function accountName(accounts, id) {
  return findAccount(accounts, id)?.name ?? NO_ACCOUNT_LABEL;
}

/** The account a new entry should default to: the `fromAccountId` of the newest entry that still exists. */
export function lastUsedAccountId(entries, accounts) {
  let best;
  for (const entry of entries ?? []) {
    if (!entry?.fromAccountId || !findAccount(accounts, entry.fromAccountId)) continue;
    const stamp = String(entry.createdAt ?? entry.date ?? "");
    if (!best || stamp >= best.stamp) best = { stamp, id: entry.fromAccountId };
  }
  return best?.id;
}

/**
 * Check the account fields on an entry against the book's accounts.
 * transfer: from and to exist and differ. card_payment: from is not a credit card, to is.
 * Any other kind: a referenced account must exist. Throws when the entry breaks a rule.
 */
export function validateEntryAccounts(entry, accounts) {
  const from = entry.fromAccountId === undefined ? undefined : findAccount(accounts, entry.fromAccountId);
  const to = entry.toAccountId === undefined ? undefined : findAccount(accounts, entry.toAccountId);
  if (entry.fromAccountId !== undefined && !from) throw new Error("The account this entry comes from no longer exists.");
  if (entry.toAccountId !== undefined && !to) throw new Error("The account this entry goes to no longer exists.");
  if (entry.entryKind === "transfer") {
    if (!from || !to) throw new Error("A transfer needs a from account and a to account.");
    if (from.id === to.id) throw new Error("Choose two different accounts for a transfer.");
  } else if (entry.entryKind === "card_payment") {
    if (!from || !to) throw new Error("A card payment needs an account to pay from and a credit card to pay.");
    if (from.type === "credit_card") throw new Error("Pay a card bill from a cash, bank or e-wallet account, not from a card.");
    if (to.type !== "credit_card") throw new Error("A card payment must go to a credit card account.");
  }
  return entry;
}

function moveAccount(accounts, id, delta, reversing = false) {
  const account = findAccount(accounts, id);
  if (!account) return accounts;
  // delta > 0 means money arrives in the account. A card owes less when money arrives.
  const signed = account.type === "credit_card" ? -delta : delta;
  const balance = roundMoney(account.balance + signed, account.currency);
  // A card can't owe less than nothing. Paying too much is refused. Undoing an older spend after the
  // card was paid off stops at 0 instead of blocking the undo.
  if (account.type === "credit_card" && balance < 0 && !reversing) throw new Error(`That is more than ${account.name} owes.`);
  const kept = account.type === "credit_card" ? Math.max(0, balance) : balance;
  return accounts.map((a) => (a.id === id ? { ...a, balance: kept } : a));
}

/** Which accounts gain (`credit`) or lose (`debit`) money when this entry is settled. */
function movement(entry) {
  const kind = entry.entryKind ?? "spend";
  if (kind === "income") return entry.status === "received" ? { credit: entry.toAccountId } : {};
  if (entry.status !== "paid") return {};
  if (kind === "spend") return { debit: entry.fromAccountId };
  return { debit: entry.fromAccountId, credit: entry.toAccountId };
}

/**
 * Apply a settled entry to the accounts and return the new array. `direction` -1 reverses it
 * (for undo or delete). Returns the same array when the entry moves no money.
 * Entry amounts are in the book currency, so an account in another currency is refused.
 */
export function applyEntryToAccounts(accounts, entry, direction = 1, { bookCurrency = DEFAULT_BOOK_CURRENCY } = {}) {
  const { debit, credit } = movement(entry);
  if (!debit && !credit) return accounts;
  for (const id of [debit, credit]) {
    const account = id ? findAccount(accounts, id) : undefined;
    if (account && account.currency !== bookCurrency)
      throw new Error(`${account.name} is in ${account.currency}, so it can't take this entry.`);
  }
  const amount = roundMoney(entry.amount, bookCurrency) * (direction < 0 ? -1 : 1);
  let next = accounts;
  if (debit) next = moveAccount(next, debit, -amount, direction < 0);
  if (credit) next = moveAccount(next, credit, amount, direction < 0);
  return next;
}
