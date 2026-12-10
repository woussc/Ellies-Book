// UI/storage adapter. Financial lineage and headroom belong to the canonical engine.
import {validateRepeatData,repeatTiming,validRepeatDate,periodRange} from './repeat-model.mjs';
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
import { parentId } from "./folio-model.mjs";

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
export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "SGD", "NZD"];
const currencyNames = {
  USD: "US dollar", EUR: "Euro", GBP: "British pound", CAD: "Canadian dollar",
  AUD: "Australian dollar", SGD: "Singapore dollar", NZD: "New Zealand dollar",
};
export function currencyLabel(code) {
  return currencyNames[code] ? `${code} — ${currencyNames[code]}` : code;
}
export function budgetCurrency(budget) {
  return CURRENCIES.includes(budget?.currency) ? budget.currency : "USD";
}
const EURO_REGIONS = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"]);
export function localeCurrency(language = "en-US") {
  let region = "";
  try { region = new Intl.Locale(String(language)).region || ""; } catch { region = ""; }
  const mapped = { US: "USD", SG: "SGD", GB: "GBP", AU: "AUD", CA: "CAD", NZ: "NZD" }[region];
  const code = mapped || (EURO_REGIONS.has(region) ? "EUR" : "USD");
  return CURRENCIES.includes(code) ? code : "USD";
}
export function currencyMark(code = "USD") {
  const safe = CURRENCIES.includes(code) ? code : "USD";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: safe }).formatToParts(0).find((part) => part.type === "currency")?.value || safe;
}
export function monthAmount(value) {
  const amount = round(value);
  if (!Number.isFinite(amount) || amount < 0.01 || amount > 1e9) return null;
  return amount;
}
export function moneyDigits(amount) {
  return money(Math.abs(Number(amount) || 0)).replace(/[^\d.,]/g, "").length;
}
export function uniqueName(base, taken = []) {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}
export function monthPeriod(date = new Date()) {
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  return { period: month, ...periodRange(month) };
}
export function compactPeriodLabel(budget, today = new Date()) {
  const start = budget?.startDate, end = budget?.endDate;
  const named = (iso) => {
    const label = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
    const year = iso.slice(0, 4);
    return String(today.getFullYear()) === year ? label : `${label} ${year}`;
  };
  if (start && end && /^\d{4}-\d{2}/.test(start)) {
    try {
      const range = periodRange(start.slice(0, 7));
      if (start === range.startDate && end === range.endDate) return named(start);
    } catch { /* A custom range keeps both dates. */ }
    return `${displayDate(start)} – ${displayDate(end)}`;
  }
  if (/^\d{4}-\d{2}$/.test(budget?.period || "")) return named(budget.period + "-01");
  return budget?.period || "";
}
export function daysRemaining(endDate, today = localDate()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate || "") || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const ms = Date.parse(endDate + "T00:00:00Z") - Date.parse(today + "T00:00:00Z");
  return Number.isFinite(ms) ? Math.round(ms / 86400000) + 1 : null;
}
export function insidePeriod(budget, today = localDate()) {
  const start = budget?.startDate, end = budget?.endDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "") || !/^\d{4}-\d{2}-\d{2}$/.test(end || "") || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  return today >= start && today <= end;
}
function monthSpan(period) {
  if (!period || period.startDate !== period.endDate) return null;
  const month = /^\d{4}-\d{2}$/.test(period.period) ? period.period : /^\d{4}-\d{2}$/.test(period.periodId || "") ? period.periodId : "";
  if (!month || !/^\d{4}-\d{2}-\d{2}$/.test(period.startDate || "")) return null;
  let range;
  try { range = periodRange(month); } catch { return null; }
  if (period.startDate < range.startDate || period.startDate > range.endDate) return null;
  return range;
}
function rangesOverlap(a, b) {
  return !!(a?.startDate && a?.endDate && b?.startDate && b?.endDate && a.startDate <= b.endDate && a.endDate >= b.startDate);
}
// A month budget used to save today as both dates. Open that to the real month.
// A chosen range, an undated book, and anything that would overlap another
// period stays as it was saved.
export function migrateBudgetDates(budget) {
  if (!budget || typeof budget !== "object" || Array.isArray(budget)) return budget;
  const periods = Array.isArray(budget.periods) ? budget.periods : null;
  const others = periods ?? [];
  let changed = false;
  const expand = (period, peers) => {
    const range = monthSpan(period);
    if (!range) return period;
    const next = { ...period, startDate: range.startDate, endDate: range.endDate };
    if (peers.some((peer) => rangesOverlap(next, peer))) return period;
    changed = true;
    return next;
  };
  const nextBudget = expand(budget, others);
  if (!periods) return changed ? nextBudget : budget;
  const nextPeriods = periods.map((period, index) => expand(period, [nextBudget, ...others.filter((_, i) => i !== index)]));
  return changed ? { ...nextBudget, periods: nextPeriods } : budget;
}
const STARTER_WEIGHTS = {
  Household: [40, 25, 15, 10, 10],
  "Just me": [45, 25, 10, 12, 8],
  Team: [35, 25, 15, 15, 10],
};
export function starterAllocations(total, profile = "Household") {
  const names = profiles[profile];
  const weights = STARTER_WEIGHTS[profile];
  if (!names || !weights || names.length !== weights.length) throw new Error("Choose a starter set.");
  const cents = Math.round(Number(total) * 100);
  let used = 0;
  return names.map((name, i) => {
    const share = i === names.length - 1 ? cents - used : Math.floor((cents * weights[i]) / 100);
    used += share;
    return { name, amount: share / 100 };
  });
}
export function firstRunProject({ total, currency = "USD", profile = "Household", name, date = new Date() } = {}) {
  const month = monthPeriod(date);
  const label = compactPeriodLabel(month, date);
  const amount = round(total);
  const base = blankBudget(profile);
  const allocations = starterAllocations(amount, profile);
  const code = CURRENCIES.includes(currency) ? currency : "USD";
  return {
    bookName: "My book",
    project: {
      ...base,
      name: (name && String(name).trim()) || label || "This month",
      total: amount,
      currency: code,
      period: month.period,
      startDate: month.startDate,
      endDate: month.endDate,
      created: true,
      categories: base.categories.map((category, i) => ({
        ...category,
        name: allocations[i].name,
        amount: allocations[i].amount,
      })),
    },
  };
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
    const b = key.endsWith(".md") ? parseBook(raw) : migrateBudgetDates(JSON.parse(raw));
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
      "Could not read this book format. Keep a backup and restore a Fenu .md file.",
    );
  const budget = migrateBudgetDates({ ...JSON.parse(match[1]), notes: match[2] });
  validateBudget(budget);
  return budget;
}

