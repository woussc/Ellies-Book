import { editCategory, editExpense, isSurpriseAtCreation, localDate, money, removeExpense, restoreRemovedExpense, validateBudget } from "./model.mjs";
import { periodId, saveRepeatingEntry } from "./repeat-model.mjs";
import { customizationTargets } from "./customization-model.mjs";
import { sectionLabel } from "./folio-model.mjs";
import { nextLedgerId, observedLedgerIds } from "./finance-id-model.mjs";
import { roundMoney } from "./currency-model.mjs";
import { approveBudgetDraft, setBudgetDraft } from "./budget-draft-model.mjs";
import { ENTRY_STATUSES, STAGE_LABELS } from "./money-types.mjs";
import {
  ACTION_BUDGET_SET, ACTION_ENTRY_ADD, ACTION_ENTRY_CATEGORISE, ACTION_ENTRY_EDIT,
  assertNotNever, changeFlags, changedFields, permissionTier, sameValue,
} from "./ai-permissions.mjs";

const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const periods = (project) => new Map([...(project.periods ?? []), project].map(p => [periodId(p), p]));
const byId = (records) => new Map(records.map(item => [item.id, item]));
const categoryName = (category) => category ? category.name.trim() || "Unnamed category" : "Uncategorized";
const entrySummary = (entry, category) => entry
  ? [entry.description, titleCase(entry.status), money(entry.amount), category, entry.date, entry.payee, entry.notes,
    entry.receiptIds?.length ? `${entry.receiptIds.length} receipt photo(s)` : ""].filter(Boolean).join(" · ")
  : "";

const compactActivityId=()=>`AC${String(parseInt(crypto.randomUUID().replaceAll("-","").slice(0,12),16)%10_000_000_000).padStart(10,"0")}`;

export function makeActivity(actor, event) {
  return { actorType: "person", ...event, id: compactActivityId(), at: new Date().toISOString(), actor: actor?.trim() || "Local owner" };
}

export function appendActivity(project, actor, event) {
  const activity = project.activity ?? { legacyCount: project.events.length, events: [] };
  const record = makeActivity(actor, event);
  if (!validActivityEvent(record)) throw new Error("Activity needs a valid actor and record reference.");
  return { ...project, activity: { ...activity, events: [...activity.events, record] } };
}

export function newProjectActivity(actor, name) {
  const event = makeActivity(actor, { category: "Project", subject: name, verb: "created" });
  return { activity: { legacyCount: 0, events: [event] }, events: [
    { at: event.at, text: "Project created with its own budget and categories" },
  ] };
}

