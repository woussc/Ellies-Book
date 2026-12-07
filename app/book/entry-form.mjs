const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ORDER = ["description", "amount", "categoryId", "date", "repeatEnd"];

export function entryFieldErrors(draft = {}, { hasCategory = true } = {}) {
  const errors = {};
  const description = String(draft.description ?? "").trim();
  if (!description) errors.description = "Add a few words for what this is for.";
  else if (description.length > 100) errors.description = "Keep what it’s for to 100 characters.";

  const raw = draft.amount;
  const blank = raw === "" || raw === null || raw === undefined || String(raw).trim() === "";
  const amount = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (blank) errors.amount = "Enter an amount, even a small one.";
  else if (!Number.isFinite(amount) || amount < 0.01 || amount > 1_000_000_000) {
    errors.amount = "Use an amount from $0.01 to $1,000,000,000.";
  }

  if (!hasCategory) errors.categoryId = "Add a category in your plan before logging this.";
  else if (!draft.categoryId) errors.categoryId = "Choose a category for this entry.";

  if (!DATE.test(String(draft.date ?? ""))) errors.date = "Choose the day this entry belongs to.";

  const frequency = draft.repeatFrequency ?? "none";
  const end = draft.repeatEndDate;
  if (frequency !== "none" && end !== "") {
    if (end === undefined || !DATE.test(String(end))) errors.repeatEnd = "Choose the last day this repeat should run.";
    else if (DATE.test(String(draft.date ?? "")) && String(end) < String(draft.date)) {
      errors.repeatEnd = "The last bill needs to fall on or after this entry’s date.";
    }
  }
  return errors;
}

export function firstInvalidEntryField(errors = {}) {
  return ORDER.find((key) => errors[key]) ?? null;
}
