export type QuickAddUrlCategory = { id: string; name: string };

export type QuickAddUrlPrefill = {
  open: boolean;
  amount: number | null;
  amountRaw: string;
  note: string;
  categoryQuery: string;
  categoryId: string | null;
};

export type QuickAddUrlLaunch = {
  amountRaw: string;
  note: string;
  categoryQuery: string;
  categoryId: string | null;
};

export type QuickAddUrlHandoff = {
  action: "idle" | "hold" | "open" | "discard";
  pending: boolean;
  launch: QuickAddUrlLaunch | null;
};

export function parseQuickAddFlag(value: string): boolean;
export function parseQuickAddAmount(value: string): number | null;
export function quickAddAmountRaw(amount: number): string;
export function parseQuickAddNote(value: string): string;
export function matchQuickAddCategory(value: string, categories?: QuickAddUrlCategory[]): string | null;
export function parseQuickAddUrl(search: string, categories?: QuickAddUrlCategory[]): QuickAddUrlPrefill;
export function rematchQuickAddUrlLaunch(launch: Partial<QuickAddUrlLaunch> | null | undefined, categories?: QuickAddUrlCategory[]): QuickAddUrlLaunch | null;
export function planQuickAddUrlHandoff(input?: {
  launch?: QuickAddUrlLaunch | null;
  created?: boolean;
  restoreRequested?: boolean;
  consumed?: boolean;
}): QuickAddUrlHandoff;
export function stripQuickAddUrl(href: string): string;
