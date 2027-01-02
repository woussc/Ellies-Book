// UI/storage adapter. Financial lineage and headroom belong to the canonical engine.
import {validateRepeatData,repeatTiming,validRepeatDate,periodId,periodRange} from './repeat-model.mjs';
import {validateCarryoverData,carryoverStatus,budgetMonth} from './carryover-model.mjs';
import {validateStatementData} from './statement-data.mjs';
import {validateAutoSort} from './auto-sort-model.mjs';
import {validateReceiptData} from './receipt-model.mjs';
import {
  computeBudgetSummary,
  safeSpreadsheetText,
} from "../budget-domain.mjs";

import { validActivityEvent } from "./activity-model.mjs";
import { exportCustomization, reportCustomization, validateCustomization } from "./customization-model.mjs";
import { categoryOverage, parentId } from "./folio-model.mjs";
import { nextLedgerId, normalizeIdAlignment, observedLedgerIds, validateIdAlignment } from "./finance-id-model.mjs";
import {
  DEFAULT_BOOK_CURRENCY,
  EARLIER_BUILD_MESSAGE,
  ENTRY_STATUSES,
  INCOME_REPEATS,
  INCOME_STATUSES,
  SCHEMA_VERSION,
  STAGE_LABELS,
  isBookCurrency,
  isSpendEntry,
} from "./money-types.mjs";
import { foreignAmount, formatMoney, isWholeMinorUnits, roundMoney, validForeignFields } from "./currency-model.mjs";
import { applyEntryToAccounts, validateAccounts, validateEntryAccounts } from "./accounts-model.mjs";
import { validateBudgetDraft } from "./budget-draft-model.mjs";

// Build 3 closed enums and helpers, re-exported so callers have one import for the money model.
export {
  ACCOUNT_TYPES,
  BOOK_CURRENCIES,
  BUDGET_STATUSES,
  DEFAULT_BOOK_CURRENCY,
  ENTRY_KINDS,
  ENTRY_STATUSES,
  INCOME_STATUSES,
  SCHEMA_VERSION,
  STAGE_LABELS,
  isSpendEntry,
} from "./money-types.mjs";

export const STORAGE_KEY = "ellies-book:book:v1.md";
export const SAMPLE_STORAGE_KEY = "ellies-book:example:v1.md";
const PREVIEW_KEY = "ellies-book:look-a:v1";
const PREVIEW_SAMPLE_KEY = "ellies-book:look-a:example:v1";
const LEGACY_KEYS = [
  "function-budget-studio-v1-4-working",
  "function-budget-studio-v1-3-working",
];
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function displayDate(date) {
  // Legacy backups checked only the shape of entry dates. Keep those records
  // visible for correction instead of throwing or silently normalizing them.
  if(!validRepeatDate(date))return 'Date needs correction';
  return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
}
export function readStoredBudget(storage, example = true) {
  for (const key of example
    ? [SAMPLE_STORAGE_KEY, STORAGE_KEY, PREVIEW_SAMPLE_KEY, PREVIEW_KEY]
    : [STORAGE_KEY, PREVIEW_KEY]) {
    const raw = storage.getItem(key);
    if (!raw) continue;
    const b = key.endsWith(".md") ? parseBook(raw) : JSON.parse(raw);
    // Earlier preview revisions used one key for both modes. Never restore
    // an old example as the user's own budget, including on Remove example.
    if ((key === STORAGE_KEY || key === PREVIEW_KEY) && b.sample) continue;
    validateBudget(b);
    return b;
  }
  return blankBudget();
}
export function persistBudget(storage, budget) {
  storage.setItem(
    budget.sample ? SAMPLE_STORAGE_KEY : STORAGE_KEY,
    serializeBook(budget),
  );
  if (!budget.sample) {
    storage.removeItem(SAMPLE_STORAGE_KEY);
    storage.removeItem(PREVIEW_SAMPLE_KEY);
  }
}

// YAML accepts JSON flow mappings. Keep structured records in frontmatter and
// the exact Markdown note in the body, including wikilinks and blank lines.
// Parsing is deliberately limited to our versioned format, never arbitrary YAML.
export function serializeBook(budget) {
  validateBudget(budget);
  const { notes, ...data } = budget;
  return `---\nschema: ellies-book/v1\ndata: ${JSON.stringify(data)}\n---\n${notes}`;
}

export function parseBook(markdown) {
  const match =
    /^---\r?\nschema: ellies-book\/v1\r?\ndata: ([^\r\n]+)\r?\n---\r?\n([\s\S]*)$/.exec(
      markdown,
    );
  if (!match)
    throw new Error(
      "Could not read this book format. Keep a backup and restore a TabCheck .md file.",
    );
  const budget = { ...JSON.parse(match[1]), notes: match[2] };
  validateBudget(budget);
  return budget;
}

