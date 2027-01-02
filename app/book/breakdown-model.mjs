// Breakdown stream and entry focus card model (Build 3 contract §4.1, owner L4).
// Pure. No React, no storage, no clock reads at import time.
// Amounts use the unit of model.mjs: major currency units in the book currency.

import { displayDate, editExpense, money, removeExpense, restoreRemovedExpense, round, validateBudget } from "./model.mjs";
import { editIncome, removeIncome } from "./income-model.mjs";
import { accountName } from "./accounts-model.mjs";
import { ENTRY_STATUSES, INCOME_STATUSES, STAGE_LABELS, isSpendEntry } from "./money-types.mjs";

// Capsule geometry. Width, min and max come from the approved v13 Level 2 stream
// (docs/design/v13-today.md: "56pt wide", height 56..168) and `--tc-capsule-width`
// in tabcheck-tokens.css. The design board PNG itself was not readable from this lane.
export const CAPSULE_WIDTH = 56;
export const CAPSULE_MIN_HEIGHT = 56;
export const CAPSULE_MAX_HEIGHT = 168;
export const CONNECTOR_PT = 1.25;
export const UNDO_MS = 5000;
/** Chip id for transfers and card payments. Category ids never start with two underscores. */
export const TRANSFERS_CHIP_ID = "__transfers";

const finite = (value) => typeof value === "number" && Number.isFinite(value);

/** Linear in amount between MIN and MAX, clamped. An unknown or zero maximum gives MIN. */
export function capsuleHeight(amount, maxAmount) {
  if (!finite(amount) || !finite(maxAmount) || maxAmount <= 0 || amount <= 0) return CAPSULE_MIN_HEIGHT;
  const share = Math.min(1, amount / maxAmount);
  return Math.round(CAPSULE_MIN_HEIGHT + (CAPSULE_MAX_HEIGHT - CAPSULE_MIN_HEIGHT) * share);
}

export const emptyFilter = () => ({ categoryIds: [] });
/** An empty `categoryIds` means "All". */
export const isAllFilter = (filter) => !filter || !Array.isArray(filter.categoryIds) || filter.categoryIds.length === 0;

/** Tap a chip: add it, or remove it when already selected. Removing the last chip returns to All. */
export function toggleCategory(filter, id) {
  const current = isAllFilter(filter) ? [] : [...new Set(filter.categoryIds)];
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  return { categoryIds: next };
}

const kindOf = (entry) => entry.entryKind ?? "spend";
const isMove = (entry) => kindOf(entry) === "transfer" || kindOf(entry) === "card_payment";
const counts = (entry) => isSpendEntry(entry) && (entry.status === "paid" || entry.status === "committed");
// Same-day ties keep the order the book stores them in (Array.prototype.sort is stable).
const byChronology = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""));

/**
 * How far past its allocation each category is after each counted spend, oldest first.
 * Only paid and committed spends count, the same rule as Left to spend (contract §1.3).
 */
function overruns(book) {
  const allocation = new Map((book.categories ?? []).map((category) => [category.id, category.amount]));
  const running = new Map();
  const over = new Map();
  for (const entry of [...(book.expenses ?? [])].sort(byChronology)) {
    if (!counts(entry) || !allocation.has(entry.categoryId)) continue;
    const total = round((running.get(entry.categoryId) ?? 0) + entry.amount);
    running.set(entry.categoryId, total);
    const by = round(total - allocation.get(entry.categoryId));
    if (by > 0) over.set(entry.id, by);
  }
  return over;
}

function matches(entry, selected) {
  if (selected.size === 0) return true;
  return isMove(entry) ? selected.has(TRANSFERS_CHIP_ID) : selected.has(entry.categoryId);
}

/**
 * Entries grouped by date, newest first, narrowed by the chips.
 * Income lives in `incomeEntries`, is not part of Left to spend, and is not listed.
 * Capsule heights use the largest amount in the whole book so a chip tap never resizes a capsule.
 */
