import type { BookNode } from "../node-model.mjs";

// Plain, already-computed figures for each node kind. The shell (Step 2) maps the
// Book onto these; the node components do no money maths beyond a subtraction and
// never write to the book. Amounts are whole numbers in the book currency.

export interface MoneyLine { id: string; label: string; amount: number; dueLabel?: string }

export interface LeftToSpendData { leftToSpend: number; budget: number | null; paid: number; stillToPay: number }
export interface ComingUpData { stillToPay: MoneyLine[]; planned: MoneyLine[] }
export interface CategoryData { id: string; name: string; allocated: number; paid: number; stillToPay: number }
export interface IncomeMonthData { expected: number; received: number }
export interface AiInboxData { pending: number }
export interface SpendingDay { date: string; label: string; paid: number }
export interface SpendingDaysData { days: SpendingDay[] }
export interface TrendPoint { label: string; paid: number }
export interface ChartTrendData { points: TrendPoint[] }
export interface BreakdownSlice { id: string; name: string; paid: number }
export interface ChartBreakdownData { slices: BreakdownSlice[] }
// elapsed: how far through the month we are, 0..1. budget: the approved total, or null.
export interface ChartPaceData { budget: number | null; paid: number; elapsed: number }

export interface NodeData {
  leftToSpend?: LeftToSpendData;
  comingUp?: ComingUpData;
  categories?: Record<string, CategoryData>;
  incomeMonth?: IncomeMonthData;
  aiInbox?: AiInboxData;
  spendingDays?: SpendingDaysData;
  trend?: ChartTrendData;
  breakdown?: ChartBreakdownData;
  pace?: ChartPaceData;
}

export type FormatMoney = (amount: number) => string;

export interface NodeRendererProps {
  node: BookNode;
  data: NodeData;
  formatMoney: FormatMoney;
  // "+" on Left to spend: opens the till-first quick-add sheet.
  onAddSpend?: () => void;
  // Tap on Left to spend: opens the dated breakdown stream.
  onOpenBreakdown?: () => void;
  onOpenInbox?: () => void;
  // Tap on a category node: opens the dated breakdown stream filtered to that category.
  onOpenCategory?: (categoryId: string) => void;
}

// Every node kind is sized by its card. `compact` is circle or pill (one figure only).
export const isCompact = (size: string) => size === "circle" || size === "pill";
export const isWide = (size: string) => size === "m4x2" || size === "l4x4" || size === "strip" || size === "full";