export function validateBudget(b) {
  const text = (v) => typeof v === "string";
  const amount = (v) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e9;
  const centAmount = (v) => amount(v) && Math.abs(v - round(v)) <= Math.max(1e-12, Math.abs(v) * Number.EPSILON * 4);
  const object = (v) => v && typeof v === "object" && !Array.isArray(v);
  const unique = (rows) => new Set(rows.map((r) => r.id)).size === rows.length;
  const states = ENTRY_STATUSES;
  // First check, so an older book always gets this message and never a shape error (contract §0.1).
  // Anything without a book id is not a book at all and gets the generic error below.
  if (object(b) && text(b.id) && b.id && b.schemaVersion !== SCHEMA_VERSION) throw new Error(EARLIER_BUILD_MESSAGE);
  const validDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  if ((b?.startDate !== undefined || b?.endDate !== undefined) &&
      (!validDate(b.startDate) || !validDate(b.endDate) || b.startDate > b.endDate))
    throw new Error("Choose a valid start and end date. End must not precede start.");
  if (
    !object(b) ||
    !text(b.id) ||
    !b.id ||
    !Object.hasOwn(profiles, b.profile) ||
    !text(b.name) ||
    !text(b.period) ||
    !text(b.notes) ||
    !amount(b.total) ||
    typeof b.created !== "boolean" ||
    typeof b.sample !== "boolean" ||
    !Array.isArray(b.categories) ||
    !Array.isArray(b.expenses) ||
    !Array.isArray(b.events)
  ) {
    throw new Error(
      "Could not read this budget. Keep a backup before restoring another book.",
    );
  }
  if (
    !b.categories.every(
      (c) =>
        object(c) &&
        text(c.id) &&
        c.id &&
        text(c.name) &&
        amount(c.amount) &&
        text(c.owner) &&
        text(c.glCode),
    ) ||
    !unique(b.categories)
  ) {
    throw new Error("Could not read the categories in this backup.");
  }
  const categoryIds = new Set(b.categories.map((c) => c.id));
  if (b.bookCurrency !== undefined && !isBookCurrency(b.bookCurrency))
    throw new Error("Could not read the book currency in this backup.");
  const currency = b.bookCurrency ?? DEFAULT_BOOK_CURRENCY;
  if (b.accounts !== undefined) validateAccounts(b.accounts);
  validateBudgetDraft(b, { currency });
  if (b.customization !== undefined) validateCustomization(b.customization);
  if (b.idAlignment !== undefined && !validateIdAlignment(b.idAlignment)) throw new Error("Could not read the ID alignment in this backup.");
  if (b.activity !== undefined && (!object(b.activity) || !Number.isSafeInteger(b.activity.legacyCount) ||
    b.activity.legacyCount < 0 || b.activity.legacyCount > b.events.length || !Array.isArray(b.activity.events) ||
    (b.activity.legacyActor !== undefined && (!text(b.activity.legacyActor) || !b.activity.legacyActor.trim())) ||
    !b.activity.events.every(validActivityEvent))) throw new Error("Could not read the activity in this backup.");
  if (b.board !== undefined) {
    const modules = ["budget", "committed", "paid", "notes"];
    const ids = (v) => Array.isArray(v) && v.every(text) && new Set(v).size === v.length;
    if (!object(b.board) || !ids(b.board.order) || b.board.order.length !== 4 ||
      !b.board.order.every((id) => modules.includes(id)) || !object(b.board.sizes) ||
      !Object.entries(b.board.sizes).every(([id, size]) => modules.includes(id) && ["compact", "regular", "wide"].includes(size)) ||
      !ids(b.board.expanded) || !ids(b.board.nodeOrder)) {
      throw new Error("Could not read the board layout in this backup.");
    }
    if (b.board.canvas !== undefined) {
      const canvas = b.board.canvas;
      const coordinate = (value) => Number.isFinite(value) && Math.abs(value) <= 1000000;
      if (!object(canvas) || !object(canvas.positions) || !object(canvas.sizes) || !object(canvas.viewport) ||
          !Object.values(canvas.positions).every(point => object(point) && coordinate(point.x) && coordinate(point.y) && point.x >= 0 && point.y >= 0) ||
          !Object.entries(canvas.sizes).every(([id, size]) => ["small", "medium", "large"].includes(size) && !(size === "small" && (id === "budget" || id.startsWith("category:")))) ||
          !coordinate(canvas.viewport.x) || !coordinate(canvas.viewport.y) || !Number.isFinite(canvas.viewport.zoom) || canvas.viewport.zoom < 0.05 || canvas.viewport.zoom > 1.8) {
        throw new Error("Could not read the canvas layout in this backup.");
      }
      const validView = view => object(view) && object(view.positions) && object(view.viewport) &&
        Object.values(view.positions).every(p => object(p) && coordinate(p.x) && coordinate(p.y) && p.x >= 0 && p.y >= 0) &&
        coordinate(view.viewport.x) && coordinate(view.viewport.y) && Number.isFinite(view.viewport.zoom) && view.viewport.zoom >= 0.05 && view.viewport.zoom <= 1.8;
      if (canvas.scenes !== undefined && (!object(canvas.scenes) || !Object.entries(canvas.scenes).every(([key, view]) =>
        ["overview", "budget", "committed", "paid", "notes"].includes(key) && validView(view))))
        throw new Error("Could not read the widget cluster layout in this backup.");
      if (canvas.dimensions !== undefined && (!object(canvas.dimensions) || !Object.entries(canvas.dimensions).every(([id, size]) => {
        const minWidth = id === "budget" ? 138 : id.startsWith("category:") ? 128 : 104;
        const minHeight = id === "budget" ? 104 : id.startsWith("category:") ? 88 : 64;
        return object(size) && Number.isFinite(size.width) && Number.isFinite(size.height) && size.width >= minWidth && size.height >= minHeight && size.width <= 560 && size.height <= 560;
      }))) throw new Error("Could not read the widget dimensions in this backup.");
    }
    if (b.board.folio !== undefined) {
      const f=b.board.folio, allowed=['left','planned','committed','paid','spending','entries'];
      if(!object(f)||!Array.isArray(f.windows)||!object(f.orders)||f.windows.length>1000||
        !f.windows.every(w=>object(w)&&text(w.sourceNodeId)&&text(w.parentId)&&text(w.owner)&&allowed.includes(w.section)&&[4,6].includes(w.webSpan)&&w.parentId===(w.owner==='budget'?'budget':'category:'+w.owner)&&w.sourceNodeId===w.parentId+'/section:'+w.section)||
        new Set(f.windows.map(w=>w.sourceNodeId)).size!==f.windows.length||
        !Object.values(f.orders).every(v=>ids(v)&&v.every(s=>allowed.includes(s))))
        throw new Error('Could not read the smart-stack layout in this backup.');
      if(f.hidden!==undefined&&(!Array.isArray(f.hidden)||f.hidden.length>1000||!f.hidden.every(id=>text(id)&&id!=='budget')||new Set(f.hidden).size!==f.hidden.length))throw new Error('Could not read the hidden Folio cards in this backup.');
      if(f.layouts!==undefined&&(!object(f.layouts)||!Object.entries(f.layouts).every(([key,rects])=>/^(phone|web)(:.+)?$/.test(key)&&Array.isArray(rects)&&rects.length<=1000&&new Set(rects.map(r=>r.id)).size===rects.length&&rects.every(r=>object(r)&&text(r.id)&&['x','y','w','h'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0&&r[k]<=10000)&&r.w>=1&&r.h>=1&&r.x+r.w<=(key.startsWith('phone')?4:12)))))throw new Error('Could not read the Folio grid in this backup.');
      if(f.grid!==undefined&&(!object(f.grid)||!Array.isArray(f.grid.order)||f.grid.order.length>1000||!f.grid.order.every(text)||new Set(f.grid.order).size!==f.grid.order.length||!object(f.grid.sizes)||!Object.entries(f.grid.sizes).every(([id,size])=>text(id)&&['icon','pill','small','medium','large'].includes(size))))throw new Error('Could not read the Board card sizes in this backup.');
      if(f.layouts&&Object.values(f.layouts).some(rects=>rects.some(r=>r.heightEdited!==undefined&&typeof r.heightEdited!=='boolean')))throw new Error('Could not read the Folio height preference in this backup.');
      if(f.displays!==undefined&&(!object(f.displays)||!Object.entries(f.displays).every(([key,choices])=>['phone','web'].includes(key)&&object(choices)&&Object.keys(choices).length<=2000&&Object.values(choices).every(choice=>['values','allocation','split','ring','comparison','history'].includes(choice)))))throw new Error('Could not read the Folio display preferences in this backup.');
    }
  }
  const kindFields = (e) => {
    const kind = e.entryKind ?? "spend";
    if (!["spend", "transfer", "card_payment"].includes(kind)) return false;
    if (e.isSurprise !== undefined && typeof e.isSurprise !== "boolean") return false;
    if (e.surprise !== undefined && typeof e.surprise !== "boolean") return false;
    if (e.isNew !== undefined && typeof e.isNew !== "boolean") return false;
    if ((e.fromAccountId !== undefined && !text(e.fromAccountId)) || (e.toAccountId !== undefined && !text(e.toAccountId))) return false;
    if (!validForeignFields(e, currency)) return false;
    if (b.bookCurrency !== undefined && !isWholeMinorUnits(e.amount, currency)) return false;
    if (kind === "spend") return categoryIds.has(e.categoryId);
    // Transfers and card payments are paid moves between accounts, never category spending.
    return e.categoryId === undefined && e.status === "paid" && e.history.length === 1 && e.isSurprise !== true && e.surprise !== true;
  };
  if (
    !b.expenses.every(
      (e) =>
        object(e) &&
        text(e.id) &&
        e.id &&
        text(e.description) &&
        (e.payee === undefined || (text(e.payee) && e.payee.length <= 100)) &&
        (e.notes === undefined || (text(e.notes) && e.notes.length <= 50000)) &&
        amount(e.amount) &&
        e.amount > 0 &&
        states.includes(e.status) &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        Array.isArray(e.history) &&
        e.history.length > 0 &&
        e.history.at(-1) === e.status &&
        e.history.every(
          (s, i) =>
            states.includes(s) &&
            (i === 0 || states.indexOf(s) > states.indexOf(e.history[i - 1])),
        ) &&
        kindFields(e),
    ) ||
    !unique(b.expenses)
  ) {
    throw new Error("Could not read the spending history in this backup.");
  }
  for (const e of b.expenses) {
    if (e.entryKind === "transfer" || e.entryKind === "card_payment" || e.fromAccountId !== undefined || e.toAccountId !== undefined)
      validateEntryAccounts(e, b.accounts);
  }
  if (b.incomeEntries !== undefined) {
    const incomeStates = INCOME_STATUSES;
    if (b.incomeSkipped !== undefined && (!Array.isArray(b.incomeSkipped) || b.incomeSkipped.length > 10000 ||
        !b.incomeSkipped.every((key) => text(key) && key.length <= 300)))
      throw new Error("Could not read the income history in this backup.");
    if (!Array.isArray(b.incomeEntries) || b.incomeEntries.length > 10000)
      throw new Error("Could not read the income history in this backup.");
    const incomeIds = new Set(), expenseIds = new Set(b.expenses.map(e => e.id));
    if (!b.incomeEntries.every(
      (e) =>
        object(e) &&
        text(e.id) &&
        e.id &&
        !expenseIds.has(e.id) &&
        text(e.description) &&
        e.description.length <= 100 &&
        (e.source === undefined || (text(e.source) && e.source.length <= 100)) &&
        (e.stream === undefined || (text(e.stream) && e.stream.length <= 80)) &&
        (e.notes === undefined || (text(e.notes) && e.notes.length <= 50000)) &&
        (e.repeatId === undefined || text(e.repeatId)) &&
        (e.entryKind === undefined || e.entryKind === "income") &&
        (e.repeat === undefined || INCOME_REPEATS.includes(e.repeat)) &&
        (e.seriesId === undefined || (text(e.seriesId) && e.seriesId !== "")) &&
        (e.repeat === undefined || e.repeat === "none" || text(e.seriesId)) &&
        (e.occurrenceDate === undefined || validDate(e.occurrenceDate)) &&
        (e.isNew === undefined || typeof e.isNew === "boolean") &&
        (e.toAccountId === undefined || text(e.toAccountId)) &&
        validForeignFields(e, currency) &&
        (b.bookCurrency === undefined || isWholeMinorUnits(e.amount, currency)) &&
        centAmount(e.amount) &&
        e.amount > 0 &&
        incomeStates.includes(e.status) &&
        validDate(e.date) &&
        Array.isArray(e.history) &&
        e.history.length > 0 &&
        e.history.at(-1) === e.status &&
        e.history.every(
          (status, i) =>
            incomeStates.includes(status) &&
            (i === 0 || incomeStates.indexOf(status) > incomeStates.indexOf(e.history[i - 1])),
        ),
    ) || !unique(b.incomeEntries)) throw new Error("Could not read the income history in this backup.");
    for (const entry of b.incomeEntries) {
      if (entry.toAccountId !== undefined) validateEntryAccounts(entry, b.accounts);
      if (incomeIds.has(entry.id)) throw new Error("Could not read the income history in this backup.");
      incomeIds.add(entry.id);
    }
  }
  if (
    !b.events.every(
      (e) =>
        object(e) &&
        text(e.text) &&
        text(e.at) &&
        Number.isFinite(Date.parse(e.at)),
    )
  )
    throw new Error("Could not read the activity in this backup.");
  validateCarryoverData(b);
  validateAutoSort(b);
  validateReceiptData(b);
  validateStatementData(b);
  if(b.repeatRules!==undefined||b.periods!==undefined)validateRepeatData(b,validateBudget);
  return b;
}