export function validateBudget(b) {
  const text = (v) => typeof v === "string";
  const amount = (v) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e9;
  const object = (v) => v && typeof v === "object" && !Array.isArray(v);
  const unique = (rows) => new Set(rows.map((r) => r.id)).size === rows.length;
  const states = ["planned", "committed", "paid"];
  const validDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  if ((b?.startDate !== undefined || b?.endDate !== undefined) &&
      (!validDate(b.startDate) || !validDate(b.endDate) || b.startDate > b.endDate))
    throw new Error("Choose a valid start and end date. End must not precede start.");
  if (b?.currency !== undefined && !CURRENCIES.includes(b.currency))
    throw new Error("Choose a supported currency.");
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
  if (b.customization !== undefined) validateCustomization(b.customization);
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
      if(f.layouts&&Object.values(f.layouts).some(rects=>rects.some(r=>r.heightEdited!==undefined&&typeof r.heightEdited!=='boolean')))throw new Error('Could not read the Folio height preference in this backup.');
      if(f.displays!==undefined&&(!object(f.displays)||!Object.entries(f.displays).every(([key,choices])=>['phone','web'].includes(key)&&object(choices)&&Object.keys(choices).length<=2000&&Object.values(choices).every(choice=>['values','allocation','split','ring','comparison','history'].includes(choice)))))throw new Error('Could not read the Folio display preferences in this backup.');
    }
  }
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
        categoryIds.has(e.categoryId) &&
        states.includes(e.status) &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        Array.isArray(e.history) &&
        e.history.length > 0 &&
        e.history.at(-1) === e.status &&
        e.history.every(
          (s, i) =>
            states.includes(s) &&
            (i === 0 || states.indexOf(s) > states.indexOf(e.history[i - 1])),
        ),
    ) ||
    !unique(b.expenses)
  ) {
    throw new Error("Could not read the spending history in this backup.");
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
export const money = (v, currency = "USD") =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: CURRENCIES.includes(currency) ? currency : "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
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
    categories: profiles[profile].map((name, i) => ({
      id: `category-${i}`,
      name,
      amount: 0,
      owner: "",
      glCode: "",
    })),
    expenses: [],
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
  const expenses = budget.expenses.filter(
    (e) => !categoryId || e.categoryId === categoryId,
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
export function advanceExpense(budget, id) {
  const before = budget.expenses.find(e => e.id === id);
  if (!before || before.status === 'paid') return budget;
  const after = {...before, status: before.status === 'planned' ? 'committed' : 'paid', history: [...before.history, before.status === 'planned' ? 'committed' : 'paid']};
  return {
    ...budget,
    expenses: budget.expenses.map(e => e.id === id ? after : e),
    events: [...budget.events, {text: `Entry saved as ${after.status[0].toUpperCase()+after.status.slice(1)} · ${after.description}`, at: new Date().toISOString(), before, after}],
  };
}
// Corrections replace the current financial projection, not the audit record.
// In particular, correcting Paid back to Committed must not leave an Actual
// in the active lineage. The complete prior lineage remains in event.before.
export function editExpense(budget, id, patch) {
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
    throw new Error("Enter an amount between $0.01 and $1,000,000,000.");
  after.amount = round(after.amount);
  const changed = Object.keys(labels).filter((key) => before[key] !== after[key]);
  if (!changed.length) return budget;
  const states = ["planned", "committed", "paid"];
  if (before.status !== after.status) {
    after.history = [...before.history.filter((s) => states.indexOf(s) < states.indexOf(after.status)), after.status];
  }
  const value = (key, entry) => key === "amount" ? money(entry[key], budgetCurrency(budget))
    : key === "categoryId" ? budget.categories.find((c) => c.id === entry[key])?.name ?? entry[key]
    : entry[key];
  const next = {
    ...budget,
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
  const before = budget.expenses.find((e) => e.id === id);
  if (!before) return budget;
  const category = budget.categories.find((c) => c.id === before.categoryId)?.name;
  return {
    ...budget,
    ...(before.repeatId?{repeatRules:budget.repeatRules.map(r=>r.id===before.repeatId?{...r,skipped:[...new Set([...(r.skipped??[]),before.occurrenceDate])]}:r)}:{}),
    expenses: budget.expenses.filter((e) => e.id !== id),
    events: [...budget.events, {
      text: `Removed ${before.description} · ${money(before.amount, budgetCurrency(budget))} · ${before.status} · ${category} · ${before.date}. Kept in the audit trail, excluded from totals.`,
      at: new Date().toISOString(),
      before,
      after: null,
    }],
  };
}
export function editBudgetDetails(budget, details) {
  const labels = { name: "Name", total: "Budget total", profile: "Profile", period: "Period", startDate: "Start date", endDate: "End date" };
  const before = Object.fromEntries(Object.keys(labels).filter(key=>budget[key]!==undefined).map((key) => [key, budget[key]]));
  const after = Object.fromEntries(Object.keys(labels).map((key) => [key, Object.hasOwn(details, key) ? details[key] : budget[key]]).filter(([,value])=>value!==undefined));
  const changed = Object.keys(labels).filter((key) => before[key] !== after[key]);
  if (budget.created && !changed.length) return budget;
  const value = (key, data) => key === "total" ? money(data[key], budgetCurrency(budget)) : data[key];
  const next = {
    ...budget,
    ...after,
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
  const t = totals(budget);
  const cash = (amount) => money(amount, budgetCurrency(budget));
  const origin=carryoverStatus(budget);
  const custom=reportCustomization(budget, plan);
  const customSection = custom.length ? "\n\n## Custom IDs and colors\n" + custom.map(({ label, code, color }) =>
    `- ${label}: ${[code && `Custom ID: ${code}`, color && `Color: ${color}`].filter(Boolean).join(" · ")}`).join("\n") : "";
  const repeats=budget.expenses.filter(e=>e.repeatId).map(e=>{const r=repeatTiming(budget,e);return r?`- ${e.description}: ${cash(e.amount)} · ${e.status} · ${e.date}. Repeats ${r.frequency}. Amount starts ${r.startDate}; next bill ${r.nextDate??'No further bills'}; ends ${r.endDate??'No end date'}.`:'';}).filter(Boolean);
  return `# ${budget.name}\n${budget.period}${budget.startDate ? ` · ${budget.startDate} — ${budget.endDate}` : ''}\n\n${budget.budgetSet===false?'This period’s approved budget and allocations are not set.':`Our approved budget is ${cash(budget.total)}. We've allocated ${cash(t.plan)} by category.`}\n\nWe've paid ${cash(t.spent)}, with ${cash(t.committed)} still to pay. ${budget.budgetSet===false?'Set a budget before seeing what’s left to spend.':`That leaves ${cash(t.left)} available after those commitments.`}\n\n## By category\n${budget.categories
    .map((c) => {
      const s = totals(budget, c.id);
      return `- ${c.name}: ${budget.budgetSet===false?'not set':cash(c.amount)} allocated, ${cash(s.spent)} paid, ${cash(s.committed)} still to pay, ${budget.budgetSet===false?'not set':cash(s.left)} left.`;
    })
    .join(
      "\n",
    )}${customSection}${origin?`\n\n## Budget carryover\nApproved Budget includes ${cash(origin.amount)} carryover from ${budgetMonth(origin.source)}. This is a budget adjustment, not income or spending.${origin.changed?' The previous month changed — review carryover; approved amounts stay unchanged.':''}`:''}${repeats.length?`\n\n## Repeating entries\n${repeats.join('\n')}`:''}\n\n## Entry notes\n${budget.expenses.filter(e=>e.notes).map(e=>`### ${e.description}\n${e.notes}`).join('\n\n') || 'No entry notes yet.'}\n\n## Notes\n${budget.notes || "No notes yet."}\n\nLeft = budget − paid − still to pay. Planned entries are ideas, not payments.\n`;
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
      `Allocation ${budgetCurrency(budget)}`,
      `Paid ${budgetCurrency(budget)}`,
      `Open commitments ${budgetCurrency(budget)}`,
      `Available ${budgetCurrency(budget)}`,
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
