import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  FIRST_RUN_AMOUNT_ERROR,
  createFirstRunProject,
  defaultFirstRunCurrency,
  firstRunQuestion,
  parseFirstRunAmount,
} from "../app/book/first-run-model.mjs";
import { totals } from "../app/book/model.mjs";
import { changeLibrary, emptyLibrary } from "../app/book/library-model.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("first-run amount validation covers the inclusive 0.01 to 1,000,000,000 range", () => {
  for (const raw of [0, -5, "", "   ", "NaN", Number.NaN, 1000000000.01, "1000000000.01", "abc", null, undefined]) {
    const result = parseFirstRunAmount(raw);
    assert.equal(result.ok, false, String(raw));
    assert.equal(result.error, FIRST_RUN_AMOUNT_ERROR);
    assert.equal(result.error, "Enter an amount from 0.01 to 1,000,000,000.");
  }
  for (const raw of [0.01, "0.01", 1000000000, "1000000000", 2400, "12.50"]) {
    const result = parseFirstRunAmount(raw);
    assert.equal(result.ok, true, String(raw));
    assert.equal(result.amount, Number(raw));
  }
});

test("en-SG locales default to SGD and other locales stay USD", () => {
  assert.equal(defaultFirstRunCurrency("en-SG"), "SGD");
  assert.equal(defaultFirstRunCurrency("EN-sg"), "SGD");
  assert.equal(defaultFirstRunCurrency("en-SG-u-nu-latn"), "SGD");
  assert.equal(defaultFirstRunCurrency("en-US"), "USD");
  assert.equal(defaultFirstRunCurrency("en-GB"), "USD");
  assert.equal(defaultFirstRunCurrency(""), "USD");
  assert.equal(defaultFirstRunCurrency(undefined), "USD");
});

test("creating a first-run book sets the month budget and leaves the full amount to spend", () => {
  const started = createFirstRunProject({ amount: "2400", currency: "SGD", today: "2026-12-21" });
  assert.equal(started.bookName, "My book");
  assert.equal(started.project.created, true);
  assert.equal(started.project.budgetSet, true);
  assert.equal(started.project.total, 2400);
  assert.equal(started.project.currency, "SGD");
  assert.equal(started.project.startDate, "2026-12-01");
  assert.equal(started.project.endDate, "2026-12-31");
  assert.equal(totals(started.project).left, 2400);
  assert.equal(
    started.project.categories.reduce((sum, category) => sum + category.amount, 0),
    2400,
  );
  const library = changeLibrary(emptyLibrary(), {
    type: "book",
    name: started.bookName,
    project: started.project,
  });
  assert.equal(library.books[0].projects[0].total, 2400);
});

test("existing USD books stay valid when first-run stores a currency", () => {
  const usd = createFirstRunProject({ amount: 0.01, currency: "USD", today: "2026-12-21" });
  assert.equal(usd.project.currency, "USD");
  const legacy = { ...usd.project };
  delete legacy.currency;
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Older USD book", project: legacy });
  assert.equal(library.books[0].projects[0].currency, undefined);
  assert.equal(library.books[0].projects[0].total, 0.01);
});

test("first-run question names the current month", () => {
  assert.equal(firstRunQuestion("2026-12-21"), "What's your budget for December 2026?");
});

test("first-run screen contract keeps one amount, accessible errors, and quiet hatches", () => {
  const setup = read("app/book/first-run-setup.tsx");
  const css = read("app/book/first-run-setup.css");
  const app = read("app/book/budget-app.tsx");
  const model = read("app/book/first-run-model.mjs");

  assert.match(setup, /inputMode="decimal"/);
  assert.match(setup, /aria-invalid=\{error \? true : undefined\}/);
  assert.match(setup, /aria-describedby=\{error \? "first-run-amount-error" : undefined\}/);
  assert.match(setup, /id="first-run-amount-error" role="alert"/);
  assert.match(setup, /Open my board/);
  assert.match(setup, /Try sample book/);
  assert.match(setup, /Restore backup/);
  assert.match(setup, /first-run-pending/);
  assert.match(setup, /firstRunQuickAddCue\(pendingLaunch, currency\)/);
  assert.match(css, /\.first-run-pending/);
  assert.match(setup, /amountRef\.current\?\.focus\(\)/);
  assert.match(css, /min-height:\s*48px/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /\.app-shell\.first-run \.mobile-nav/);
  assert.match(css, /\.account-avatar/);
  assert.match(css, /\.plan-badge/);
  assert.match(app, /FirstRunSetup/);
  assert.match(app, /hideFirstRunChrome \? " first-run"/);
  assert.match(model, /Enter an amount from 0\.01 to 1,000,000,000\./);
  assert.doesNotMatch(read("app/book/tabcheck-today.tsx"), /first-run/);
});

test("the first-run question renders no date during hydration", () => {
  // The server has no clock that matches the browser's, so a date in the first render makes
  // React report a hydration mismatch (#418). The month is read through useSyncExternalStore.
  const setup = read("app/book/first-run-setup.tsx");
  assert.doesNotMatch(setup, /firstRunQuestion\(\)/);
  assert.match(setup, /useSyncExternalStore\(noSubscription, browserToday, serverToday\)/);
  assert.match(setup, /<h1>\{firstRunQuestion\(today\)\}<\/h1>/);
  assert.equal(firstRunQuestion(""), "What's your budget for this month?");
});