export function legacyBackup(storage) {
  const records = Object.fromEntries(
    LEGACY_KEYS.map((key) => [key, storage.getItem(key)]).filter(
      ([, raw]) => raw,
    ),
  );
  return Object.keys(records).length ? JSON.stringify(records, null, 2) : "";
}
export const profiles = {
  Household: [
    "Home & bills",
    "Food & groceries",
    "Getting around",
    "Family & fun",
    "A little extra",
  ],
  "Just me": [
    "Home & bills",
    "Food & groceries",
    "Getting around",
    "Life & leisure",
    "A little extra",
  ],
  Team: ["People", "Tools & software", "Travel", "Events", "A little extra"],
};
export const round = (v) =>
  Math.round((Number(v) + Number.EPSILON) * 100) / 100;
export const money = (v, currency = DEFAULT_BOOK_CURRENCY) => formatMoney(v, currency);
export function overBudgetDisplay(approved, left) {
  if (approved === null || left === null || left >= 0) return null;
  return { label: approved === 0 ? "Unbudgeted" : "Over by", amount: money(Math.abs(left)) };
}
export function blankBudget(profile = "Household", initial = {}) {
  return {
    id: initial.id ?? crypto.randomUUID(),
    name: "",
    profile,
    total: 0,
    period: initial.period ?? new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
    }).format(new Date()),
    created: false,
    sample: false,
    schemaVersion: SCHEMA_VERSION,
    bookCurrency: initial.bookCurrency ?? DEFAULT_BOOK_CURRENCY,
    accounts: [],
    categories: profiles[profile].map((name, i) => ({
      id: `category-${i}`,
      name,
      amount: 0,
      owner: "",
      glCode: "",
    })),
    expenses: [],
    incomeEntries: [],
    notes: "",
    events: [],
  };
}
export function exampleBudget() {
  const b = blankBudget();
  return {
    ...b,
    name: "Our November",
    period: "2026-11",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    total: 5000,
    created: true,
    sample: true,
    categories: b.categories.map((c, i) => ({
      ...c,
      amount: [2000, 900, 450, 650, 500][i],
    })),
    expenses: [
      {
        id: "rent",
        categoryId: "category-0",
        description: "November rent",
        amount: 1600,
        status: "paid",
        date: "2026-11-01",
        history: ["paid"],
      },
      {
        id: "shop",
        categoryId: "category-1",
        description: "Weekly grocery shop",
        amount: 126.5,
        status: "paid",
        date: "2026-11-16",
        history: ["paid"],
      },
      {
        id: "internet",
        categoryId: "category-0",
        description: "Internet bill",
        amount: 65,
        status: "committed",
        date: "2026-11-20",
        history: ["committed"],
      },
      {
        id: "weekend",
        categoryId: "category-3",
        description: "Weekend at the lake",
        amount: 180,
        status: "planned",
        date: "2026-11-28",
        history: ["planned"],
      },
    ],
    notes:
      "## A small November intention\nKeep room for a weekend together.\n\nInternet bill is due on the 20th. [[Home & bills]]",
    events: [],
  };
}
export function lifecycle(expenses) {
  const lifecycleLines = [],
    transitions = [];
  for (const e of expenses) {
    let prev;
    for (const status of e.history || [e.status]) {
      if (status === "planned") continue;
      const id = `${e.id}-${status}`;
      lifecycleLines.push({
        id,
        spendingLineId: e.id,
        amount: e.amount,
        stage: status === "paid" ? "Actual" : "Invoice",
      });
      if (prev)
        transitions.push({
          fromLineId: prev,
          toLineId: id,
          convertedAmount: e.amount,
        });
      prev = id;
    }
  }
  return { lifecycleLines, transitions };
}
export function totals(budget, categoryId) {
  // Transfers and card payments move money between accounts. They are never spending.
  const expenses = budget.expenses.filter(
    (e) => isSpendEntry(e) && (!categoryId || e.categoryId === categoryId),
  );
  const allocation = categoryId
    ? budget.categories.find((c) => c.id === categoryId)?.amount || 0
    : budget.categories.reduce((s, c) => s + c.amount, 0);
  const baseline = categoryId ? allocation : budget.total;
  const lineage = computeBudgetSummary({
    ...lifecycle(expenses),
    approvedBudget: baseline,
    uncommittedProposedCost: expenses.filter((e) => e.status === "planned").reduce((s, e) => s + e.amount, 0),
  });
  return {
    plan: round(allocation),
    spent: round(lineage.actualTotal),
    committed: round(lineage.openCommitmentTotal),
    left: round(lineage.availableToCommit),
    forecast: round(lineage.forecastSpend),
  };
}
/**
 * Left to spend (contract §1.3): approved budget - paid - still to pay, over spends dated inside the
 * period. Planned spends, income, transfers and card payments never count. Returns `null` when no
 * budget is approved, and a negative number when over budget. The number only. The UI picks the
 * over-budget colour.
 */
