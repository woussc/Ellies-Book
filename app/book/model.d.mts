import type {
  Account, Actor, BookCurrency, BudgetPlan, CurrencyCode, EntryKind, EntryStatus, IncomeRepeat, IncomeStatus,
} from "./money-types.mjs";
export {
  ACCOUNT_TYPES, BOOK_CURRENCIES, BUDGET_STATUSES, DEFAULT_BOOK_CURRENCY, ENTRY_KINDS, ENTRY_STATUSES,
  INCOME_STATUSES, SCHEMA_VERSION, STAGE_LABELS, isSpendEntry,
} from "./money-types.mjs";

export type ForeignAmountFields = {
  originalAmount?: number;
  originalCurrency?: CurrencyCode;
  chargedAmount?: number;
  roughRate?: number;
  roughRateSource?: "last_charge" | "typed";
};
export type Profile = "Household" | "Just me" | "Team";
export type Category = {
  id: string;
  name: string;
  amount: number;
  owner: string;
  glCode: string;
};
export type Expense = ForeignAmountFields & {
  /** Absent on rows saved before Build 3. Those rows are spends. */
  entryKind?: Exclude<EntryKind, "income">;
  isSurprise?: boolean;
  /** Closed flag. True only for a spend created straight at Paid. Absent on rows saved before it existed. */
  surprise?: boolean;
  isNew?: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: Actor;
  fromAccountId?: string;
  toAccountId?: string;
  receiptIds?: string[];
  payee?: string;
  repeatId?: string;
  occurrenceDate?: string;
  id: string;
  /** Required for spends. Absent for transfers and card payments. */
  categoryId: string;
  description: string;
  amount: number;
  status: EntryStatus;
  date: string;
  history: string[];
  notes?: string;
};
export type IncomeEntry = ForeignAmountFields & {
  entryKind?: "income";
  isNew?: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: Actor;
  /** Repeats. Every occurrence of a repeating income carries the same `seriesId`. */
  repeat?: IncomeRepeat;
  seriesId?: string;
  occurrenceDate?: string;
  toAccountId?: string;
  id: string;
  source?: string;
  stream?: string;
  description: string;
  amount: number;
  status: IncomeStatus;
  date: string;
  history: string[];
  notes?: string;
  repeatId?: string;
};
export type Budget = {
  schemaVersion: 3;
  /** Fixed when the book is created. USD when nothing was chosen. */
  bookCurrency?: BookCurrency;
  accounts?: Account[];
  /** At most one. Changes nothing until approved. */
  budgetDraft?: BudgetPlan;
  /** Removed occurrences of repeating income, as `${seriesId}:${date}`. They are not made again. */
  incomeSkipped?: string[];
  activity?: import('./activity-model.mjs').ProjectActivity;
  customization?: Record<string, import('./customization-model.mjs').NodeCustomization>;
  receiptData?: import('./receipt-model.mjs').ReceiptData;
  autoSortRules?:import('./auto-sort-model.mjs').PayeeRule[];
  statementImports?:import('./statement-model.mjs').StatementData;
  budgetOrigins?: import('./carryover-model.mjs').BudgetOrigin[];
  periodId?: string;
  periodConfirmed?: boolean;
  budgetSet?: boolean;
  periods?: import('./repeat-model.mjs').BudgetPeriod[];
  repeatRules?: import('./repeat-model.mjs').RepeatRule[];
  idAlignment?: import('./finance-id-model.mjs').IdAlignment;
  board?: BoardLayout;
  id: string;
  name: string;
  profile: Profile;
  total: number;
  period: string;
  startDate?: string;
  endDate?: string;
  created: boolean;
  sample: boolean;
  categories: Category[];
  expenses: Expense[];
  incomeEntries?: IncomeEntry[];
  notes: string;
  events: { text: string; at: string; before?: unknown; after?: unknown }[];
};
export type BoardModule = "budget" | "committed" | "paid" | "notes";
export type BoardSize = "compact" | "regular" | "wide";
export type NodeSize = "small" | "medium" | "large";
export type CanvasLayout = {
  positions: Record<string, { x: number; y: number }>;
  sizes: Record<string, NodeSize>;
  viewport: { x: number; y: number; zoom: number };
  dimensions?: Record<string, { width: number; height: number }>;
  scenes?: Partial<Record<"overview" | "budget" | "committed" | "paid" | "notes", {
    positions: Record<string, { x: number; y: number }>;
    viewport: { x: number; y: number; zoom: number };
  }>>;
};
export type BoardLayout = {
  folio?: import('./folio-model.mjs').FolioView;
  canvas?: CanvasLayout;
  order: BoardModule[];
  sizes: Partial<Record<BoardModule, BoardSize>>;
  expanded: string[];
  nodeOrder: string[];
};
export const STORAGE_KEY: string;
export const SAMPLE_STORAGE_KEY: string;
export function serializeBook(budget: Budget): string;
export function parseBook(markdown: string): Budget;
export function validateBudget(budget: unknown): Budget;
export function legacyBackup(storage: Storage): string;
export function localDate(date?: Date): string;
export function displayDate(date: string): string;
export function readStoredBudget(storage: Storage, example?: boolean): Budget;
export function persistBudget(storage: Storage, budget: Budget): void;
export const profiles: Record<Profile, string[]>;
export function round(value: string | number): number;
export function money(value: number, currency?: string): string;
export function isSurpriseAtCreation(entryKind: EntryKind | undefined, history: readonly string[]): boolean;
/** True for a spend whose first stage is Paid. Decides `surprise` at creation. */
export function isDirectToPaid(entryKind: EntryKind | undefined, history: readonly string[]): boolean;
export function overBudgetDisplay(approved: number | null, left: number | null): { label: string; amount: string } | null;
export function blankBudget(profile?: Profile, initial?: {id?: string; period?: string; bookCurrency?: BookCurrency}): Budget;
export function exampleBudget(): Budget;
export type NewEntryInput = ForeignAmountFields & {
  id?: string;
  entryKind?: Exclude<EntryKind, "income">;
  description: string;
  /** Book currency. Leave out for a foreign entry: it comes from `chargedAmount` or the rough rate. */
  amount?: number;
  date: string;
  categoryId?: string;
  status?: EntryStatus;
  payee?: string;
  notes?: string;
  fromAccountId?: string;
  toAccountId?: string;
};
/** Create a spend, transfer or card payment. Sets `isSurprise` once and moves paid money between accounts. */
export function addEntry(budget: Budget, input: NewEntryInput, options?: { actor?: Actor; now?: string }): Budget;
/** Approved budget - paid - still to pay over spends in the period. `null` when no budget is approved. May be negative. */
export function leftToSpend(budget: Budget): number | null;
/** Account balances after an entry changes from `before` to `after` (either may be null). */
export function settleAccounts(budget: Budget, before: Expense | IncomeEntry | null, after: Expense | IncomeEntry | null): { accounts?: Account[] };
export function advanceExpense(budget: Budget, id: string): Budget;
export function editExpense(
  budget: Budget,
  id: string,
  patch: Partial<Pick<Expense, "description" | "payee" | "amount" | "categoryId" | "status" | "date" | "notes">>,
): Budget;
export function removeExpense(budget: Budget, id: string): Budget;
export function removalUndoText(expense: Pick<Expense, "description" | "amount">): string;
export function tickRemovalUndo<T extends { remaining: number }>(undo: T | null, elapsed: number): T | null;
export function restoreRemovedExpense(budget: Budget, expense: Expense, index?: number): Budget;
export function editBudgetDetails(
  budget: Budget,
  details: Pick<Budget, "name" | "total" | "profile" | "period" | "startDate" | "endDate">,
): Budget;
export function editIdAlignment(budget: Budget, idAlignment: import('./finance-id-model.mjs').IdAlignment): Budget;
export function editCategory(
  budget: Budget,
  id: string,
  patch: Partial<Category>,
): Budget;
export function totals(
  budget: Budget,
  categoryId?: string,
): {
  plan: number;
  spent: number;
  committed: number;
  left: number;
  forecast: number;
};
export function incomeTotals(
  budget: Budget,
): {
  expected: number;
  received: number;
  count: number;
};
export function balanceProfile(
  budget: Budget,
): {
  expectedIncome: number;
  receivedIncome: number;
  approvedBudget: number | null;
  allocatedBudget: number;
  plannedSpend: number;
  committedSpend: number;
  paidSpend: number;
  budgetRoom: number | null;
  cashPosition: number;
  projectedPosition: number;
};
export function reportText(budget: Budget, plan?: "Free" | "Pro"): string;
export function csvText(budget: Budget, plan?: "Free" | "Pro"): string;
export function lifecycle(expenses: Expense[]): {
  lifecycleLines: { id: string; amount: number; stage: string }[];
  transitions: {
    fromLineId: string;
    toLineId: string;
    convertedAmount: number;
  }[];
};
