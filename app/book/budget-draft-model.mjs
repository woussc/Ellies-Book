// Pure budget draft helpers (docs/design/build3-contract.md §1.2 and §1.4). No DOM, no storage.
//
// A draft changes nothing until it is approved. The functions work on any object that owns
// `total` and `categories`: the book root or one of its periods. They return a new object.
import { formatMoney, isWholeMinorUnits, roundMoney } from "./currency-model.mjs";
import { DEFAULT_BOOK_CURRENCY, isBudgetStatus } from "./money-types.mjs";

const MAX_AMOUNT = 1e9;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.length > 0;
const isStamp = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));

export function validActor(actor) {
  if (!isObject(actor)) return false;
  if (actor.kind === "human") return isText(actor.memberId);
  if (actor.kind === "ai") return isText(actor.providerId) && (actor.model === undefined || typeof actor.model === "string");
  return false;
}

/**
 * Check a stored or incoming plan. `categoryIds` (optional) limits allocations to real categories.
 * Throws a plain-language error.
 */
export function validateBudgetPlan(plan, { categoryIds, currency = DEFAULT_BOOK_CURRENCY } = {}) {
  const bad = (message) => { throw new Error(message); };
  if (!isObject(plan) || !isBudgetStatus(plan.status)) bad("Could not read this budget plan.");
  const amount = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_AMOUNT && isWholeMinorUnits(v, currency);
  if (!amount(plan.total) || plan.total <= 0) bad("Enter a budget total above zero.");
  if (!Array.isArray(plan.allocations) || plan.allocations.length > 1000) bad("Could not read the category amounts in this budget plan.");
  const seen = new Set();
  for (const row of plan.allocations) {
    if (!isObject(row) || !isText(row.categoryId) || !amount(row.amount)) bad("Could not read the category amounts in this budget plan.");
    if (seen.has(row.categoryId)) bad("Each category can appear only once in a budget plan.");
    seen.add(row.categoryId);
    if (categoryIds && !categoryIds.has(row.categoryId)) bad("This budget plan uses a category that no longer exists.");
  }
  if (!isStamp(plan.createdAt) || !validActor(plan.createdBy)) bad("Could not read who made this budget plan.");
  if (plan.status === "approved" ? !isStamp(plan.approvedAt) : plan.approvedAt !== undefined)
    bad("A budget plan has an approval time only when it is approved.");
  return plan;
}

/** Validate `holder.budgetDraft` when present. Used by the book validator. */
export function validateBudgetDraft(holder, options = {}) {
  if (holder.budgetDraft === undefined) return holder;
  const categoryIds = new Set((holder.categories ?? []).map((c) => c.id));
  validateBudgetPlan(holder.budgetDraft, { categoryIds, currency: options.currency });
  if (holder.budgetDraft.status !== "draft") throw new Error("Only a draft budget can be saved as a draft.");
  return holder;
}

/** Create or replace the single draft. Approved total, categories and entries stay as they are. */
export function setBudgetDraft(holder, { total, allocations = [], actor, now = new Date().toISOString() }, options = {}) {
  const currency = options.currency ?? holder.bookCurrency ?? DEFAULT_BOOK_CURRENCY;
  const plan = {
    status: "draft",
    total: typeof total === "number" ? roundMoney(total, currency) : total,
    allocations: allocations.map(({ categoryId, amount }) => ({
      categoryId, amount: typeof amount === "number" ? roundMoney(amount, currency) : amount,
    })),
    createdAt: now,
    createdBy: actor,
  };
  validateBudgetPlan(plan, { categoryIds: new Set(holder.categories.map((c) => c.id)), currency });
  return { ...holder, budgetDraft: plan };
}

/**
 * Copy the draft into `total` and `categories`, then remove it. A category the draft does not
 * mention keeps its current amount. Only a category the draft names changes, and an explicit 0
 * sets it to 0. Returns the new holder. Throws when there is no draft.
 */
export function approveBudgetDraft(holder, { now = new Date().toISOString() } = {}, options = {}) {
  const draft = holder.budgetDraft;
  if (!draft) throw new Error("There is no draft budget to approve.");
  const currency = options.currency ?? holder.bookCurrency ?? DEFAULT_BOOK_CURRENCY;
  validateBudgetPlan(draft, { categoryIds: new Set(holder.categories.map((c) => c.id)), currency });
  if (draft.status !== "draft") throw new Error("This budget plan is already approved.");
  const byCategory = new Map(draft.allocations.map((a) => [a.categoryId, a.amount]));
  const approved = {
    ...holder,
    total: draft.total,
    categories: holder.categories.map((c) => ({ ...c, amount: byCategory.has(c.id) ? byCategory.get(c.id) : c.amount })),
    budgetSet: true,
  };
  delete approved.budgetDraft;
  if (Array.isArray(holder.events)) {
    approved.events = [...holder.events, {
      text: `Approved budget of ${formatMoney(draft.total, currency)}`,
      at: now,
      before: { total: holder.total, categories: holder.categories },
      after: { total: approved.total, categories: approved.categories },
    }];
  }
  return approved;
}

/** Delete an unapproved draft. Approved budget, entries and logs are not touched. */
export function discardBudgetDraft(holder) {
  if (holder.budgetDraft === undefined) return holder;
  const rest = { ...holder };
  delete rest.budgetDraft;
  return rest;
}

/** Same function under the name the AI tool list uses (`delete_budget_draft`). SHUAI picks which name stays. */
export const deleteBudgetDraft = discardBudgetDraft;

/** The approved budget as a `BudgetPlan` with status "approved", for undo and before/after snapshots. */
export function approvedPlanSnapshot(holder, { actor, now = new Date().toISOString() }) {
  return {
    status: "approved",
    total: holder.total,
    allocations: holder.categories.map((c) => ({ categoryId: c.id, amount: c.amount })),
    createdAt: now,
    createdBy: actor,
    approvedAt: now,
  };
}
