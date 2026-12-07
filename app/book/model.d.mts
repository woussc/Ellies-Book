export type Profile = "Household" | "Just me" | "Team";
export type Category = {
  id: string;
  name: string;
  amount: number;
  owner: string;
  glCode: string;
};
export type Expense = {
  receiptIds?: string[];
  payee?: string;
  repeatId?: string;
  occurrenceDate?: string;
  id: string;
  categoryId: string;
  description: string;
  amount: number;
  status: "planned" | "committed" | "paid";
  date: string;
  history: string[];
  notes?: string;
};
export type Budget = {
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
  board?: BoardLayout;
  id: string;
  name: string;
  profile: Profile;
  total: number;
  period: string;
  currency?: string;
  startDate?: string;
  endDate?: string;
  created: boolean;
  sample: boolean;
  categories: Category[];
  expenses: Expense[];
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
export const CURRENCIES: readonly string[];
export function currencyLabel(code: string): string;
export function budgetCurrency(budget: { currency?: string } | null | undefined): string;
export function localeCurrency(language?: string): string;
export function currencyMark(code?: string): string;
export function monthAmount(value: string | number): number | null;
export function moneyDigits(amount: number): number;
export function uniqueName(base: string, taken?: string[]): string;
export function monthPeriod(date?: Date): { period: string; startDate: string; endDate: string };
export function compactPeriodLabel(budget: { startDate?: string; endDate?: string; period?: string }, today?: Date): string;
export function daysRemaining(endDate?: string, today?: string): number | null;
export function insidePeriod(budget: { startDate?: string; endDate?: string } | null | undefined, today?: string): boolean;
export function migrateBudgetDates<T>(budget: T): T;
export function starterAllocations(total: number, profile?: Profile): { name: string; amount: number }[];
export function firstRunProject(input?: {
  total?: number;
  currency?: string;
  profile?: Profile;
  name?: string;
  date?: Date;
}): { bookName: string; project: Budget };
export function readStoredBudget(storage: Storage, example?: boolean): Budget;
export function persistBudget(storage: Storage, budget: Budget): void;
export const profiles: Record<Profile, string[]>;
export function round(value: string | number): number;
export function money(value: number, currency?: string): string;
export function blankBudget(profile?: Profile, initial?: {id?: string; period?: string}): Budget;
export function exampleBudget(): Budget;
export function advanceExpense(budget: Budget, id: string): Budget;
export function editExpense(
  budget: Budget,
  id: string,
  patch: Partial<Pick<Expense, "description" | "payee" | "amount" | "categoryId" | "status" | "date" | "notes">>,
): Budget;
export function removeExpense(budget: Budget, id: string): Budget;
export function editBudgetDetails(
  budget: Budget,
  details: Pick<Budget, "name" | "total" | "profile" | "period" | "startDate" | "endDate">,
): Budget;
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
