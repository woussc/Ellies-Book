// Hard-coded AI permission model (docs/design/build3-contract.md §3.2).
// Pure: no DOM, no storage. The tiers are decided here, in code, never by a prompt or a setting.
//
//   autonomous  add a new entry, or sort (categorise) a new entry. Written at once, logged, undoable.
//   ask         modify an existing entry, any budget change, any amount change. One AiActionCard.
//   never       delete a book, change members, change access, export data. Blocked before dispatch.
//
// "Always allow this" never covers an amount or a budget change. That gate runs when the offer is made,
// when a rule is created, and again when a rule is matched, so a forged rule cannot match one.

export const PERMISSION_TIERS = Object.freeze(["autonomous", "ask", "never"]);
export const NEVER_ACTIONS = Object.freeze(["delete_book", "change_members", "change_access", "export_data"]);
/** ASSUMPTION (contract §3.2): three matching approvals before "always allow this" is offered. */
export const PERMISSION_DEFAULTS = Object.freeze({ alwaysAllowRepeatThreshold: 3 });
/** Exact Siri and App Intent phrase. L6 uses it in FenuAppIntents.swift. */
export const SIRI_LEFT_TO_SPEND = "Left to spend";

export const ACTION_ENTRY_ADD = "entry.add";
export const ACTION_ENTRY_CATEGORISE = "entry.categorise";
export const ACTION_ENTRY_EDIT = "entry.edit";
export const ACTION_BUDGET_SET = "budget.set";
export const AUTONOMOUS_ACTIONS = Object.freeze([ACTION_ENTRY_ADD, ACTION_ENTRY_CATEGORISE]);

/** Fields that carry money. A change to any of them is an amount change. */
export const AMOUNT_FIELDS = Object.freeze(["amount", "originalAmount", "chargedAmount", "total", "allocations", "categories"]);
/** Fields that belong to the budget. A change to any of them is a budget change. */
export const BUDGET_FIELDS = Object.freeze(["total", "allocations", "categories", "budgetSet", "budgetDraft"]);
const IGNORED_FIELDS = new Set(["updatedAt"]);

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim().length > 0;

const normalizeAction = (action) => String(action ?? "").trim().replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[\s.\-:/]+/g, "_");

export function isNeverAction(action) {
  return NEVER_ACTIONS.includes(normalizeAction(action));
}

/**
 * Throws for every never-action. Call it BEFORE dispatching any AI action.
 * A value that is not text also throws, so an odd input fails closed.
 */
export function assertNotNever(action) {
  if (typeof action !== "string" || !action.trim()) throw new TypeError("An AI action needs a name.");
  if (isNeverAction(action)) throw new RangeError(`TabCheck never lets AI do this: ${normalizeAction(action)}.`);
}

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
};
/** Deep equality that ignores key order. */
export const sameValue = (a, b) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));

/** Field names whose value differs between two snapshots. An add (before is null) has none. */
export function changedFields(before, after) {
  if (!isObject(before) || !isObject(after)) return [];
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !IGNORED_FIELDS.has(key) && !sameValue(before[key], after[key]))
    .sort();
}

/**
 * amountChanged and budgetChanged are derived from the data. A caller's flag can only raise them.
 * A flag set to false cannot hide a change that the before and after values show.
 */
export function changeFlags(change) {
  const action = normalizeAction(change?.action);
  const fields = changedFields(change?.before, change?.after);
  const budgetChanged = change?.budgetChanged === true || action.startsWith("budget_") || change?.target?.kind === "budget"
    || fields.some((field) => BUDGET_FIELDS.includes(field));
  const amountChanged = change?.amountChanged === true || fields.some((field) => AMOUNT_FIELDS.includes(field));
  return { amountChanged, budgetChanged };
}

/** The scope of a small change: its action, what it touches and which fields it changes. */
export function changeScope(change) {
  const fields = changedFields(change?.before, change?.after);
  return `${String(change?.action ?? "")}:${String(change?.target?.kind ?? "")}:${fields.join("+")}`;
}