export function recordProjectActivity(previous, next, actor) {
  const events = [];
  const add = (event) => events.push(makeActivity(actor, event));
  const oldPeriods = periods(previous);
  for (const [id, current] of periods(next)) {
    const before = oldPeriods.get(id);
    // Changing the viewing period alone is not an edit.
    if (!before) continue;
    const oldCategories = byId(before.categories);
    const categories = byId(current.categories);
    const oldEntries = byId(before.expenses);
    const entries = byId(current.expenses);
    for (const key of new Set([...oldEntries.keys(), ...entries.keys()])) {
      const old = oldEntries.get(key), entry = entries.get(key);
      if (same(old, entry)) continue;
      const was = categoryName(oldCategories.get(old?.categoryId));
      const now = categoryName(categories.get(entry?.categoryId));
      add({ category: entry ? now : was, subject: entry?.description ?? old.description,
        verb: old ? entry ? "changed" : "removed" : "added",
        entryId: key, period: id, before: entrySummary(old, was), after: entrySummary(entry, now) });
    }
    const oldIncome = byId(before.incomeEntries ?? []);
    const incomeEntries = byId(current.incomeEntries ?? []);
    const incomeSummary = (entry) => entry
      ? [entry.description, titleCase(entry.status), money(entry.amount), entry.source, entry.stream, entry.date, entry.notes ? "Note" : ""].filter(Boolean).join(" · ")
      : "";
    for (const key of new Set([...oldIncome.keys(), ...incomeEntries.keys()])) {
      const old = oldIncome.get(key), entry = incomeEntries.get(key);
      if (same(old, entry)) continue;
      add({ category: "Income", subject: entry?.description ?? old.description,
        verb: old ? entry ? "changed" : "removed" : "added",
        before: incomeSummary(old), after: incomeSummary(entry) });
    }
    for (const key of new Set([...oldCategories.keys(), ...categories.keys()])) {
      const old = oldCategories.get(key), category = categories.get(key);
      if (same(old, category)) continue;
      const summary = (c) => c ? [c.name, money(c.amount), c.owner, c.glCode].filter(Boolean).join(" · ") : "";
      const name = categoryName(category ?? old);
      add({ category: name, subject: `${name} allocation`, verb: old ? category ? "changed" : "removed" : "added",
        before: summary(old), after: summary(category) });
    }
    const summary = (p) => [p.budgetSet === false ? "Not set" : money(p.total), p.startDate, p.endDate].filter(Boolean).join(" · ");
    if (summary(before) !== summary(current)) add({ category: "Budget", subject: "budget details",
      verb: "changed", before: summary(before), after: summary(current) });
  }
  if (previous.name !== next.name) add({ category: "Budget", subject: "project name", verb: "changed", before: previous.name, after: next.name });
  const targets = byId(customizationTargets(next));
  for (const [id, value] of Object.entries(next.customization ?? {})) {
    const old = previous.customization?.[id];
    const target = targets.get(id);
    const changed = ["code", "color"].filter(key => (old?.[key] ?? "") !== value[key]);
    if (!target || !changed.length) continue;
    const category = target.name.trim() || "Unnamed category";
    const label = target.section ? `${category} · ${sectionLabel(target.section)}` : category;
    const summary = (item) => changed.map(key => item?.[key] || (key === "code" ? "No custom code" : "Default color")).join(" · ");
    add({ category, subject: target.owner === "budget" || target.section
        ? `the ${label} card’s ${changed.join(" and ")}` : `${label} ${changed.join(" and ")}`,
      verb: changed.every(key => !value[key]) ? "reset" : "set",
      before: summary(old), after: summary(value) });
  }
  const activity = next.activity ?? previous.activity ?? { legacyCount: previous.events.length, events: [] };
  const logged = next.events.slice(previous.events.length);
  if (events.length && logged.length) {
    events[0].detail = logged.map(event => event.text).join("\n");
  } else {
    for (const event of logged) events.push({ ...makeActivity(actor, { category: "Project", subject: event.text, verb: "recorded" }), at: event.at });
  }
  if (!events.length) return next;
  return { ...next, activity: { ...activity, events: [...activity.events, ...events] } };
}

export function freezeLegacyActor(project, actor) {
  const activity = project.activity ?? { legacyCount: project.events.length, events: [] };
  if (!activity.legacyCount || activity.legacyActor) return project;
  return { ...project, activity: { ...activity, legacyActor: actor.trim() || "Local owner" } };
}

export function projectActivity(project) {
  const legacy = project.events.slice(0, project.activity?.legacyCount ?? project.events.length);
  return [
    ...legacy.map((event, index) => ({ id: `legacy-${index}`, at: event.at, actor: project.activity?.legacyActor ?? "Local owner",
      category: "Project", subject: event.text, verb: "recorded" })),
    ...(project.activity?.events ?? []),
  ];
}

export function validActivityEvent(event) {
  return event && ["id", "actor", "category", "subject", "verb", "at"].every(key => typeof event[key] === "string" && event[key]) &&
    Number.isFinite(Date.parse(event.at)) &&
    ["before", "after", "detail"].every(key => event[key] === undefined || typeof event[key] === "string") &&
    (event.actorType === undefined || ["person", "agent"].includes(event.actorType)) &&
    ["provider", "model", "proposalId", "entryId", "period"].every(key => event[key] === undefined || reference(event[key])) &&
    (event.actorType !== "agent" || [event.provider, event.model, event.proposalId].every(reference)) &&
    (event.evidence === undefined || validEvidence(event.evidence));
}

const reference = value => typeof value === "string" && value.length <= 512 && !!value.trim();
export const validEvidence = refs => Array.isArray(refs) && refs.length <= 100 && refs.every(ref => ref &&
  ["receipt", "statement", "proposal", "paste", "payment"].includes(ref.kind) && reference(ref.id) &&
  (ref.sourceId === undefined || reference(ref.sourceId)));