export function buildStream(book, filter) {
  const entries = book?.expenses ?? [];
  const selected = new Set(isAllFilter(filter) ? [] : filter.categoryIds);
  const names = new Map((book?.categories ?? []).map((category) => [category.id, category.name]));
  let maxAmount = 0;
  for (const entry of entries) if (finite(entry.amount) && entry.amount > maxAmount) maxAmount = entry.amount;
  const over = overruns(book ?? {});
  const groups = new Map();
  for (const entry of entries) {
    if (typeof entry.date !== "string" || !matches(entry, selected)) continue;
    const move = isMove(entry);
    const item = {
      id: entry.id,
      entry,
      stage: entry.status,
      stageLabel: STAGE_LABELS[entry.status] ?? entry.status,
      categoryName: move ? (kindOf(entry) === "transfer" ? "Transfer" : "Card payment") : names.get(entry.categoryId) ?? "Uncategorised",
      height: capsuleHeight(entry.amount, maxAmount),
      overBy: over.get(entry.id) ?? 0,
    };
    const group = groups.get(entry.date) ?? { date: entry.date, items: [], spent: 0 };
    group.items.push(item);
    if (counts(entry)) group.spent = round(group.spent + entry.amount);
    groups.set(entry.date, group);
  }
  const ordered = [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
  for (const group of ordered) {
    group.items.sort((a, b) => String(b.entry.createdAt ?? "").localeCompare(String(a.entry.createdAt ?? "")) || a.entry.description.localeCompare(b.entry.description) || a.id.localeCompare(b.id));
  }
  return ordered;
}

/** Chips for the stream: "All" is drawn by the UI. Categories with entries, then Transfers when there are any. */
export function streamChips(book, filter) {
  const entries = book?.expenses ?? [];
  const counted = new Map();
  let moves = 0;
  for (const entry of entries) {
    if (isMove(entry)) moves += 1;
    else counted.set(entry.categoryId, (counted.get(entry.categoryId) ?? 0) + 1);
  }
  const selected = new Set(isAllFilter(filter) ? [] : filter.categoryIds);
  const chips = (book?.categories ?? [])
    .filter((category) => counted.has(category.id) || selected.has(category.id))
    .map((category) => ({ id: category.id, label: category.name, count: counted.get(category.id) ?? 0 }));
  if (moves > 0 || selected.has(TRANSFERS_CHIP_ID)) chips.push({ id: TRANSFERS_CHIP_ID, label: "Transfers", count: moves });
  return chips;
}

// ---------------------------------------------------------------- focus card

/** Find an entry by id in spends/transfers (`expenses`) or income. */
export function findEntry(book, entryId) {
  const spendIndex = (book?.expenses ?? []).findIndex((entry) => entry.id === entryId);
  if (spendIndex >= 0) return { entry: book.expenses[spendIndex], list: "expenses", index: spendIndex };
  const incomeIndex = (book?.incomeEntries ?? []).findIndex((entry) => entry.id === entryId);
  if (incomeIndex >= 0) return { entry: book.incomeEntries[incomeIndex], list: "incomeEntries", index: incomeIndex };
  return null;
}

/**
 * The bar under the tiles. Spend: Planned → Still to pay → Paid. Income: Expected → Received.
 * Transfers and card payments are always paid, so they show one step. Labels come from STAGE_LABELS.
 */
export function progressSteps(entry) {
  // Income rows saved before Build 3 have no `entryKind`, so the stage value decides too.
  const income = kindOf(entry) === "income" || INCOME_STATUSES.includes(entry.status);
  const stages = income ? INCOME_STATUSES : isMove(entry) ? ["paid"] : ENTRY_STATUSES;
  const current = Math.max(0, stages.indexOf(entry.status));
  return stages.map((stage, index) => ({
    stage,
    label: STAGE_LABELS[stage],
    state: index < current ? "done" : index === current ? "current" : "todo",
  }));
}

/** Everything the focus card shows, or null when the entry no longer exists. */
export function focusModel(book, entryId) {
  const found = findEntry(book, entryId);
  if (!found) return null;
  const { entry, list } = found;
  const kind = list === "incomeEntries" ? "income" : kindOf(entry);
  const currency = book.bookCurrency;
  const accounts = book.accounts;
  const category = (book.categories ?? []).find((item) => item.id === entry.categoryId);
  const over = list === "expenses" ? overruns(book).get(entry.id) ?? 0 : 0;
  const categoryTile = kind === "income" ? { label: "Type", value: "Income" }
    : kind === "transfer" ? { label: "Type", value: "Transfer" }
    : kind === "card_payment" ? { label: "Type", value: "Card payment" }
    : { label: "Category", value: category?.name ?? "Uncategorised" };
  const accountTile = kind === "income"
    ? (entry.source ? { label: "Source", value: entry.source } : { label: "Account", value: accountName(accounts, entry.toAccountId) })
    : isMove(entry) ? { label: "Accounts", value: `${accountName(accounts, entry.fromAccountId)} → ${accountName(accounts, entry.toAccountId)}` }
    : { label: "Account", value: accountName(accounts, entry.fromAccountId) };
  return {
    id: entry.id,
    entry,
    kind,
    list,
    title: entry.description,
    stage: entry.status,
    stageLabel: STAGE_LABELS[entry.status] ?? entry.status,
    tiles: [
      { key: "amount", label: "Amount", value: money(entry.amount, currency) },
      { key: "date", label: "Date", value: displayDate(entry.date) },
      { key: "category", ...categoryTile },
      { key: "account", ...accountTile },
    ],
    steps: progressSteps(entry),
    overBy: over,
    overText: over > 0 ? `Over ${category?.name ?? "budget"} by ${money(over, currency)}` : "",
    canEdit: list === "incomeEntries" || kind === "spend",
    canMove: kind === "spend" && (book.categories ?? []).length > 1,
    categoryId: entry.categoryId,
  };
}

// ---------------------------------------------------------------- activity log (contract §3.3)

const newId = () => `act-${globalThis.crypto.randomUUID()}`;
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function activityRecord(book, found, { action, before, after, amountChanged, undoPayload, now, actorLabel, id }) {
  return {
    id: id ?? newId(),
    at: (now ?? new Date()).toISOString(),
    actor: { type: "human", label: actorLabel ?? "You" },
    tier: "human",
    action,
    target: { kind: found.list === "incomeEntries" ? "income" : "entry", id: found.entry.id },
    before,
    after,
    amountChanged,
    budgetChanged: false,
    undoPayload,
    undoneAt: null,
  };
}

const withLog = (book, next, activity) => ({ ...next, activityLog: [...(book.activityLog ?? []), activity] });
const restoreOp = (found) => (found.list === "incomeEntries" ? "restore_income" : "restore_entry");

/**
 * Delete an entry and write its `ActivityEntry`. The undo payload holds the whole entry and its list
 * position, so undo puts back exactly what was removed. A delete counts as an amount change so
 * it can never qualify for "always allow" (contract §3.2).
 */
export function deleteEntry(book, entryId, options = {}) {
  const found = findEntry(book, entryId);
  if (!found) return null;
  const next = found.list === "incomeEntries" ? removeIncome(book, entryId) : removeExpense(book, entryId);
  const activity = activityRecord(book, found, {
    ...options,
    action: "entry.delete",
    before: found.entry,
    after: null,
    amountChanged: true,
    undoPayload: { op: restoreOp(found), targetId: entryId, snapshot: { entry: found.entry, index: found.index } },
  });
  return { book: withLog(book, next, activity), activity };
}

/** Edit description, amount, date or stage. Returns null when nothing changed. Throws the model's message for bad input. */
export function editEntry(book, entryId, patch, options = {}) {
  const found = findEntry(book, entryId);
  if (!found) return null;
  const next = found.list === "incomeEntries" ? editIncome(book, entryId, patch) : editExpense(book, entryId, patch);
  if (next === book) return null;
  const after = findEntry(next, entryId).entry;
  const activity = activityRecord(book, found, {
    ...options,
    action: options.action ?? "entry.edit",
    before: found.entry,
    after,
    amountChanged: found.entry.amount !== after.amount,
    undoPayload: { op: restoreOp(found), targetId: entryId, snapshot: { entry: found.entry, index: found.index } },
  });
  return { book: withLog(book, next, activity), activity };
}

/** Move a spend to another category. The same log entry shape as an edit, with action `entry.move`. */
export function moveEntry(book, entryId, categoryId, options = {}) {
  const found = findEntry(book, entryId);
  if (!found || found.list !== "expenses" || !isSpendEntry(found.entry)) return null;
  if (!(book.categories ?? []).some((category) => category.id === categoryId)) throw new Error("Choose a category from this book.");
  return editEntry(book, entryId, { categoryId }, { ...options, action: "entry.move" });
}

const snapshotEntry = (snapshot) => (snapshot && typeof snapshot === "object" && "entry" in snapshot ? snapshot.entry : snapshot);
const snapshotIndex = (snapshot) => (snapshot && typeof snapshot === "object" && Number.isInteger(snapshot.index) ? snapshot.index : undefined);

/**
 * Replay an activity's `undoPayload`. Returns `{ status, book, activity }`.
 * status: "undone" | "already" (undone before) | "unavailable" (no payload or an op this card does not own)
 *       | "changed" (the entry was edited after the log row; the caller should ask instead of overwriting).
 */
export function undoActivity(book, activity, { now } = {}) {
  const fail = (status) => ({ status, book, activity });
  if (!activity || activity.undoneAt) return fail("already");
  const payload = activity.undoPayload;
  if (!payload) return fail("unavailable");
  const list = payload.op === "restore_income" ? "incomeEntries" : payload.op === "restore_entry" || payload.op === "remove_entry" ? "expenses" : null;
  if (!list) return fail("unavailable");
  const current = (book[list] ?? []).find((entry) => entry.id === payload.targetId);
  let next;
  if (payload.op === "remove_entry") {
    if (!current) return fail("already");
    if (!sameJson(current, activity.after)) return fail("changed");
    next = removeExpense(book, payload.targetId);
  } else {
    const entry = snapshotEntry(payload.snapshot);
    if (!entry || typeof entry !== "object" || entry.id !== payload.targetId) return fail("unavailable");
    const index = snapshotIndex(payload.snapshot);
    if (current) {
      if (!sameJson(current, activity.after)) return fail("changed");
      next = validateBudget({ ...book, [list]: book[list].map((item) => (item.id === entry.id ? structuredClone(entry) : item)) });
    } else if (list === "expenses") {
      next = restoreRemovedExpense(book, entry, index);
    } else {
      const rows = book.incomeEntries.slice();
      rows.splice(index === undefined ? rows.length : Math.max(0, Math.min(index, rows.length)), 0, structuredClone(entry));
      next = validateBudget({ ...book, incomeEntries: rows });
    }
  }
  const undoneAt = (now ?? new Date()).toISOString();
  const marked = { ...activity, undoneAt };
  return {
    status: "undone",
    book: { ...next, activityLog: (book.activityLog ?? []).map((row) => (row.id === activity.id ? marked : row)) },
    activity: marked,
  };
}