/** Decide the tier of one proposed change. Unknown actions ask. */
export function permissionTier(change) {
  const action = String(change?.action ?? "");
  if (isNeverAction(action)) return "never";
  const { amountChanged, budgetChanged } = changeFlags(change);
  if (amountChanged || budgetChanged) return "ask";
  if (action === ACTION_ENTRY_ADD) {
    return change.before == null && isObject(change.after) && change.target?.kind === "entry" ? "autonomous" : "ask";
  }
  if (action === ACTION_ENTRY_CATEGORISE) {
    const fields = changedFields(change.before, change.after);
    const isNew = isObject(change.before) && change.before.isNew === true;
    return change.target?.kind === "entry" && isNew && fields.length === 1 && fields[0] === "categoryId" ? "autonomous" : "ask";
  }
  return "ask";
}

// ---------------------------------------------------------------------------------------------------
// Always allow this

/** A rule can never name a never-action, a budget action or an amount field. */
export function validAlwaysAllowRule(rule) {
  if (!isObject(rule) || !isText(rule.id) || !isText(rule.actionKind) || !isText(rule.scope)) return false;
  if (!Number.isFinite(Date.parse(rule.createdAt))) return false;
  if (isNeverAction(rule.actionKind) || AUTONOMOUS_ACTIONS.includes(rule.actionKind)) return false;
  if (normalizeAction(rule.actionKind).startsWith("budget_")) return false;
  const [action, kind, fields = "", ...rest] = rule.scope.split(":");
  if (rest.length || action !== rule.actionKind || kind === "budget" || !fields) return false;
  return fields.split("+").every((field) => field && !AMOUNT_FIELDS.includes(field) && !BUDGET_FIELDS.includes(field));
}

/** True when a change may be covered by an always-allow rule, or may have one offered for it. */
export function alwaysAllowEligible(change) {
  if (permissionTier(change) !== "ask") return false;
  const { amountChanged, budgetChanged } = changeFlags(change);
  if (amountChanged || budgetChanged) return false;
  return changedFields(change.before, change.after).length > 0 && change.undoOf === undefined;
}

/** Build a rule from a change. Throws when the change is not eligible (amount, budget, never). */
export function createAlwaysAllowRule(change, { id = `AA${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`, now = new Date().toISOString() } = {}) {
  if (!alwaysAllowEligible(change)) throw new RangeError("Amount and budget changes always ask. They cannot be always allowed.");
  const rule = { id, actionKind: String(change.action), scope: changeScope(change), createdAt: now };
  if (!validAlwaysAllowRule(rule)) throw new RangeError("This change cannot be always allowed.");
  return rule;
}

/**
 * Find the rule that covers a change, or null. The amount and budget gate runs here, at match time,
 * and the rule itself is re-validated, so a forged rule in storage cannot match a money change.
 */
export function matchAlwaysAllow(rules, change) {
  if (!Array.isArray(rules) || !alwaysAllowEligible(change)) return null;
  const scope = changeScope(change);
  return rules.find((rule) => validAlwaysAllowRule(rule) && rule.actionKind === change.action && rule.scope === scope) ?? null;
}

/**
 * Offer "always allow this" once the same small change has been approved `threshold` times.
 * `log` is the activity log including the approval that was just logged.
 */
export function shouldOfferAlwaysAllow(log, change, { rules = [], threshold = PERMISSION_DEFAULTS.alwaysAllowRepeatThreshold } = {}) {
  if (!alwaysAllowEligible(change) || matchAlwaysAllow(rules, change)) return false;
  const scope = changeScope(change);
  const approvals = (Array.isArray(log) ? log : []).filter((entry) =>
    entry?.tier === "approved" && entry.actor?.type === "ai" && entry.action === change.action && entry.target?.kind === change.target?.kind
    && entry.amountChanged === false && entry.budgetChanged === false && !entry.undoneAt && !entry.ruleId
    && changeScope(entry) === scope);
  return approvals.length >= threshold;
}

/** Keep only rules that pass validation. Used when reading rules from storage. */
export const cleanAlwaysAllowRules = (value) => (Array.isArray(value) ? value.filter(validAlwaysAllowRule) : []);