// ---------------------------------------------------------------------------------------------------
// Build 3 activity log (docs/design/build3-contract.md §3.3)
//
// `book.activityLog` is a newest-last list of ActivityEntry rows. Every AI and human change to a book
// writes one row with an undoPayload, so it can be reversed. The AI acts in two ways here:
//   autonomous  aiAddEntry and aiCategoriseEntry (a new entry) write at once and log it.
//   ask         buildEntryEditRequest and buildBudgetRequest describe a change and write nothing.
//               applyRequest runs after the human taps Approve on the AiActionCard.
// Undo never overwrites silently. If the target changed after it was logged, undoActivity returns an
// ask request and the card shows the current value next to the value Undo would restore.
//
// Actor mapping. `Actor` (money-types) is {kind, memberId | providerId, model?}. An ActivityEntry shows
// {type, label}. toLogActor maps kind to type and the member name, or "provider · model", to label.
// fromLogActor maps back and needs the ids, because a label is not an id.

export const ACTIVITY_LOG_CAP = 2000;
/** The undo toast stays open for 5 seconds. This is product behaviour, not a performance setting. */
export const UNDO_TOAST_MS = 5000;

const EDITABLE_ENTRY_FIELDS = Object.freeze(["description", "payee", "amount", "categoryId", "status", "date", "notes"]);
const FIELD_LABELS = Object.freeze({ description: "Description", payee: "Payee", amount: "Amount", categoryId: "Category", status: "Stage", date: "Date", notes: "Note" });
const TARGET_KINDS = Object.freeze(["entry", "budget", "category", "income", "node"]);
const UNDO_OPS = Object.freeze(["remove_entry", "restore_entry", "restore_budget", "restore_category", "restore_income"]);
const TIERS = Object.freeze(["autonomous", "approved", "human"]);

const plainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim().length > 0;
const stamp = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const compactId = (prefix) => `${prefix}${String(parseInt(crypto.randomUUID().replaceAll("-", "").slice(0, 12), 16) % 10_000_000_000).padStart(10, "0")}`;
const plain = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
const currencyOf = (book) => book.bookCurrency ?? "USD";
const secretKey = (key) => /secret|token|api[-_ ]?key|authorization|password/i.test(key);

function assertNoSecrets(value, path = "activity") {
  if (Array.isArray(value)) return value.forEach((item, index) => assertNoSecrets(item, `${path}.${index}`));
  if (!plainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (secretKey(key)) throw new Error(`Provider secrets and credentials never go in the activity log (${path}.${key}).`);
    assertNoSecrets(child, `${path}.${key}`);
  }
}

export function humanActor(book) {
  return { kind: "human", memberId: book?.members?.[0]?.id ?? "owner" };
}

/** Actor -> {type, label}. */
export function toLogActor(actor, members = []) {
  if (actor?.kind === "human") {
    const name = members.find((member) => member.id === actor.memberId)?.name;
    return { type: "human", label: typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : "You" };
  }
  if (actor?.kind === "ai" && text(actor.providerId)) {
    return { type: "ai", label: [actor.providerId, actor.model].filter(text).join(" · ").slice(0, 80) };
  }
  throw new TypeError("An activity needs a human or AI actor.");
}

/** {type, label} -> Actor. The ids come from the caller because a label is not an id. */
export function fromLogActor(actor, { memberId = "owner", providerId } = {}) {
  if (actor?.type === "human") return { kind: "human", memberId };
  if (actor?.type === "ai") {
    const [provider, ...model] = String(actor.label ?? "").split(" · ");
    return { kind: "ai", providerId: providerId ?? provider, ...(model.length ? { model: model.join(" · ") } : {}) };
  }
  throw new TypeError("An activity needs a human or AI actor.");
}

export function validUndoPayload(payload) {
  return payload === null || (plainObject(payload) && UNDO_OPS.includes(payload.op) && text(payload.targetId) && "snapshot" in payload);
}

