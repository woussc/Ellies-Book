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

export const QUICK_ADD_URL_HOLD_KEY: "ellies-book:quick-add-url:v1";

export type QuickAddUrlHoldStorage = {
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
  removeItem?(key: string): void;
};

export function readQuickAddUrlHold(storage?: QuickAddUrlHoldStorage | null): QuickAddUrlLaunch | null;
export function writeQuickAddUrlHold(storage: QuickAddUrlHoldStorage | null | undefined, launch: QuickAddUrlLaunch | null): void;
export function firstRunQuickAddCue(launch: Partial<QuickAddUrlLaunch> | null | undefined, currency?: string): string;
export function createQuickAddUrlHold(storage?: QuickAddUrlHoldStorage | null): {
  boot(search: string, categories?: QuickAddUrlCategory[]): QuickAddUrlHandoff;
  reload(categories?: QuickAddUrlCategory[]): QuickAddUrlHandoff;
  createBudget(categories?: QuickAddUrlCategory[]): QuickAddUrlHandoff;
  sampleBook(categories?: QuickAddUrlCategory[]): QuickAddUrlHandoff;
  restoreFailed(): QuickAddUrlHandoff;
  restoreSucceeded(): QuickAddUrlHandoff;
  consume(): QuickAddUrlHandoff;
  snapshot(): {
    launch: QuickAddUrlLaunch | null;
    consumed: boolean;
    restoreSucceeded: boolean;
    created: boolean;
    stored: QuickAddUrlLaunch | null;
    pending: boolean;
  };
};
