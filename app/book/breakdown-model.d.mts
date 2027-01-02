import type {
  ActivityEntry, AnyEntry, Book, Entry, EntryStatus, IncomeEntry, IncomeStatus, UndoPayload,
} from "./money-types.mjs";

export const CAPSULE_WIDTH: 56;
export const CAPSULE_MIN_HEIGHT: 56;
export const CAPSULE_MAX_HEIGHT: 168;
export const CONNECTOR_PT: 1.25;
export const UNDO_MS: 5000;
export const TRANSFERS_CHIP_ID: "__transfers";

/**
 * What the stream needs from a book: a structural subset of L1's `Book`, so the screen accepts both
 * a full Build 3 `Book` and the `Budget` object the shell holds today. Nothing here redefines a money type.
 */
export type StreamBook = {
  expenses: readonly StreamEntry[];
  incomeEntries?: readonly StreamIncome[];
  categories: readonly { id: string; name: string; amount: number }[];
  accounts?: Book["accounts"];
  bookCurrency?: Book["bookCurrency"];
  activityLog?: Book["activityLog"];
};
type Loose<T extends { id: string }, K extends keyof T> = Pick<T, "id" | "description" | "amount" | "date"> & Partial<Pick<T, K>>;
export type StreamEntry = Loose<Entry, "entryKind" | "categoryId" | "fromAccountId" | "toAccountId" | "createdAt" | "note" | "surprise"> & { status: EntryStatus };
export type StreamIncome = Loose<IncomeEntry, "entryKind" | "toAccountId" | "createdAt" | "note"> & { status: IncomeStatus; source?: string };

export interface BreakdownFilter { categoryIds: string[] }
export interface BreakdownItem {
  id: string;
  entry: StreamEntry;
  stage: EntryStatus;
  /** From STAGE_LABELS. `committed` reads "Still to pay". */
  stageLabel: string;
  categoryName: string;
  /** Capsule height in px, linear in amount and clamped to [CAPSULE_MIN_HEIGHT, CAPSULE_MAX_HEIGHT]. */
  height: number;
  /** How far the entry's category is past its allocation once this entry counts. 0 when it is not over. */
  overBy: number;
}
export interface BreakdownGroup { date: string; items: BreakdownItem[]; spent: number }
export interface BreakdownChip { id: string; label: string; count: number }

export function capsuleHeight(amount: number, maxAmount: number): number;
export function emptyFilter(): BreakdownFilter;
export function isAllFilter(filter: BreakdownFilter | null | undefined): boolean;
export function toggleCategory(filter: BreakdownFilter, id: string): BreakdownFilter;
export function buildStream(book: StreamBook, filter: BreakdownFilter): BreakdownGroup[];
export function streamChips(book: StreamBook, filter: BreakdownFilter): BreakdownChip[];

export interface ProgressStep { stage: EntryStatus | IncomeStatus; label: string; state: "done" | "current" | "todo" }
export interface FocusTile { key: "amount" | "date" | "category" | "account"; label: string; value: string }
export interface FocusModel {
  id: string;
  entry: StreamEntry | StreamIncome;
  kind: "spend" | "income" | "transfer" | "card_payment";
  list: "expenses" | "incomeEntries";
  title: string;
  stage: EntryStatus | IncomeStatus;
  stageLabel: string;
  tiles: [FocusTile, FocusTile, FocusTile, FocusTile];
  steps: ProgressStep[];
  overBy: number;
  overText: string;
  canEdit: boolean;
  canMove: boolean;
  categoryId?: string;
}
export function findEntry(book: StreamBook, entryId: string): { entry: StreamEntry | StreamIncome; list: "expenses" | "incomeEntries"; index: number } | null;
export function progressSteps(entry: { entryKind?: string; status: EntryStatus | IncomeStatus }): ProgressStep[];
export function focusModel(book: StreamBook, entryId: string): FocusModel | null;

export interface LogOptions { now?: Date; actorLabel?: string; id?: string }
export interface EntryChange<B extends StreamBook = StreamBook> { book: B; activity: ActivityEntry }
export type EditPatch = Partial<Pick<Entry, "description" | "amount" | "date" | "status" | "categoryId">> & { note?: string; notes?: string };
export function deleteEntry<B extends StreamBook>(book: B, entryId: string, options?: LogOptions): EntryChange<B> | null;
export function editEntry<B extends StreamBook>(book: B, entryId: string, patch: EditPatch, options?: LogOptions & { action?: string }): EntryChange<B> | null;
export function moveEntry<B extends StreamBook>(book: B, entryId: string, categoryId: string, options?: LogOptions): EntryChange<B> | null;
export type UndoStatus = "undone" | "already" | "unavailable" | "changed";
export function undoActivity<B extends StreamBook>(book: B, activity: ActivityEntry, options?: { now?: Date }): { status: UndoStatus; book: B; activity: ActivityEntry };
export type { ActivityEntry, AnyEntry, UndoPayload };
