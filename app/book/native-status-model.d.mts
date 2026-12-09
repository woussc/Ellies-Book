import type { Budget } from "./model.mjs";
export interface NativeBudgetSnapshot {
  bookName: string;
  period: string;
  currency: string;
  budgetSet: boolean;
  remaining: number;
  paid: number;
  committed: number;
  planned: number;
  committedCount: number;
  updatedAt: number;
}
export function nativeBudgetSnapshot(budget: Budget, now?: number): NativeBudgetSnapshot;