export function validLogEntry(entry) {
  return plainObject(entry) && text(entry.id) && stamp(entry.at)
    && plainObject(entry.actor) && ["human", "ai"].includes(entry.actor.type) && text(entry.actor.label)
    && TIERS.includes(entry.tier) && text(entry.action)
    && plainObject(entry.target) && TARGET_KINDS.includes(entry.target.kind) && text(entry.target.id)
    && "before" in entry && "after" in entry
    && typeof entry.amountChanged === "boolean" && typeof entry.budgetChanged === "boolean"
    && (entry.proposalId === undefined || text(entry.proposalId))
    && (entry.ruleId === undefined || text(entry.ruleId))
    && (entry.undoOf === undefined || text(entry.undoOf))
    && validUndoPayload(entry.undoPayload)
    && (entry.undoneAt === null || stamp(entry.undoneAt));
}

/** Build one validated ActivityEntry. amountChanged and budgetChanged come from the data and can only be raised. */
export function makeLogEntry({
  actor, tier, action, target, before = null, after = null, proposalId, ruleId, undoOf,
  undoPayload = null, amountChanged = false, budgetChanged = false, now = new Date().toISOString(),
}) {
  assertNotNever(action);
  const flags = changeFlags({ action, target, before, after, amountChanged, budgetChanged });
  const entry = {
    id: compactId("AL"), at: now, actor, tier, action, target, before: plain(before), after: plain(after),
    amountChanged: flags.amountChanged, budgetChanged: flags.budgetChanged,
    ...(proposalId ? { proposalId } : {}), ...(ruleId ? { ruleId } : {}), ...(undoOf ? { undoOf } : {}),
    undoPayload: plain(undoPayload), undoneAt: null,
  };
  if (!validLogEntry(entry)) throw new Error("Could not record this change in the activity log.");
  assertNoSecrets(entry);
  return entry;
}

/** Keep the log at `cap` rows. Rows that were undone go first, then the oldest rows. */
export function capActivityLog(log, cap = ACTIVITY_LOG_CAP) {
  if (log.length <= cap) return log;
  const drop = new Set();
  const need = log.length - cap;
  for (const row of log) if (drop.size < need && row.undoneAt) drop.add(row.id);
  for (const row of log) if (drop.size < need) drop.add(row.id);
  return log.filter((row) => !drop.has(row.id));
}

export const activityLogOf = (book) => (Array.isArray(book?.activityLog) ? book.activityLog : []);

export function appendLogEntry(book, entry) {
  if (!validLogEntry(entry)) throw new Error("Could not record this change in the activity log.");
  return { ...book, activityLog: capActivityLog([...activityLogOf(book), entry]) };
}

const markUndone = (book, id, now) => ({
  ...book, activityLog: activityLogOf(book).map((row) => (row.id === id ? { ...row, undoneAt: now } : row)),
});

/** Record a change made by the person. L4 and any human edit path use this so there is one log. */
export function logHumanChange(book, { action, target, before = null, after = null, undoPayload = null, now }) {
  const entry = makeLogEntry({ actor: toLogActor(humanActor(book), book.members), tier: "human", action, target, before, after, undoPayload, now });
  return { budget: appendLogEntry(book, entry), entry };
}

// --- reading the current state of a target --------------------------------------------------------

/** The approved budget as a plain snapshot. */
export function budgetSnapshot(book) {
  return { total: book.total, budgetSet: book.budgetSet !== false, allocations: book.categories.map((c) => ({ categoryId: c.id, amount: c.amount })) };
}

export function currentTargetState(book, target) {
  if (target.kind === "entry") return book.expenses.find((entry) => entry.id === target.id) ?? null;
  if (target.kind === "income") return (book.incomeEntries ?? []).find((entry) => entry.id === target.id) ?? null;
  if (target.kind === "category") return book.categories.find((category) => category.id === target.id) ?? null;
  if (target.kind === "budget") return budgetSnapshot(book);
  return null;
}

// --- undo toast -----------------------------------------------------------------------------------

export function undoToast(entry, now = Date.now(), currency = "USD", ms = UNDO_TOAST_MS) {
  return { logId: entry.id, label: activityHeadline(entry, currency), shownAt: now, expiresAt: now + ms };
}
export const toastOpen = (toast, now = Date.now()) => Boolean(toast) && now < toast.expiresAt;
export const toastRemainingMs = (toast, now = Date.now()) => (toast ? Math.max(0, toast.expiresAt - now) : 0);

