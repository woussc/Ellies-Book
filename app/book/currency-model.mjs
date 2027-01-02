// Pure currency helpers for the fixed bookCurrency and foreign-currency entries
// (docs/design/build3-contract.md §0.1 and §1.6). No DOM, no storage.
import { BOOK_CURRENCIES, DEFAULT_BOOK_CURRENCY, isBookCurrency } from "./money-types.mjs";

const CODE = /^[A-Z]{3}$/;
const MAX_AMOUNT = 1e9;

export const validCurrencyCode = (code) => typeof code === "string" && CODE.test(code);

/** The book's currency, falling back to USD only when none is stored. Never rewrites a stored value. */
export function resolveBookCurrency(value) {
  return value === undefined ? DEFAULT_BOOK_CURRENCY : value;
}

export function validateBookCurrency(value) {
  if (!isBookCurrency(value))
    throw new Error(`Choose a book currency: ${BOOK_CURRENCIES.join(", ")}.`);
  return value;
}

/** Decimal places shown and stored for a currency. JPY has none. */
export function currencyDecimals(currency) {
  return currency === "JPY" ? 0 : 2;
}

export function roundMoney(value, currency = DEFAULT_BOOK_CURRENCY) {
  const factor = 10 ** currencyDecimals(currency);
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

/** True when value has no more decimals than the currency allows. */
export function isWholeMinorUnits(value, currency = DEFAULT_BOOK_CURRENCY) {
  return typeof value === "number" && Number.isFinite(value) &&
    Math.abs(value - roundMoney(value, currency)) <= Math.max(1e-9, Math.abs(value) * Number.EPSILON * 4);
}

export function formatMoney(value, currency = DEFAULT_BOOK_CURRENCY) {
  const digits = currencyDecimals(currency);
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
}

/** Rough rate from an actual charge: bookCurrency per 1 unit of the original currency. */
export function rateFromCharge(originalAmount, chargedAmount) {
  if (!(originalAmount > 0) || !(chargedAmount > 0) || !Number.isFinite(originalAmount) || !Number.isFinite(chargedAmount))
    return null;
  return Math.round((chargedAmount / originalAmount) * 1e6) / 1e6;
}

/** Estimated amount in the book currency from a foreign amount and a rough rate. */
export function estimateBookAmount(originalAmount, roughRate, bookCurrency = DEFAULT_BOOK_CURRENCY) {
  if (!(originalAmount > 0) || !(roughRate > 0)) return null;
  return roundMoney(originalAmount * roughRate, bookCurrency);
}

/**
 * Pick the rate for a new foreign entry. A typed rate wins. Otherwise use the most recent
 * charged entry (by date, then array order) in the same original currency.
 * Returns null when neither exists, so the caller asks the person.
 */
export function pickRoughRate(entries, originalCurrency, typedRate) {
  if (typedRate !== undefined && typedRate !== null) {
    return typedRate > 0 && Number.isFinite(typedRate) ? { roughRate: typedRate, roughRateSource: "typed" } : null;
  }
  let best = null;
  for (const entry of entries ?? []) {
    if (entry?.originalCurrency !== originalCurrency) continue;
    const rate = rateFromCharge(entry.originalAmount, entry.chargedAmount);
    if (rate === null) continue;
    if (!best || String(entry.date) >= best.date) best = { date: String(entry.date), rate };
  }
  return best ? { roughRate: best.rate, roughRateSource: "last_charge" } : null;
}

/**
 * Rate for a new foreign entry in a book (contract §1.6). No online lookup.
 * 1. The newest entry in that currency with a `chargedAmount` gives `chargedAmount / originalAmount`
 *    (source "last_charge"). Newest means latest date, then latest position.
 * 2. Otherwise the typed rate (source "typed").
 * 3. Otherwise this throws, so the caller asks the person for a rate.
 */
export function resolveRoughRate(book, originalCurrency, typedRate) {
  if (!validCurrencyCode(originalCurrency)) throw new Error("Choose a currency code such as EUR.");
  let best = null;
  for (const entry of [...(book?.expenses ?? []), ...(book?.incomeEntries ?? [])]) {
    if (entry?.originalCurrency !== originalCurrency) continue;
    const rate = rateFromCharge(entry.originalAmount, entry.chargedAmount);
    if (rate === null) continue;
    if (!best || String(entry.date) >= best.date) best = { date: String(entry.date), rate };
  }
  if (best) return { rate: best.rate, source: "last_charge" };
  if (typedRate !== undefined && typedRate !== null) {
    if (typeof typedRate === "number" && Number.isFinite(typedRate) && typedRate > 0) return { rate: typedRate, source: "typed" };
    throw new Error("Enter a rate above zero.");
  }
  throw new Error(`Enter a rough rate for ${originalCurrency}. There is no earlier charge in that currency to borrow one from.`);
}

/**
 * The foreign-currency fields and book-currency `amount` for an entry paid in another currency.
 * amount = chargedAmount when the card charge is known, else round(originalAmount x roughRate).
 * Returns `{ amount, fields }`, where `fields` holds only the keys that belong on the entry.
 */
export function foreignAmount(book, { originalAmount, originalCurrency, chargedAmount, roughRate }) {
  const bookCurrency = resolveBookCurrency(book?.bookCurrency);
  if (originalCurrency === bookCurrency) throw new Error("This is already in the book currency, so leave the foreign fields out.");
  if (typeof originalAmount !== "number" || !(originalAmount > 0) || !isWholeMinorUnits(originalAmount, originalCurrency))
    throw new Error("Enter the amount you paid in the original currency.");
  if (chargedAmount !== undefined && chargedAmount !== null) {
    if (typeof chargedAmount !== "number" || !(chargedAmount > 0) || !isWholeMinorUnits(chargedAmount, bookCurrency))
      throw new Error(`Enter the charged amount in ${bookCurrency}.`);
    return { amount: chargedAmount, fields: { originalAmount, originalCurrency, chargedAmount } };
  }
  const { rate, source } = resolveRoughRate(book, originalCurrency, roughRate);
  return {
    amount: roundMoney(originalAmount * rate, bookCurrency),
    fields: { originalAmount, originalCurrency, roughRate: rate, roughRateSource: source },
  };
}

const FOREIGN_KEYS = ["originalAmount", "originalCurrency", "chargedAmount", "roughRate", "roughRateSource"];

/** Remove all foreign-currency fields. Use when an entry is switched back to the book currency. */
export function stripForeign(entry) {
  const copy = { ...entry };
  for (const key of FOREIGN_KEYS) delete copy[key];
  return copy;
}

/**
 * Check the foreign-currency fields on an entry (§1.6).
 * All are absent for entries in the book currency. When present, originalCurrency differs from
 * the book currency, originalAmount is positive, and at least one of chargedAmount or roughRate
 * says how `amount` was reached.
 */
export function validForeignFields(entry, bookCurrency = DEFAULT_BOOK_CURRENCY) {
  const present = FOREIGN_KEYS.filter((key) => entry?.[key] !== undefined);
  if (!present.length) return true;
  const positive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT;
  if (!validCurrencyCode(entry.originalCurrency) || entry.originalCurrency === bookCurrency) return false;
  if (!positive(entry.originalAmount) || !isWholeMinorUnits(entry.originalAmount, entry.originalCurrency)) return false;
  if (entry.chargedAmount === undefined && entry.roughRate === undefined) return false;
  if (entry.chargedAmount !== undefined && (!positive(entry.chargedAmount) || !isWholeMinorUnits(entry.chargedAmount, bookCurrency))) return false;
  if (entry.roughRate !== undefined && (typeof entry.roughRate !== "number" || !Number.isFinite(entry.roughRate) || !(entry.roughRate > 0))) return false;
  if (entry.roughRateSource !== undefined && !["last_charge", "typed"].includes(entry.roughRateSource)) return false;
  if (entry.roughRate !== undefined && entry.roughRateSource === undefined) return false;
  return true;
}