export function leftToSpend(budget) {
  const approved = budget.budgetSet === true || (budget.budgetSet !== false && budget.total > 0);
  if (!approved) return null;
  const from = budget.startDate, to = budget.endDate;
  const month = !from && /^\d{4}-\d{2}$/.test(budget.period ?? "") ? `${budget.period}-` : null;
  const inside = (e) => from || to ? (!from || e.date >= from) && (!to || e.date <= to) : !month || e.date.startsWith(month);
  return totals({ ...budget, expenses: budget.expenses.filter(inside) }).left;
}
export function incomeTotals(budget) {
  const entries = budget.incomeEntries ?? [];
  return {
    expected: round(entries.filter(e => e.status === "expected").reduce((sum, e) => sum + e.amount, 0)),
    received: round(entries.filter(e => e.status === "received").reduce((sum, e) => sum + e.amount, 0)),
    count: entries.length,
  };
}
export function balanceProfile(budget) {
  const spending = totals(budget), income = incomeTotals(budget);
  const plannedSpend = round(budget.expenses.filter(e => isSpendEntry(e) && e.status === "planned").reduce((sum, e) => sum + e.amount, 0));
  return {
    expectedIncome: income.expected,
    receivedIncome: income.received,
    approvedBudget: budget.budgetSet === false ? null : budget.total,
    allocatedBudget: spending.plan,
    plannedSpend,
    committedSpend: spending.committed,
    paidSpend: spending.spent,
    budgetRoom: budget.budgetSet === false ? null : spending.left,
    cashPosition: round(income.received - spending.spent),
    projectedPosition: round(income.received + income.expected - spending.spent - spending.committed - plannedSpend),
  };
}
// Paid entries move money between accounts (contract §1.5). Call with the entry before and after a
// change, and either side may be null. Budgets with no accounts keep `accounts` untouched.
export function settleAccounts(budget, before, after) {
  if (!budget.accounts?.length) return {};
  const options = { bookCurrency: budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY };
  let accounts = budget.accounts;
  if (before) accounts = applyEntryToAccounts(accounts, before, -1, options);
  if (after) accounts = applyEntryToAccounts(accounts, after, 1, options);
  return accounts === budget.accounts ? {} : { accounts };
}
const spendLabel = (e) => ({ transfer: "Transfer", card_payment: "Card payment" })[e.entryKind] ?? "Entry";
/**
 * Create a spend, transfer or card payment (contract §1.3 and §1.6).
 * - `isSurprise` is decided here, once: a spend whose first stage is not Planned.
 * - `surprise` is decided here too, once: true only for a spend created straight at Paid, with no
 *   earlier Planned or Still to pay stage. Later stage moves never change it.
 * - A transfer or card payment is always Paid, has no category and is never a surprise.
 * - A foreign spend gets `amount = chargedAmount ?? round(originalAmount x roughRate)`.
 * - A Paid entry moves the account balances.
 */
