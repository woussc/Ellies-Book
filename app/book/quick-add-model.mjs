// Till-first spend capture. Paid only; the full Entries form keeps Planned and Committed.
import { localDate, money, removeExpense, round, totals } from "./model.mjs";
import { saveRepeatingEntry } from "./repeat-model.mjs";

const MAX_WHOLE = 9;

export function keypadPush(raw, key) {
  const current = typeof raw === "string" ? raw : "";
  if (key === "backspace") return current.slice(0, -1);
  if (key === ".") return current.includes(".") ? current : `${current || "0"}.`;
  if (!/^[0-9]$/.test(key)) return current;
  const base = current === "0" ? "" : current;
  const next = base + key;
  const [whole, frac] = next.split(".");
  if (whole.length > MAX_WHOLE) return current;
  if (frac !== undefined && frac.length > 2) return current;
  const amount = Number(next.endsWith(".") ? next.slice(0, -1) : next);
  if (!Number.isFinite(amount) || amount > 1e9) return current;
  return next;
}

export function keypadAmount(raw) {
  if (!raw || raw === ".") return 0;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return round(amount);
}

export function keypadDisplay(raw) {
  if (!raw || raw === ".") return "0.00";
  if (raw.endsWith(".")) return `${raw.slice(0, -1) || "0"}.`;
  const [whole, frac] = raw.split(".");
  if (frac === undefined) return `${whole}.00`;
  return `${whole || "0"}.${(frac + "00").slice(0, 2)}`;
}

export function quickAddCanSave(amount) {
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0 && amount <= 1e9;
}

export function quickAddSaveLabel(amount, categoryName) {
  const name = categoryName?.trim() || "a category";
  return `Save ${money(round(Number(amount) || 0))} to ${name}`;
}

export function quickAddDescription(label, categoryName) {
  const text = String(label ?? "").trim().replace(/\s+/g, " ");
  if (!text) {
    const fallback = String(categoryName ?? "").trim();
    if (!fallback) throw new Error("Choose a category.");
    return fallback;
  }
  if (text.length > 100) throw new Error("Keep what it’s for to 100 characters.");
  return text;
}

export function quickAddDate(budget, today = localDate()) {
  if (budget.startDate && today < budget.startDate) return budget.startDate;
  if (budget.endDate && today > budget.endDate) return budget.endDate;
  return today;
}

export function quickAddSelection(budget, presetId) {
  const categories = budget.categories ?? [];
  const counts = new Map();
  for (const entry of budget.expenses ?? []) {
    counts.set(entry.categoryId, (counts.get(entry.categoryId) ?? 0) + 1);
  }
  const last = [...(budget.expenses ?? [])].reverse().find((entry) => categories.some((category) => category.id === entry.categoryId));
  const preset = categories.find((category) => category.id === presetId);
  const lastCategory = last ? categories.find((category) => category.id === last.categoryId) : undefined;
  const lead = preset ?? lastCategory ?? categories[0];
  const ranked = [...categories].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const chips = [];
  if (lead) chips.push(lead);
  for (const category of ranked) {
    if (!chips.some((chip) => chip.id === category.id)) chips.push(category);
  }
  return { chips, selectedId: lead?.id ?? "" };
}

export function applyQuickAdd(budget, input) {
  const amount = round(input.amount);
  if (!quickAddCanSave(amount)) throw new Error("Enter an amount between $0.01 and $1,000,000,000.");
  const category = budget.categories.find((item) => item.id === input.categoryId);
  if (!category) throw new Error("Choose a category.");
  const description = quickAddDescription(input.label, category.name);
  const date = input.date ?? quickAddDate(budget);
  const entry = {
    id: input.id ?? crypto.randomUUID(),
    categoryId: category.id,
    description,
    amount,
    status: "paid",
    date,
    history: ["paid"],
  };
  return saveRepeatingEntry(budget, entry, { frequency: "none", startDate: date });
}

export function undoQuickAdd(budget, id) {
  if (!budget.expenses.some((entry) => entry.id === id)) return budget;
  return removeExpense(budget, id);
}

export function leftToSpendDelta(before, after) {
  return round(totals(after).left - totals(before).left);
}
