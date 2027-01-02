import test from "node:test";
import assert from "node:assert/strict";
import {
  currencyDecimals, estimateBookAmount, formatMoney, isWholeMinorUnits, pickRoughRate, rateFromCharge,
  resolveBookCurrency, roundMoney, stripForeign, validForeignFields, validateBookCurrency,
} from "../app/book/currency-model.mjs";
import { BOOK_CURRENCIES, DEFAULT_BOOK_CURRENCY } from "../app/book/money-types.mjs";

test("USD is the default and a stored currency is never rewritten", () => {
  assert.equal(DEFAULT_BOOK_CURRENCY, "USD");
  assert.equal(resolveBookCurrency(undefined), "USD");
  assert.equal(resolveBookCurrency("SGD"), "SGD");
  for (const code of BOOK_CURRENCIES) assert.equal(validateBookCurrency(code), code);
  assert.throws(() => validateBookCurrency("XYZ"), /Choose a book currency/);
  assert.throws(() => validateBookCurrency("usd"), /Choose a book currency/);
});

test("JPY has no decimals and other majors have two", () => {
  assert.equal(currencyDecimals("JPY"), 0);
  assert.equal(currencyDecimals("SGD"), 2);
  assert.equal(roundMoney(10.005, "USD"), 10.01);
  assert.equal(roundMoney(1234.5, "JPY"), 1235);
  assert.equal(isWholeMinorUnits(12.34, "USD"), true);
  assert.equal(isWholeMinorUnits(12.345, "USD"), false);
  assert.equal(isWholeMinorUnits(12.5, "JPY"), false);
  assert.equal(formatMoney(12, "USD"), "$12.00");
  assert.equal(formatMoney(1200, "JPY"), "¥1,200");
});

test("rough rate comes from a charge and estimates round to the book currency", () => {
  assert.equal(rateFromCharge(100, 135), 1.35);
  assert.equal(rateFromCharge(0, 135), null);
  assert.equal(estimateBookAmount(50, 1.35, "USD"), 67.5);
  assert.equal(estimateBookAmount(1000, 0.0091, "JPY"), 9);
  assert.equal(estimateBookAmount(50, 0), null);
});

test("a typed rate wins, otherwise the newest charge in that currency is used", () => {
  const entries = [
    { date: "2026-11-01", originalCurrency: "EUR", originalAmount: 10, chargedAmount: 11 },
    { date: "2026-11-09", originalCurrency: "EUR", originalAmount: 10, chargedAmount: 12 },
    { date: "2026-11-20", originalCurrency: "GBP", originalAmount: 10, chargedAmount: 13 },
    { date: "2026-11-25", originalCurrency: "EUR", originalAmount: 10 },
  ];
  assert.deepEqual(pickRoughRate(entries, "EUR", 1.5), { roughRate: 1.5, roughRateSource: "typed" });
  assert.deepEqual(pickRoughRate(entries, "EUR"), { roughRate: 1.2, roughRateSource: "last_charge" });
  assert.equal(pickRoughRate(entries, "JPY"), null);
  assert.equal(pickRoughRate(entries, "EUR", -1), null);
});

test("foreign fields are all absent for book-currency entries and consistent otherwise", () => {
  assert.equal(validForeignFields({}, "USD"), true);
  const ok = { originalAmount: 100, originalCurrency: "EUR", chargedAmount: 108.5 };
  assert.equal(validForeignFields(ok, "USD"), true);
  assert.equal(validForeignFields({ ...ok, originalCurrency: "USD" }, "USD"), false);
  assert.equal(validForeignFields({ ...ok, originalCurrency: "eur" }, "USD"), false);
  assert.equal(validForeignFields({ originalAmount: 100, originalCurrency: "EUR" }, "USD"), false);
  assert.equal(validForeignFields({ chargedAmount: 5 }, "USD"), false);
  assert.equal(validForeignFields({ originalAmount: 100, originalCurrency: "EUR", roughRate: 1.1 }, "USD"), false);
  assert.equal(validForeignFields({ originalAmount: 100, originalCurrency: "EUR", roughRate: 1.1, roughRateSource: "typed" }, "USD"), true);
  assert.equal(validForeignFields({ ...ok, chargedAmount: 108.555 }, "USD"), false);
  assert.deepEqual(stripForeign({ id: "a", ...ok }), { id: "a" });
});