export function addEntry(budget, input, { actor, now = new Date().toISOString() } = {}) {
  const entryKind = input.entryKind ?? "spend";
  if (!["spend", "transfer", "card_payment"].includes(entryKind)) throw new Error("Choose spend, transfer or card payment.");
  if (entryKind !== "spend" && input.categoryId !== undefined) throw new Error("A transfer or card payment has no category.");
  if (entryKind !== "spend" && input.status !== undefined && input.status !== "paid") throw new Error("A transfer or card payment is always Paid.");
  const status = entryKind === "spend" ? input.status ?? "paid" : "paid";
  if (!ENTRY_STATUSES.includes(status)) throw new Error("Choose Planned, Still to pay or Paid.");
  if (typeof input.description !== "string" || !input.description.trim() || input.description.length > 100)
    throw new Error("Give this entry a description of up to 100 characters.");
  const bookCurrency = budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY;
  const foreign = input.originalCurrency !== undefined || input.originalAmount !== undefined
    ? foreignAmount(budget, input) : null;
  const amount = foreign ? foreign.amount : input.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 1e9)
    throw new Error("Enter an amount between 0.01 and 1,000,000,000.");
  const entry = {
    id: input.id ?? nextLedgerId("expense", observedLedgerIds("expense", budget), budget.idAlignment, budget.period),
    entryKind,
    description: input.description.trim(),
    amount: roundMoney(amount, bookCurrency),
    status,
    history: [status],
    date: input.date,
    ...(entryKind === "spend" ? { categoryId: input.categoryId } : {}),
    ...(input.payee ? { payee: input.payee } : {}),
    notes: input.notes ?? "",
    isSurprise: isSurpriseAtCreation(entryKind, [status]),
    surprise: isDirectToPaid(entryKind, [status]),
    isNew: true,
    ...(input.fromAccountId !== undefined ? { fromAccountId: input.fromAccountId } : {}),
    ...(input.toAccountId !== undefined ? { toAccountId: input.toAccountId } : {}),
    ...(foreign?.fields ?? {}),
    createdAt: now,
    updatedAt: now,
    ...(actor ? { createdBy: actor } : {}),
  };
  if (entryKind !== "spend") validateEntryAccounts(entry, budget.accounts);
  const next = {
    ...budget,
    ...settleAccounts(budget, null, entry),
    expenses: [...budget.expenses, entry],
    events: [...budget.events, {
      text: `${spendLabel(entry)} saved as ${STAGE_LABELS[status]} · ${entry.description}`,
      at: now,
      before: null,
      after: entry,
    }],
  };
  return validateBudget(next);
}
export function advanceExpense(budget, id) {
  const before = budget.expenses.find(e => e.id === id);
  if (!before || before.status === 'paid') return budget;
  const after = {...before, status: before.status === 'planned' ? 'committed' : 'paid', history: [...before.history, before.status === 'planned' ? 'committed' : 'paid']};
  return {
    ...budget,
    ...settleAccounts(budget, before, after),
    expenses: budget.expenses.map(e => e.id === id ? after : e),
    events: [...budget.events, {text: `Entry saved as ${after.status[0].toUpperCase()+after.status.slice(1)} · ${after.description}`, at: new Date().toISOString(), before, after}],
  };
}
// Corrections replace the current financial projection, not the audit record.
// In particular, correcting Paid back to Committed must not leave an Actual
// in the active lineage. The complete prior lineage remains in event.before.
/**
 * A spend is a surprise when it was never Planned first. Set once at creation and never
 * recomputed. Transfers and card payments are never surprises.
 */
