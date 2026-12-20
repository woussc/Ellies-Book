import { money, totals, type Budget } from "./model.mjs";

export const AI_SNAPSHOT_PROMPT =
  "Give me a plain-language check-in on my pace this week and flag any category trending tight.";
export const AI_SNAPSHOT_PROMPT_FOOTER =
  "Treat the figures above as my private budget snapshot. Do not invent missing numbers.";
export const AI_SNAPSHOT_RECENT_LIMIT = 10;
export const AI_SNAPSHOT_NOTE_LIMIT = 140;
export const AI_SNAPSHOT_CURRENCY = "USD";

export type AiSnapshotOptions = {
  asOf?: string;
  currency?: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeSnapshotNote(value: unknown, limit = AI_SNAPSHOT_NOTE_LIMIT) {
  const cleaned = Array.from(String(value ?? ""), (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 ? " " : char;
  }).join("")
    .replace(/\|/g, "/")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

export function formatSnapshotMoney(amount: number, currency = AI_SNAPSHOT_CURRENCY) {
  const code = /^[A-Z]{3}$/.test(currency) ? currency : AI_SNAPSHOT_CURRENCY;
  if (code === "USD") return money(amount);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function utcDay(iso: string) {
  return Date.parse(`${iso}T00:00:00Z`);
}

function addDays(iso: string, days: number) {
  const date = new Date(utcDay(iso) + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function inclusiveDays(start: string, end: string) {
  return Math.round((utcDay(end) - utcDay(start)) / 86_400_000) + 1;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function periodLine(budget: Budget) {
  const dates = budget.startDate && budget.endDate ? ` · ${budget.startDate} — ${budget.endDate}` : "";
  return `${budget.period}${dates}`;
}

function leftLabel(amount: number | null, format: (value: number) => string) {
  if (amount === null) return "Not set";
  return format(amount);
}

function paceSummary(budget: Budget, asOf: string, spent: number, format: (value: number) => string) {
  const paidThisWeek = budget.expenses
    .filter((entry) => entry.status === "paid" && ISO_DATE.test(entry.date) && entry.date <= asOf && entry.date >= addDays(asOf, -6))
    .reduce((sum, entry) => sum + entry.amount, 0);
  const weekLine = `This week: ${format(paidThisWeek)} paid in the last 7 days.`;
  if (!budget.startDate || !budget.endDate || !ISO_DATE.test(budget.startDate) || !ISO_DATE.test(budget.endDate) || !ISO_DATE.test(asOf)) {
    return [`Period ${budget.period}. Paid ${format(spent)} so far.`, weekLine].join(" ");
  }
  const days = Math.max(1, inclusiveDays(budget.startDate, budget.endDate));
  const elapsed = clamp(inclusiveDays(budget.startDate, asOf < budget.startDate ? budget.startDate : asOf > budget.endDate ? budget.endDate : asOf), asOf < budget.startDate ? 0 : 1, days);
  if (budget.budgetSet === false) {
    return [`Day ${elapsed} of ${days}. Paid ${format(spent)} so far. Set a budget to compare pace.`, weekLine].join(" ");
  }
  const even = budget.total * (elapsed / days);
  const delta = spent - even;
  const pace = Math.abs(delta) < 0.005
    ? "On an even pace."
    : delta > 0
      ? `${format(delta)} faster than an even pace.`
      : `${format(Math.abs(delta))} slower than an even pace.`;
  return [`Day ${elapsed} of ${days}. Paid ${format(spent)} of ${format(budget.total)}. An even pace would be about ${format(even)} by today. ${pace}`, weekLine].join(" ");
}

function categoryRows(budget: Budget, format: (value: number) => string) {
  const unset = budget.budgetSet === false;
  const rows = budget.categories.map((category) => {
    const figures = totals(budget, category.id);
    return {
      name: sanitizeSnapshotNote(category.name, 80) || "Category",
      budget: unset ? null : category.amount,
      spent: figures.spent,
      left: unset ? null : figures.left,
    };
  });
  rows.sort((a, b) => {
    if (a.left !== null && b.left !== null && a.left !== b.left) return a.left - b.left;
    if (b.spent !== a.spent) return b.spent - a.spent;
    return a.name.localeCompare(b.name);
  });
  if (!rows.length) return ["No categories yet."];
  return rows.map((row) =>
    `- ${row.name} — budget ${row.budget === null ? "Not set" : format(row.budget)}, spent ${format(row.spent)}, Left to spend ${leftLabel(row.left, format)}`,
  );
}

function recentPaidSpends(budget: Budget, format: (value: number) => string) {
  const names = new Map(budget.categories.map((category) => [category.id, category.name]));
  const rows = budget.expenses
    .filter((entry) => entry.status === "paid")
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, AI_SNAPSHOT_RECENT_LIMIT);
  if (!rows.length) return ["No paid spends yet."];
  return rows.map((entry) => {
    const category = sanitizeSnapshotNote(names.get(entry.categoryId) ?? "Uncategorised", 80);
    const note = sanitizeSnapshotNote([entry.description, entry.notes].filter(Boolean).join(" · ")) || "No note";
    return `- ${entry.date} · ${category} · ${format(entry.amount)} · ${note}`;
  });
}

/** Pure Markdown snapshot of the active book's current period. No I/O. */
export function buildAiSnapshot(budget: Budget, options: AiSnapshotOptions = {}) {
  const currency = options.currency ?? AI_SNAPSHOT_CURRENCY;
  const format = (value: number) => formatSnapshotMoney(value, currency);
  const asOf = options.asOf && ISO_DATE.test(options.asOf) ? options.asOf : new Date().toISOString().slice(0, 10);
  const figures = totals(budget);
  const unset = budget.budgetSet === false;
  const title = sanitizeSnapshotNote(budget.name, 80) || "Untitled book";
  return [
    `# ${title}`,
    `Currency: ${currency}`,
    `Period: ${periodLine(budget)}`,
    `As of: ${asOf}`,
    "",
    "## Left to spend",
    `Left to spend: ${unset ? "Not set" : format(figures.left)}`,
    `Total budget: ${unset ? "Not set" : format(budget.total)}`,
    `Total spent: ${format(figures.spent)}`,
    `Pace: ${paceSummary(budget, asOf, figures.spent, format)}`,
    "",
    "## Categories",
    "Tightest Left to spend first.",
    ...categoryRows(budget, format),
    "",
    "## Recent paid spends",
    ...recentPaidSpends(budget, format),
    "",
    "---",
    AI_SNAPSHOT_PROMPT,
    AI_SNAPSHOT_PROMPT_FOOTER,
  ].join("\n");
}
