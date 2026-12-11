import type { Budget } from './model.mjs';
export type IncomeInput = {
  id?: string;
  source?: string;
  stream?: string;
  description: string;
  amount: number;
  status: 'expected' | 'received';
  date: string;
  notes?: string;
  repeatId?: string;
};
export function addIncome(budget: Budget, input: IncomeInput): Budget;
export function editIncome(budget: Budget, id: string, patch: Partial<IncomeInput>): Budget;
export function advanceIncome(budget: Budget, id: string): Budget;
export function removeIncome(budget: Budget, id: string): Budget;