export function isSurpriseAtCreation(entryKind, history) {
  return (entryKind ?? "spend") === "spend" && Array.isArray(history) && history[0] !== "planned";
}
/**
 * `surprise` (Build 3 money contract): a spend recorded with no earlier stage, created straight at
 * Paid. A spend that starts Planned or Still to pay is not a surprise, even after it is paid.
 */
export function isDirectToPaid(entryKind, history) {
  return (entryKind ?? "spend") === "spend" && Array.isArray(history) && history[0] === "paid";
}
export function editExpense(budget, id, patch) {
  const money = (v) => formatMoney(v, budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY); // the book currency, never a fixed $
  const before = budget.expenses.find((e) => e.id === id);
  if (!before) return budget;
  const labels = { description: "Description", payee: "Payee", amount: "Amount", categoryId: "Category", status: "Status", date: "Date", notes: "Note" };
  const after = { ...before };
  for (const key of Object.keys(labels)) {
    if (Object.hasOwn(patch, key)) after[key] = patch[key];
  }
  if (typeof after.description !== "string" || !after.description.trim() || after.description.length > 100)
    throw new Error("Give this entry a description of up to 100 characters.");
  after.description = after.description.trim();
  if (after.payee !== undefined) {
    if (typeof after.payee !== 'string' || after.payee.length > 100) throw new Error('Enter a payee of up to 100 characters.');
    after.payee = after.payee.trim();
    // An untouched optional field is not an edit to an older/imported entry.
    if (!after.payee && before.payee === undefined) delete after.payee;
  }
  if (typeof after.amount !== "number" || !Number.isFinite(after.amount) || after.amount <= 0 || after.amount > 1e9)
    throw new Error("Enter an amount above zero and up to 1,000,000,000.");
  after.amount = roundMoney(after.amount, budget.bookCurrency);
  const changed = Object.keys(labels).filter((key) => before[key] !== after[key]);
  if (!changed.length) return budget;
  const states = ["planned", "committed", "paid"];
  if (before.status !== after.status) {
    after.history = [...before.history.filter((s) => states.indexOf(s) < states.indexOf(after.status)), after.status];
  }
  const value = (key, entry) => key === "amount" ? money(entry[key])
    : key === "categoryId" ? budget.categories.find((c) => c.id === entry[key])?.name ?? entry[key]
    : entry[key];
  const next = {
    ...budget,
    ...settleAccounts(budget, before, after),
    expenses: budget.expenses.map((e) => e.id === id ? after : e),
    events: [...budget.events, {
      text: `Corrected ${before.description}: ${changed.map((key) => `${labels[key]}: ${value(key, before)} → ${value(key, after)}`).join("; ")}`,
      at: new Date().toISOString(),
      before,
      after,
    }],
  };
  validateBudget(next);
  return next;
}
export function removeExpense(budget, id) {
  const money = (v) => formatMoney(v, budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY); // the book currency, never a fixed $
  const before = budget.expenses.find((e) => e.id === id);
  if (!before) return budget;
  const category = budget.categories.find((c) => c.id === before.categoryId)?.name;
  return {
    ...budget,
    ...settleAccounts(budget, before, null),
    ...(before.repeatId?{repeatRules:budget.repeatRules.map(r=>r.id===before.repeatId?{...r,skipped:[...new Set([...(r.skipped??[]),before.occurrenceDate])]}:r)}:{}),
    expenses: budget.expenses.filter((e) => e.id !== id),
    events: [...budget.events, {
      text: `Removed ${before.description} · ${money(before.amount)} · ${before.status} · ${category} · ${before.date}. Kept in the audit trail, excluded from totals.`,
      at: new Date().toISOString(),
      before,
      after: null,
    }],
  };
}
export function removalUndoText(expense) {
  return `Removed ${expense.description} · ${money(expense.amount)}`;
}
// The snackbar waits QUICK_ADD_UNDO_MS, then drops this token. A closed window
// keeps the entry removed. While it is open, Undo inserts this same snapshot.
export function tickRemovalUndo(undo, elapsed) {
  if (!undo || typeof undo.remaining !== "number") return null;
  const remaining = undo.remaining - Math.max(0, Number(elapsed) || 0);
  if (!(remaining > 0)) return null;
  return { ...undo, remaining };
}
// Puts the same entry back at its list index, including stage, note, category
// and amount, and clears the repeat date this removal had marked skipped.
export function restoreRemovedExpense(budget, expense, index = budget.expenses.length) {
  const money = (v) => formatMoney(v, budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY); // the book currency, never a fixed $
  if (!expense || typeof expense !== "object" || budget.expenses.some((entry) => entry.id === expense.id)) return budget;
  const copy = structuredClone(expense);
  const expenses = budget.expenses.slice();
  const at = Number.isInteger(index) ? Math.max(0, Math.min(index, expenses.length)) : expenses.length;
  expenses.splice(at, 0, copy);
  let repeatRules = budget.repeatRules;
  if (copy.repeatId && typeof copy.occurrenceDate === "string" && Array.isArray(repeatRules)) {
    repeatRules = repeatRules.map((rule) => rule.id === copy.repeatId
      ? { ...rule, skipped: (rule.skipped ?? []).filter((date) => date !== copy.occurrenceDate) }
      : rule);
  }
  return validateBudget({
    ...budget,
    ...settleAccounts(budget, null, copy),
    expenses,
    ...(repeatRules ? { repeatRules } : {}),
    events: [...budget.events, {
      text: `Restored ${copy.description} · ${money(copy.amount)} · ${copy.status}. It counts in totals again.`,
      at: new Date().toISOString(),
      before: null,
      after: copy,
    }],
  });
}
export function editBudgetDetails(budget, details) {
  const money = (v) => formatMoney(v, budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY); // the book currency, never a fixed $
  const labels = { name: "Name", total: "Budget total", profile: "Profile", period: "Period", startDate: "Start date", endDate: "End date" };
  const before = Object.fromEntries(Object.keys(labels).filter(key=>budget[key]!==undefined).map((key) => [key, budget[key]]));
  const after = Object.fromEntries(Object.keys(labels).map((key) => [key, Object.hasOwn(details, key) ? details[key] : budget[key]]).filter(([,value])=>value!==undefined));
  const changed = Object.keys(labels).filter((key) => before[key] !== after[key]);
  if (budget.created && !changed.length) return budget;
  const value = (key, data) => key === "total" ? money(data[key]) : data[key];
  const next = {
    ...budget,
    ...(budget.created && changed.includes("period") && !budget.startDate && /^\d{4}-(0[1-9]|1[0-2])$/.test(budget.period) ? periodRange(budget.period) : {}),
    ...after,
    ...(budget.created && changed.includes("period") ? {periodId: periodId(budget)} : {}),
    budgetSet: true,
    categories: !budget.created && budget.profile !== details.profile
      ? blankBudget(details.profile).categories : budget.categories,
    created: true,
    events: [...budget.events, {
      text: budget.created
        ? `Updated budget details: ${changed.map((key) => `${labels[key]}: ${value(key, before)} → ${value(key, after)}`).join("; ")}`
        : "Created and confirmed budget",
      at: new Date().toISOString(),
      before,
      after,
    }],
  };
  return validateBudget(next);
}
export function editIdAlignment(budget, idAlignment) {
  if (!validateIdAlignment(idAlignment)) throw new Error("Use only letters, numbers, hyphens or underscores in ID prefixes, with padding from 2 to 8.");
  const nextAlignment=normalizeIdAlignment(idAlignment);
  const before=budget.idAlignment?normalizeIdAlignment(budget.idAlignment):undefined;
  if(JSON.stringify(before)===JSON.stringify(nextAlignment))return budget;
  const next={
    ...budget,
    idAlignment:nextAlignment,
    events:[...budget.events,{
      text:`Updated entry ID alignment. Existing IDs stay unchanged; new entries use the updated pattern.`,
      at:new Date().toISOString(),
      before:before??null,
      after:nextAlignment,
    }],
  };
  return validateBudget(next);
}

