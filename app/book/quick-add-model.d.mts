import type { Budget, Category, Expense } from "./model.mjs";

export const QUICK_ADD_UNDO_MS: number;
export function keypadPush(raw: string, key: string): string;
export function keypadAmount(raw: string): number;
export function quickAddMoney(amount: number): string;
export function quickAddCurrencyMark(): string;
export function keypadDisplay(raw: string): string;
export function quickAddCanSave(amount: number): boolean;
export function quickAddSaveLabel(amount: number, categoryName: string): string;
export function quickAddBalance(left: number, budgetSet?: boolean): { over: boolean; label: string; amount: number; text: string };
export function quickAddDescription(label: string, categoryName: string): string;
export function quickAddDate(budget: Budget, today?: string): string;
export function quickAddDateLabel(iso: string): string;
export function quickAddDatePlan(budget: Budget, today?: string): { date: string; clamped: boolean; label: string };
export function quickAddSelection(budget: Budget, presetId?: string | null): { chips: Category[]; selectedId: string };
export function applyQuickAdd(budget: Budget, input: {
  amount: number;
  label?: string;
  categoryId: string;
  status?: Expense["status"];
  date?: string;
  id?: string;
}): Budget;
export function undoQuickAdd(budget: Budget, id: string): Budget;
export function leftToSpendDelta(before: Budget, after: Budget): number;
