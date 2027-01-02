import type { BookCurrency, CurrencyCode, Entry, IncomeEntry } from "./money-types.mjs";

type ForeignFields = Pick<Entry | IncomeEntry, "originalAmount" | "originalCurrency" | "chargedAmount" | "roughRate" | "roughRateSource">;

export function validCurrencyCode(code: unknown): code is CurrencyCode;
export function resolveBookCurrency(value?: string): string;
export function validateBookCurrency(value: unknown): BookCurrency;
export function currencyDecimals(currency: string): 0 | 2;
export function roundMoney(value: number | string, currency?: string): number;
export function isWholeMinorUnits(value: unknown, currency?: string): boolean;
export function formatMoney(value: number, currency?: string): string;
export function rateFromCharge(originalAmount: number, chargedAmount: number): number | null;
export function estimateBookAmount(originalAmount: number, roughRate: number, bookCurrency?: string): number | null;
export function pickRoughRate(
  entries: readonly (Partial<ForeignFields> & { date?: string })[] | undefined,
  originalCurrency: CurrencyCode,
  typedRate?: number | null,
): { roughRate: number; roughRateSource: "last_charge" | "typed" } | null;
export function stripForeign<T extends object>(entry: T): Omit<T, keyof ForeignFields>;
export function validForeignFields(entry: Partial<ForeignFields> | null | undefined, bookCurrency?: string): boolean;
export function resolveRoughRate(
  book: { expenses?: readonly object[]; incomeEntries?: readonly object[] } | null | undefined,
  originalCurrency: CurrencyCode,
  typedRate?: number | null,
): { rate: number; source: "last_charge" | "typed" };
export function foreignAmount(
  book: { bookCurrency?: string; expenses?: readonly object[]; incomeEntries?: readonly object[] } | null | undefined,
  input: { originalAmount: number; originalCurrency: CurrencyCode; chargedAmount?: number | null; roughRate?: number | null },
): { amount: number; fields: Partial<ForeignFields> };