export function editCategory(budget, id, patch) {
  const before = budget.categories.find((c) => c.id === id);
  if (!before) return budget;
  const changes = Object.entries(patch).filter(
    ([key, value]) => before[key] !== value,
  );
  if (!changes.length) return budget;
  const after = { ...before, ...patch };
  const text = `${before.name}: ${changes.map(([key, value]) => `${key} ${JSON.stringify(before[key])} → ${JSON.stringify(value)}`).join(", ")}`;
  return {
    ...budget,
    categories: budget.categories.map((c) => (c.id === id ? after : c)),
    events: [
      ...budget.events,
      { text, at: new Date().toISOString(), before, after },
    ],
  };
}
export function reportText(budget, plan) {
  const money = (v) => formatMoney(v, budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY); // the book currency, never a fixed $
  const t = totals(budget);
  const overage = overBudgetDisplay(budget.budgetSet === false ? null : budget.total, t.left);
  const roomLeft = budget.budgetSet === false
    ? "Set a budget before using left to spend."
    : overage
      ? `${overage.label} ${overage.amount} after those commitments.`
      : `That leaves ${money(t.left)} available after those commitments.`;
  const origin=carryoverStatus(budget);
  const custom=reportCustomization(budget, plan);
  const customSection = custom.length ? "\n\n## Custom IDs and colors\n" + custom.map(({ label, code, color }) =>
    `- ${label}: ${[code && `Custom ID: ${code}`, color && `Color: ${color}`].filter(Boolean).join(" · ")}`).join("\n") : "";
  const repeats=budget.expenses.filter(e=>e.repeatId).map(e=>{const r=repeatTiming(budget,e);return r?`- ${e.description}: ${money(e.amount)} · ${e.status} · ${e.date}. Repeats ${r.frequency}. Amount starts ${r.startDate}; next bill ${r.nextDate??'No further bills'}; ends ${r.endDate??'No end date'}.`:'';}).filter(Boolean);
  const income=incomeTotals(budget),balance=balanceProfile(budget);
  const incomeSection=income.count?`\n\n## Income and balance\nReceived income is ${money(income.received)}; expected income is ${money(income.expected)}. Cash position is ${money(balance.cashPosition)} after paid spending. Projected position is ${money(balance.projectedPosition)} after expected income, commitments and planned spending. Cash and projected position are separate from approved budget room.`:'';
  return `# ${budget.name}\n${budget.period}${budget.startDate ? ` · ${budget.startDate} — ${budget.endDate}` : ''}\n\n${budget.budgetSet===false?'This period’s approved budget and allocations are not set.':`Our approved budget is ${money(budget.total)}. We've allocated ${money(t.plan)} by category.`}\n\nWe've paid ${money(t.spent)}, with ${money(t.committed)} still to pay. ${roomLeft}\n\n## By category\n${budget.categories
    .map((c) => {
      const s = totals(budget, c.id);
      const overage = categoryOverage(budget, c.id);
      const categoryBalance = overage > 0 ? `over by ${money(overage)}` : `${budget.budgetSet===false?'not set':money(s.left)} left`;
      return `- ${c.name}: ${budget.budgetSet===false?'not set':money(c.amount)} allocated, ${money(s.spent)} paid, ${money(s.committed)} still to pay, ${categoryBalance}.`;
    })
    .join(
      "\n",
    )}${customSection}${origin?`\n\n## Budget carryover\nApproved Budget includes ${money(origin.amount)} carryover from ${budgetMonth(origin.source)}. This is a budget adjustment, not income or spending.${origin.changed?' The previous month changed — review carryover; approved amounts stay unchanged.':''}`:''}${repeats.length?`\n\n## Repeating entries\n${repeats.join('\n')}`:''}${incomeSection}\n\n## Entry notes\n${budget.expenses.filter(e=>e.notes).map(e=>`### ${e.description}\n${e.notes}`).join('\n\n') || 'No entry notes yet.'}\n\n## Notes\n${budget.notes || "No notes yet."}\n\nLeft = budget − paid − still to pay. Planned entries are ideas, not payments.\n`;
}
export function csvText(budget, plan) {
  const cell = (v) => {
    // Calculated amounts are numbers, not user-authored formula text.
    const value = typeof v === "number" ? String(v) : safeSpreadsheetText(String(v));
    return `"${value.replaceAll('"', '""')}"`;
  };
  return [
    [
      "Category",
      `Allocation ${budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY}`,
      `Paid ${budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY}`,
      `Open commitments ${budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY}`,
      `Available ${budget.bookCurrency ?? DEFAULT_BOOK_CURRENCY}`,
      "Owner / vendor",
      "Finance code",
      ...(plan === "Pro" ? ["Custom ID", "Color"] : []),
    ],
    ...budget.categories.map((c) => {
      const t = totals(budget, c.id);
      // Spreadsheet imports otherwise turn a text finance code like 001230
      // into 1230. A text prefix preserves it without exporting a formula.
      const code = /^0\d/.test(c.glCode) ? `'${c.glCode}` : c.glCode;
      const custom = exportCustomization(budget, parentId(c.id), plan);
      const customCode = custom?.code ?? "";
      return [c.name, budget.budgetSet===false?'Not set':c.amount, t.spent, t.committed, budget.budgetSet===false?'Not set':t.left, c.owner, code,
        ...(plan === "Pro" ? [/^0\d/.test(customCode) ? `'${customCode}` : customCode, custom?.color ?? ""] : [])];
    }),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}
