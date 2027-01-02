import type { Actor, BudgetAllocation, BudgetPlan, IsoDateTime } from "./money-types.mjs";

type PlanHolder = {
  total: number;
  categories: { id: string; name: string; amount: number }[];
  budgetDraft?: BudgetPlan;
  bookCurrency?: string;
  events?: { text: string; at: string; before?: unknown; after?: unknown }[];
};
type PlanOptions = { currency?: string };

export function validActor(actor: unknown): actor is Actor;
export function validateBudgetPlan(
  plan: unknown,
  options?: { categoryIds?: ReadonlySet<string>; currency?: string },
): BudgetPlan;
export function validateBudgetDraft<T extends PlanHolder>(holder: T, options?: PlanOptions): T;
export function setBudgetDraft<T extends PlanHolder>(
  holder: T,
  input: { total: number; allocations?: BudgetAllocation[]; actor: Actor; now?: IsoDateTime },
  options?: PlanOptions,
): T & { budgetDraft: BudgetPlan };
export function approveBudgetDraft<T extends PlanHolder>(
  holder: T,
  input?: { now?: IsoDateTime },
  options?: PlanOptions,
): Omit<T, "budgetDraft"> & { budgetSet: true };
export function discardBudgetDraft<T extends PlanHolder>(holder: T): Omit<T, "budgetDraft">;
export const deleteBudgetDraft: typeof discardBudgetDraft;
export function approvedPlanSnapshot(
  holder: Pick<PlanHolder, "total" | "categories">,
  input: { actor: Actor; now?: IsoDateTime },
): BudgetPlan;
