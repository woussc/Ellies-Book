import type { Budget } from "./model.mjs";
export interface NativeWidgetEntry {
  description: string;
  amount: number;
  status: string;
  date: string;
  category: string;
  note: boolean;
}
export interface NativeWidgetFigures {
  approved: number | null;
  planned: number;
  paid: number;
  committed: number;
  exposure: number;
  left: number | null;
  count: number;
}
export interface NativeWidgetBlock {
  id: string;
  owner: string;
  ownerName: string;
  section: string;
  title: string;
  label: string;
  amount: number;
  amountLabel: string | null;
  count: number;
  display: string;
  kind: string;
  color: string;
  pulled: boolean;
  overBudget: boolean;
  overAmount: number;
  figures: NativeWidgetFigures;
  entries: NativeWidgetEntry[];
  comparison: { label: string; amount: number; stage: string }[];
  history: { start: string; end: string; amount: number; points: { date: string; amount: number }[] } | null;
  ring: { amount: number; basis: number } | null;
  webSpan: number;
}
export interface NativeBudgetSnapshot {
  bookId: string;
  bookName: string;
  widgetBookName?: string;
  period: string;
  periodId: string;
  periodDates?: { startDate?: string; endDate?: string };
  toCheckCount: number | null;
  categories: { id: string; name: string; left: number | null }[];
  openBills: { id: string; description: string; openCents: number }[];
  currency: string;
  budgetSet: boolean;
  remaining: number;
  paid: number;
  committed: number;
  planned: number;
  committedCount: number;
  expectedIncome: number;
  receivedIncome: number;
  cashPosition: number;
  projectedPosition: number;
  updatedAt: number;
  blocks: NativeWidgetBlock[];
  tabcheckWidgets?: import('./tabcheck-today-model.mjs').WidgetSnapshotData;
}
export function nativeWidgetBlocks(budget: Budget): NativeWidgetBlock[];
export function nativeBudgetSnapshot(budget: Budget, now?: number, toCheckCount?: number | null, widgetBookName?: string): NativeBudgetSnapshot;
export function nativeRoomLeft(snapshot: NativeBudgetSnapshot, category: string): (NativeBudgetSnapshot["categories"][number] & Pick<NativeBudgetSnapshot, "bookName" | "period" | "currency">) | null;