export function activityHeadline(entry, currency = "USD") {
  const who = entry.actor.type === "human" ? "You" : entry.actor.label;
  const row = plainObject(entry.after) ? entry.after : plainObject(entry.before) ? entry.before : null;
  const name = row?.description ?? row?.name ?? "";
  const amount = typeof row?.amount === "number" ? ` · ${money(row.amount, currency)}` : "";
  const verb = entry.action.endsWith(".undo") ? "undid a change to" : ({
    [ACTION_ENTRY_ADD]: "added", [ACTION_ENTRY_CATEGORISE]: "sorted", [ACTION_ENTRY_EDIT]: "changed", [ACTION_BUDGET_SET]: "changed the budget",
  })[entry.action] ?? "changed";
  return `${who} ${verb}${name ? ` ${name}` : ""}${amount}`;
}

// --- applying and reversing changes ---------------------------------------------------------------

function resolveCategoryId(book, input) {
  if (text(input.categoryId)) {
    if (book.categories.some((category) => category.id === input.categoryId)) return input.categoryId;
    throw new RangeError("Choose an existing category.");
  }
  if (text(input.categoryName)) {
    const wanted = input.categoryName.trim().toLowerCase();
    const matches = book.categories.filter((category) => category.name.trim().toLowerCase() === wanted);
    if (matches.length === 1) return matches[0].id;
    throw new RangeError(matches.length ? "Category name is ambiguous. Use the category ID." : "Choose an existing category.");
  }
  throw new RangeError("Choose a category by ID or exact name.");
}

function checkAiActor(actor) {
  if (actor?.kind !== "ai" || !text(actor.providerId)) throw new TypeError("Only an AI actor can use the AI entry functions.");
}

/**
 * Autonomous: add a new spend. Written at once and logged with a remove_entry undoPayload.
 * Stage defaults to planned, so a new AI entry moves Left to spend only when the caller says it is
 * committed or paid. Surprise, id and currency rules come from model.mjs and currency-model.mjs.
 */
export function aiAddEntry(book, input, { actor, now = new Date().toISOString(), proposalId } = {}) {
  assertNotNever(ACTION_ENTRY_ADD);
  checkAiActor(actor);
  if (!plainObject(input)) throw new TypeError("Entry details must be an object.");
  const allowed = ["description", "amount", "categoryId", "categoryName", "date", "status", "payee", "notes"];
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new TypeError(`Unknown entry field: ${key}.`);
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!description || description.length > 100) throw new TypeError("Give this entry a description of up to 100 characters.");
  if (typeof input.amount !== "number" || !Number.isFinite(input.amount)) throw new TypeError("Amount must be a number.");
  const amount = roundMoney(input.amount, currencyOf(book));
  if (!(amount > 0) || amount > 1e9) throw new RangeError("Enter an amount above zero and up to 1,000,000,000.");
  const status = input.status ?? "planned";
  if (!ENTRY_STATUSES.includes(status)) throw new TypeError(`Stage must be ${ENTRY_STATUSES.join(", ")}.`);
  for (const key of ["payee", "notes", "date"]) if (input[key] !== undefined && typeof input[key] !== "string") throw new TypeError(`${key} must be text.`);
  const date = input.date ?? localDate();
  const id = nextLedgerId("expense", observedLedgerIds("expense", book), book.idAlignment, book.period);
  const row = {
    id, entryKind: "spend", categoryId: resolveCategoryId(book, input), description,
    ...(input.payee?.trim() ? { payee: input.payee.trim() } : {}), amount, status, date, history: [status],
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    isSurprise: isSurpriseAtCreation("spend", [status]), isNew: true, createdAt: now, updatedAt: now, createdBy: actor,
  };
  const target = { kind: "entry", id };
  const change = { action: ACTION_ENTRY_ADD, target, before: null, after: row };
  if (permissionTier(change) !== "autonomous") throw new RangeError("This change needs approval.");
  const saved = saveRepeatingEntry(book, row, { frequency: "none", startDate: date });
  const record = saved.expenses.find((entry) => entry.id === id);
  const entry = makeLogEntry({
    actor: toLogActor(actor, book.members), tier: "autonomous", action: ACTION_ENTRY_ADD, target, before: null, after: record,
    proposalId, undoPayload: { op: "remove_entry", targetId: id, snapshot: null }, now,
  });
  return { budget: appendLogEntry(saved, entry), entry, record };
}

