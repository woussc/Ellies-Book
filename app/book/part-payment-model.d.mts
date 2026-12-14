import type { Budget, Expense } from "./model.mjs";
import type { Library } from "./library-model.mjs";

export type PartPaymentReview = { id: string; projectId: string; period: string; before: Expense; amount: number; date: string; remaining: number; roomLeft: number };
export function reviewPartPayment(project: Budget, entryId: string, amount: number, date: string): PartPaymentReview;
export function payPart(project: Budget, review: PartPaymentReview, actor: string): Budget;
export function undoPartPayment(library: Library, id: string, actor: string): Library;
