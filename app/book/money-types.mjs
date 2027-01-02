// Build 3 money contract (docs/design/build3-contract.md §1.1).
// Closed enums, visible labels and pure guards. Types live in money-types.d.mts.
// Do not change or remove an export here without a `contract:` PR.

/** @typedef {"planned"|"committed"|"paid"} EntryStatus */
export const ENTRY_STATUSES = Object.freeze(["planned", "committed", "paid"]);
/** @typedef {"expected"|"received"} IncomeStatus */
export const INCOME_STATUSES = Object.freeze(["expected", "received"]);
/** @typedef {"draft"|"approved"} BudgetStatus */
export const BUDGET_STATUSES = Object.freeze(["draft", "approved"]);
/** @typedef {"spend"|"income"|"transfer"|"card_payment"} EntryKind */
export const ENTRY_KINDS = Object.freeze(["spend", "income", "transfer", "card_payment"]);
/** @typedef {"cash"|"bank"|"credit_card"|"ewallet"|"other"} AccountType */
export const ACCOUNT_TYPES = Object.freeze(["cash", "bank", "credit_card", "ewallet", "other"]);
export const BOOK_CURRENCIES = Object.freeze(["USD", "SGD", "EUR", "GBP", "JPY", "AUD", "CAD"]);
export const DEFAULT_BOOK_CURRENCY = "USD";
export const STAGE_LABELS = Object.freeze({
  planned: "Planned", committed: "Still to pay", paid: "Paid",
  expected: "Expected", received: "Received",
  draft: "Draft", approved: "Approved",
});
export const SCHEMA_VERSION = 3;

// Additions by L1 (not part of the verbatim §1.1 list).
export const isEntryStatus = (value) => ENTRY_STATUSES.includes(value);
export const isIncomeStatus = (value) => INCOME_STATUSES.includes(value);
export const isBudgetStatus = (value) => BUDGET_STATUSES.includes(value);
export const isEntryKind = (value) => ENTRY_KINDS.includes(value);
export const isAccountType = (value) => ACCOUNT_TYPES.includes(value);
export const isBookCurrency = (value) => BOOK_CURRENCIES.includes(value);
/** Rows saved before `entryKind` existed have no kind. They are spends. */
export const isSpendEntry = (entry) => Boolean(entry) && (entry.entryKind === undefined || entry.entryKind === "spend");
/** Exact text shown when a file has no `schemaVersion: 3`. Build 3 has no migrators (contract §0.1). */
export const EARLIER_BUILD_MESSAGE = "This book was made by an earlier TabCheck build and can't be opened in Build 3.";
/** How often an income entry repeats (contract §1.2 `IncomeEntry.repeat`). */
export const INCOME_REPEATS = Object.freeze(["none", "weekly", "fortnightly", "monthly", "quarterly", "yearly"]);