/**
 * Categorise an entry. A new entry (isNew) is sorted at once. Any other entry is an edit of an existing
 * entry, so this returns an ask request and changes nothing.
 * @returns {{kind:"applied",budget:object,entry:object}|{kind:"ask",request:object}|{kind:"unchanged"}}
 */
export function aiCategoriseEntry(book, input, { actor, now = new Date().toISOString(), proposalId } = {}) {
  checkAiActor(actor);
  if (!plainObject(input) || !text(input.entryId)) throw new TypeError("Choose an entry by ID.");
  for (const key of Object.keys(input)) if (!["entryId", "categoryId", "categoryName"].includes(key)) throw new TypeError(`Unknown field: ${key}.`);
  const before = book.expenses.find((row) => row.id === input.entryId);
  if (!before) throw new RangeError("No entry has that ID.");
  const categoryId = resolveCategoryId(book, input);
  if (before.categoryId === categoryId) return { kind: "unchanged" };
  const target = { kind: "entry", id: before.id };
  const next = editExpense(book, before.id, { categoryId });
  const after = next.expenses.find((row) => row.id === before.id);
  const change = { action: ACTION_ENTRY_CATEGORISE, target, before, after };
  if (permissionTier(change) !== "autonomous") {
    return { kind: "ask", request: buildEntryEditRequest(book, { entryId: before.id, patch: { categoryId } }, { actor, now, proposalId }) };
  }
  const entry = makeLogEntry({
    actor: toLogActor(actor, book.members), tier: "autonomous", action: ACTION_ENTRY_CATEGORISE, target, before, after,
    proposalId, undoPayload: { op: "restore_entry", targetId: before.id, snapshot: before }, now,
  });
  return { kind: "applied", budget: appendLogEntry(next, entry), entry };
}

const displayValue = (book, field, value) => {
  if (value === undefined || value === null || value === "") return "None";
  if (field === "amount") return money(value, currencyOf(book));
  if (field === "categoryId") return book.categories.find((category) => category.id === value)?.name ?? String(value);
  if (field === "status") return STAGE_LABELS[value] ?? String(value);
  return String(value);
};

function newRequest(book, fields) {
  const flags = changeFlags(fields);
  const request = { id: compactId("AR"), createdAt: new Date().toISOString(), ...fields, amountChanged: flags.amountChanged, budgetChanged: flags.budgetChanged };
  assertNotNever(request.action);
  assertNoSecrets(request, "request");
  return request;
}

/**
 * Describe a change to an existing entry. Writes nothing. Always the ask tier.
 * The patch is checked against the real editing rules on a scratch copy, so Approve cannot fail later
 * for a reason the card could have shown.
 */
export function buildEntryEditRequest(book, { entryId, patch }, { actor, now = new Date().toISOString(), proposalId } = {}) {
  checkAiActor(actor);
  if (!plainObject(patch) || !Object.keys(patch).length) throw new TypeError("Say which fields to change.");
  for (const key of Object.keys(patch)) if (!EDITABLE_ENTRY_FIELDS.includes(key)) throw new TypeError(`This field cannot be changed by AI: ${key}.`);
  const before = book.expenses.find((row) => row.id === entryId);
  if (!before) throw new RangeError("No entry has that ID.");
  if (text(patch.categoryId) && !book.categories.some((category) => category.id === patch.categoryId)) throw new RangeError("Choose an existing category.");
  const scratch = editExpense(book, entryId, patch);
  if (scratch === book) throw new RangeError("That would not change the entry.");
  const after = scratch.expenses.find((row) => row.id === entryId);
  const changes = changedFields(before, after).filter((field) => EDITABLE_ENTRY_FIELDS.includes(field)).map((field) => ({
    field, label: FIELD_LABELS[field], before: displayValue(book, field, before[field]), after: displayValue(book, field, after[field]),
  }));
  return { ...newRequest(book, {
    actor: toLogActor(actor, book.members), action: ACTION_ENTRY_EDIT, target: { kind: "entry", id: entryId }, before, after,
    patch: plain(patch), title: `Change ${before.description}`, changes,
    ...(proposalId ? { proposalId } : {}),
  }), createdAt: now };
}

