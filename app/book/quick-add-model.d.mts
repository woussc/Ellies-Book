import type { Budget, Category } from "./model.mjs";

export function keypadPush(raw: string, key: string): string;
export function keypadAmount(raw: string): number;
export function keypadDisplay(raw: string): string;
export function quickAddCanSave(amount: number): boolean;
export function quickAddSaveLabel(amount: number, categoryName: string): string;
export function quickAddDescription(label: string, categoryName: string): string;
export function quickAddDate(budget: Budget, today?: string): string;
export function quickAddSelection(budget: Budget, presetId?: string | null): { chips: Category[]; selectedId: string };
export function applyQuickAdd(budget: Budget, input: {
  amount: number;
  label?: string;
  categoryId: string;
  date?: string;
  id?: string;
}): Budget;
export function undoQuickAdd(budget: Budget, id: string): Budget;
export function leftToSpendDelta(before: Budget, after: Budget): number;
