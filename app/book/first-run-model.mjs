// Pure first-run helpers. Keep this module free of React and storage writes.
import { blankBudget, localDate, round } from "./model.mjs";
import { periodRange } from "./repeat-model.mjs";

export const FIRST_RUN_AMOUNT_MIN = 0.01;
export const FIRST_RUN_AMOUNT_MAX = 1_000_000_000;
export const FIRST_RUN_AMOUNT_ERROR = "Enter an amount from 0.01 to 1,000,000,000.";
export const FIRST_RUN_CURRENCIES = ["USD", "SGD"];

const SHARES = {
  Household: [0.4, 0.25, 0.15, 0.1, 0.1],
  "Just me": [0.45, 0.25, 0.1, 0.12, 0.08],
  Team: [0.35, 0.25, 0.15, 0.15, 0.1],
};

export function parseFirstRunAmount(raw) {
  if (raw === null || raw === undefined) return { ok: false, error: FIRST_RUN_AMOUNT_ERROR };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < FIRST_RUN_AMOUNT_MIN || raw > FIRST_RUN_AMOUNT_MAX) {
      return { ok: false, error: FIRST_RUN_AMOUNT_ERROR };
    }
    return { ok: true, amount: raw };
  }
  const text = String(raw).trim();
  if (!text) return { ok: false, error: FIRST_RUN_AMOUNT_ERROR };
  const value = Number(text);
  if (!Number.isFinite(value) || value < FIRST_RUN_AMOUNT_MIN || value > FIRST_RUN_AMOUNT_MAX) {
    return { ok: false, error: FIRST_RUN_AMOUNT_ERROR };
  }
  return { ok: true, amount: value };
}

export function defaultFirstRunCurrency(locale) {
  return typeof locale === "string" && locale.toLowerCase().startsWith("en-sg") ? "SGD" : "USD";
}

export function firstRunMonthLabel(today = localDate()) {
  const month = String(today).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

export function firstRunQuestion(today = localDate()) {
  const label = firstRunMonthLabel(today);
  return label ? `What's your budget for ${label}?` : "What's your budget for this month?";
}

export function createFirstRunProject({
  amount,
  currency = "USD",
  today = localDate(),
  profile = "Household",
} = {}) {
  const parsed = parseFirstRunAmount(amount);
  if (!parsed.ok) throw new Error(parsed.error);
  const month = String(today).slice(0, 7);
  const range = periodRange(month);
  const total = round(parsed.amount);
  const project = blankBudget(profile);
  const shares = SHARES[profile] ?? SHARES.Household;
  let allocated = 0;
  const categories = project.categories.map((category, index) => {
    const last = index === project.categories.length - 1;
    const value = last ? round(total - allocated) : round(total * (shares[index] ?? 0));
    allocated = round(allocated + value);
    return { ...category, amount: value };
  });
  const monthName = new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return {
    bookName: "My book",
    project: {
      ...project,
      name: monthName,
      total,
      period: month,
      ...range,
      created: true,
      budgetSet: true,
      periodConfirmed: true,
      currency: FIRST_RUN_CURRENCIES.includes(currency) ? currency : "USD",
      categories,
    },
  };
}