/** Describe a change to the approved budget. Writes nothing. Always the ask tier. */
export function buildBudgetRequest(book, { total, allocations }, { actor, now = new Date().toISOString(), proposalId } = {}) {
  checkAiActor(actor);
  if (total === undefined && allocations === undefined) throw new TypeError("Give a new total or category amounts.");
  const before = budgetSnapshot(book);
  const rows = new Map(before.allocations.map((row) => [row.categoryId, row.amount]));
  if (allocations !== undefined) {
    if (!Array.isArray(allocations)) throw new TypeError("Category amounts must be a list.");
    for (const row of allocations) {
      if (!plainObject(row) || !rows.has(row.categoryId)) throw new RangeError("Choose existing categories.");
      rows.set(row.categoryId, row.amount);
    }
  }
  const after = { total: total ?? before.total, budgetSet: true, allocations: [...rows].map(([categoryId, amount]) => ({ categoryId, amount })) };
  // Validate on a scratch copy with the real draft rules.
  const holder = { ...book };
  delete holder.budgetDraft;
  approveBudgetDraft(setBudgetDraft(holder, { total: after.total, allocations: after.allocations, actor, now }), { now });
  const names = new Map(book.categories.map((category) => [category.id, category.name]));
  const changes = [];
  if (after.total !== before.total || before.budgetSet === false) changes.push({ field: "total", label: "Budget", before: before.budgetSet === false ? "Not set" : money(before.total, currencyOf(book)), after: money(after.total, currencyOf(book)) });
  for (const row of after.allocations) {
    const old = before.allocations.find((item) => item.categoryId === row.categoryId)?.amount;
    if (old !== row.amount) changes.push({ field: row.categoryId, label: names.get(row.categoryId) ?? row.categoryId, before: money(old, currencyOf(book)), after: money(row.amount, currencyOf(book)) });
  }
  if (!changes.length) throw new RangeError("That would not change the budget.");
  return { ...newRequest(book, {
    actor: toLogActor(actor, book.members), action: ACTION_BUDGET_SET, target: { kind: "budget", id: book.id }, before, after,
    title: "Change the budget", changes, amountChanged: true, budgetChanged: true,
    ...(proposalId ? { proposalId } : {}),
  }), createdAt: now };
}

function restoreBudgetSnapshot(book, snapshot, now) {
  const amounts = new Map(snapshot.allocations.map((row) => [row.categoryId, row.amount]));
  return validateBudget({
    ...book, total: snapshot.total, budgetSet: snapshot.budgetSet,
    categories: book.categories.map((category) => (amounts.has(category.id) ? { ...category, amount: amounts.get(category.id) } : category)),
    events: [...book.events, { text: "Restored the earlier budget", at: now, before: budgetSnapshot(book), after: snapshot }],
  });
}

/** Run one undoPayload against the book. The caller has already checked that the target is unchanged. */
export function applyUndoOp(book, payload, now = new Date().toISOString()) {
  const { op, targetId, snapshot } = payload;
  if (op === "remove_entry") return removeExpense(book, targetId);
  if (op === "restore_entry") {
    if (!book.expenses.some((row) => row.id === targetId)) return restoreRemovedExpense(book, snapshot);
    return editExpense(book, targetId, Object.fromEntries(EDITABLE_ENTRY_FIELDS.filter((key) => key in snapshot).map((key) => [key, snapshot[key]])));
  }
  if (op === "restore_budget") return restoreBudgetSnapshot(book, snapshot, now);
  if (op === "restore_category") {
    if (!book.categories.some((category) => category.id === targetId)) return validateBudget({ ...book, categories: [...book.categories, snapshot] });
    return editCategory(book, targetId, { name: snapshot.name, amount: snapshot.amount, owner: snapshot.owner, glCode: snapshot.glCode });
  }
  if (op === "restore_income") {
    const rows = book.incomeEntries ?? [];
    return validateBudget({ ...book, incomeEntries: rows.some((row) => row.id === targetId) ? rows.map((row) => (row.id === targetId ? snapshot : row)) : [...rows, snapshot] });
  }
  throw new RangeError("Unknown undo step.");
}

/**
 * Apply an ask request after the person approved it (or an always-allow rule covers it).
 * Throws when the target changed after the AI asked, so an old request never overwrites newer work.
 */
