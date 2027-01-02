// Build 3 money contract (docs/design/build3-contract.md §1.2).
export declare const ENTRY_STATUSES: readonly ["planned", "committed", "paid"];
export declare const INCOME_STATUSES: readonly ["expected", "received"];
export declare const BUDGET_STATUSES: readonly ["draft", "approved"];
export declare const ENTRY_KINDS: readonly ["spend", "income", "transfer", "card_payment"];
export declare const ACCOUNT_TYPES: readonly ["cash", "bank", "credit_card", "ewallet", "other"];
export declare const BOOK_CURRENCIES: readonly ["USD", "SGD", "EUR", "GBP", "JPY", "AUD", "CAD"];
export declare const DEFAULT_BOOK_CURRENCY: "USD";
export declare const STAGE_LABELS: Readonly<{
  planned: "Planned"; committed: "Still to pay"; paid: "Paid";
  expected: "Expected"; received: "Received";
  draft: "Draft"; approved: "Approved";
}>;
export declare const SCHEMA_VERSION: 3;

export type EntryStatus = "planned" | "committed" | "paid";          // spends only. No "expected".
export type IncomeStatus = "expected" | "received";
export type BudgetStatus = "draft" | "approved";
export type EntryKind = "spend" | "income" | "transfer" | "card_payment";
export type AccountType = "cash" | "bank" | "credit_card" | "ewallet" | "other";
export type BookCurrency = "USD" | "SGD" | "EUR" | "GBP" | "JPY" | "AUD" | "CAD";
export type CurrencyCode = string;          // ISO 4217, /^[A-Z]{3}$/. Foreign entries may use any valid code.
export type IsoDate = string;               // "YYYY-MM-DD", validated as in model.mjs validateBudget
export type IsoDateTime = string;           // full ISO 8601 with offset

export type Actor =
  | { kind: "human"; memberId: string }
  | { kind: "ai"; providerId: string; model?: string };

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;                          // credit_card: amount owed (>= 0).
  currency: string;                         // defaults to bookCurrency
  owner: { kind: "member"; memberId: string } | { kind: "name"; name: string };
}

/** Spend, transfer and card_payment rows. Stored in Book.expenses (the array name is kept on purpose). */
export interface Entry {
  id: string;
  entryKind: "spend" | "transfer" | "card_payment";
  description: string;
  amount: number;                           // ALWAYS in bookCurrency, > 0, <= 1e9, whole cents (0 decimals for JPY)
  date: IsoDate;
  categoryId?: string;                      // REQUIRED when entryKind === "spend"; MUST be absent otherwise
  status: EntryStatus;                      // transfer and card_payment are always "paid"
  history: EntryStatus[];                   // non-empty, strictly forward, last === status. Correction may step back.
  isSurprise: boolean;                      // Always false for transfer and card_payment.
  surprise: boolean;                        // true only when created straight at "paid". Set once. Always false for transfer and card_payment.
  isNew: boolean;                           // true at creation
  fromAccountId?: string;
  toAccountId?: string;
  originalAmount?: number;
  originalCurrency?: CurrencyCode;          // must differ from bookCurrency when present
  chargedAmount?: number;                   // actual card charge, in bookCurrency
  roughRate?: number;                       // bookCurrency per 1 unit of originalCurrency
  roughRateSource?: "last_charge" | "typed";
  note?: string;
  seriesId?: string;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  createdBy: Actor;
}

export interface IncomeEntry {
  id: string;
  entryKind: "income";
  description: string;
  amount: number;                           // bookCurrency, > 0
  date: IsoDate;
  status: IncomeStatus;
  history: IncomeStatus[];
  repeat: "none" | "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";
  seriesId?: string;
  toAccountId?: string;
  originalAmount?: number; originalCurrency?: CurrencyCode;
  chargedAmount?: number; roughRate?: number; roughRateSource?: "last_charge" | "typed";
  note?: string;
  isNew: boolean;
  createdAt: IsoDateTime; updatedAt: IsoDateTime; createdBy: Actor;
}

export type AnyEntry = Entry | IncomeEntry;

export interface BudgetAllocation { categoryId: string; amount: number }
export interface BudgetPlan {
  status: BudgetStatus;
  total: number;
  allocations: BudgetAllocation[];
  createdAt: IsoDateTime;
  createdBy: Actor;
  approvedAt?: IsoDateTime;                 // present iff status === "approved"
}

export interface Member { id: string; name: string }

// Copied from contract §3.3 (owner: L2) so `Book` compiles.
export interface UndoPayload {
  op: "remove_entry" | "restore_entry" | "restore_budget" | "restore_category" | "restore_income";
  targetId: string;
  snapshot: unknown;
}
export interface ActivityEntry {
  id: string;
  at: string;
  actor: { type: "human" | "ai"; label: string };
  tier: "autonomous" | "approved" | "human";
  action: string;
  target: { kind: "entry" | "budget" | "category" | "income" | "node"; id: string };
  before: unknown | null;
  after: unknown | null;
  amountChanged: boolean;
  budgetChanged: boolean;
  proposalId?: string;
  undoPayload: UndoPayload | null;
  undoneAt: string | null;
}

export interface Book {
  schemaVersion: 3;
  bookCurrency: BookCurrency;
  members: Member[];
  accounts: Account[];
  expenses: Entry[];
  incomeEntries: IncomeEntry[];
  total: number;
  categories: { id: string; name: string; amount: number }[];
  budgetDraft?: BudgetPlan;
  periods?: Book[];
  activityLog: ActivityEntry[];
  board?: unknown;
}

// Additions by L1: guards.
export function isEntryStatus(value: unknown): value is EntryStatus;
export function isIncomeStatus(value: unknown): value is IncomeStatus;
export function isBudgetStatus(value: unknown): value is BudgetStatus;
export function isEntryKind(value: unknown): value is EntryKind;
export function isAccountType(value: unknown): value is AccountType;
export function isBookCurrency(value: unknown): value is BookCurrency;
/** True for `entryKind: "spend"` and for older rows with no `entryKind`. */
export function isSpendEntry(entry: { entryKind?: string } | null | undefined): boolean;
export declare const EARLIER_BUILD_MESSAGE: "This book was made by an earlier TabCheck build and can't be opened in Build 3.";
export declare const INCOME_REPEATS: readonly ["none", "weekly", "fortnightly", "monthly", "quarterly", "yearly"];
export type IncomeRepeat = "none" | "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";
