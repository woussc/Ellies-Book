import type { Budget, Profile } from "./model.mjs";

export const FIRST_RUN_AMOUNT_MIN: number;
export const FIRST_RUN_AMOUNT_MAX: number;
export const FIRST_RUN_AMOUNT_ERROR: string;
export const FIRST_RUN_CURRENCIES: readonly ["USD", "SGD"];

export function parseFirstRunAmount(raw: unknown):
  | { ok: true; amount: number }
  | { ok: false; error: string };

export function defaultFirstRunCurrency(locale: unknown): "USD" | "SGD";
export function firstRunMonthLabel(today?: string): string;
export function firstRunQuestion(today?: string): string;
export function createFirstRunProject(input?: {
  amount?: unknown;
  currency?: string;
  today?: string;
  profile?: Profile;
}): { bookName: string; project: Budget & { currency: string } };
