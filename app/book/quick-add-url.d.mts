export type QuickAddUrlCategory = { id: string; name: string };

export type QuickAddUrlPrefill = {
  open: boolean;
  amount: number | null;
  amountRaw: string;
  note: string;
  categoryId: string | null;
};

export function parseQuickAddFlag(value: string): boolean;
export function parseQuickAddAmount(value: string): number | null;
export function quickAddAmountRaw(amount: number): string;
export function parseQuickAddNote(value: string): string;
export function matchQuickAddCategory(value: string, categories?: QuickAddUrlCategory[]): string | null;
export function parseQuickAddUrl(search: string, categories?: QuickAddUrlCategory[]): QuickAddUrlPrefill;
export function stripQuickAddUrl(href: string): string;