export function applyRequest(book, request, { now = new Date().toISOString(), ruleId } = {}) {
  assertNotNever(request.action);
  const current = currentTargetState(book, request.target);
  if (!sameValue(current, request.before)) throw new Error("This changed after the AI asked. Ask again to see the current values.");
  if (request.undoOf) return finishUndo(book, request.undoOf, request.undoPayload, now, "approved");
  let next;
  let undoPayload;
  if (request.action === ACTION_ENTRY_EDIT) {
    next = editExpense(book, request.target.id, request.patch);
    undoPayload = { op: "restore_entry", targetId: request.target.id, snapshot: request.before };
  } else if (request.action === ACTION_BUDGET_SET) {
    const holder = { ...book };
    const keptDraft = book.budgetDraft;
    delete holder.budgetDraft;
    const drafted = setBudgetDraft(holder, { total: request.after.total, allocations: request.after.allocations, actor: fromLogActor(request.actor, { providerId: request.actor.label.split(" · ")[0] }), now });
    next = approveBudgetDraft(drafted, { now });
    if (keptDraft) next = { ...next, budgetDraft: keptDraft };
    next = validateBudget(next);
    undoPayload = { op: "restore_budget", targetId: request.target.id, snapshot: request.before };
  } else {
    throw new RangeError("TabCheck does not know how to apply this change.");
  }
  const entry = makeLogEntry({
    actor: request.actor, tier: "approved", action: request.action, target: request.target, before: request.before,
    after: currentTargetState(next, request.target), proposalId: request.proposalId, ruleId, undoPayload, now,
  });
  return { budget: appendLogEntry(next, entry), entry };
}

function finishUndo(book, logId, payload, now, tier) {
  const original = activityLogOf(book).find((row) => row.id === logId);
  const before = currentTargetState(book, original.target);
  const next = applyUndoOp(book, payload, now);
  const entry = makeLogEntry({
    actor: toLogActor(humanActor(book), book.members), tier: tier === "approved" ? "human" : tier, action: `${original.action}.undo`,
    target: original.target, before, after: currentTargetState(next, original.target), undoOf: logId, now,
    amountChanged: payload.op === "remove_entry",
  });
  return { budget: appendLogEntry(markUndone(next, logId, now), entry), entry };
}

/**
 * Undo one logged change. Two results:
 *   {kind:"undone", budget, entry}  the target still matched what was logged, so it was reversed and logged.
 *   {kind:"ask", request}           the target changed since. Nothing is written. The card asks first.
 */
export function undoActivity(book, logId, { now = new Date().toISOString() } = {}) {
  const row = activityLogOf(book).find((item) => item.id === logId);
  if (!row) throw new RangeError("No activity has that ID.");
  if (row.undoneAt) throw new Error("This change was already undone.");
  if (!row.undoPayload) throw new Error("This change cannot be undone.");
  const current = currentTargetState(book, row.target);
  if (sameValue(current, row.after)) return { kind: "undone", ...finishUndo(book, logId, row.undoPayload, now, "human") };
  if (row.undoPayload.op === "remove_entry" && current === null) {
    return { kind: "undone", budget: markUndone(book, logId, now), entry: null };
  }
  const restoring = row.undoPayload.op === "remove_entry" ? null : row.undoPayload.snapshot;
  const kindLabel = row.target.kind === "budget" ? "the budget" : "this entry";
  const request = newRequest(book, {
    actor: toLogActor(humanActor(book), book.members), action: `${row.action}.undo`, target: row.target, before: current, after: restoring,
    undoOf: logId, undoPayload: row.undoPayload, title: `Undo: it changed since`,
    changes: [{ field: "current", label: `Now ${kindLabel}`, before: describeState(book, current), after: describeState(book, restoring) }],
    amountChanged: row.undoPayload.op === "remove_entry" || undefined,
  });
  return { kind: "ask", request: { ...request, createdAt: now } };
}

function describeState(book, state) {
  if (state === null || state === undefined) return "Removed";
  if (Array.isArray(state.allocations)) return state.budgetSet === false ? "Budget not set" : `Budget ${money(state.total, currencyOf(book))}`;
  const parts = [state.description ?? state.name, typeof state.amount === "number" ? money(state.amount, currencyOf(book)) : "",
    state.categoryId ? displayValue(book, "categoryId", state.categoryId) : "", state.status ? displayValue(book, "status", state.status) : ""];
  return parts.filter(Boolean).join(" · ");
}
