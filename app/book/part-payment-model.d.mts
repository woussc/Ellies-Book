import type { Budget, Expense } from "./model.mjs";

export type PartPaymentReview = { id: string; projectId: string; period: string; before: Expense; amount: number; date: string; remaining: number; roomLeft: number };
export function reviewPartPayment(project: Budget, entryId: string, amount: number, date: string): PartPaymentReview;
export function payPart(project: Budget, review: PartPaymentReview, actor: string): Budget;
export function undoPartPayment(project: Budget, id: string, actor: string, bookProjects?: Budget[]): Budget;
