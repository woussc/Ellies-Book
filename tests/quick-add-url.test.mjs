import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankBudget } from "../app/book/model.mjs";
import {
  matchQuickAddCategory,
  parseQuickAddAmount,
  parseQuickAddNote,
  parseQuickAddUrl,
  planQuickAddUrlHandoff,
  quickAddAmountRaw,
  rematchQuickAddUrlLaunch,
  stripQuickAddUrl,
} from "../app/book/quick-add-url.mjs";

const categories = blankBudget().categories;

test("quickAdd=1 or true opens a Paid Quick Add prefill and ignores other flags", () => {
  const opened = parseQuickAddUrl("?quickAdd=1&amount=12.50&note=Tiong%20Bahru%20Bakery&category=Food", categories);
  assert.equal(opened.open, true);
  assert.equal(opened.amount, 12.5);
  assert.equal(opened.amountRaw, "12.50");
  assert.equal(opened.note, "Tiong Bahru Bakery");
  assert.equal(opened.categoryId, "category-1");
  assert.equal(parseQuickAddUrl("quickAdd=true&amount=8", categories).open, true);
  assert.equal(parseQuickAddUrl("QuickAdd=TRUE&amount=8", categories).amount, 8);
  assert.equal(parseQuickAddUrl("quickAdd=yes&amount=12.50", categories).open, false);
  assert.equal(parseQuickAddUrl("amount=12.50&note=Coffee", categories).open, false);
  assert.equal(parseQuickAddUrl("", categories).open, false);
});

test("amount parsing strips currency symbols and commas and rejects unsafe values", () => {
  assert.equal(parseQuickAddAmount("12.50"), 12.5);
  assert.equal(parseQuickAddAmount("$12.50"), 12.5);
  assert.equal(parseQuickAddAmount("S$12.50"), 12.5);
  assert.equal(parseQuickAddAmount("USD 1,234.50"), 1234.5);
  assert.equal(parseQuickAddAmount("  9.9  "), 9.9);
  assert.equal(parseQuickAddAmount("12.509"), 12.51);
  assert.equal(quickAddAmountRaw(12.5), "12.50");
  assert.equal(quickAddAmountRaw(12), "12");
  for (const value of ["", "0", "0.00", "-12.50", "NaN", "Infinity", "-Infinity", "abc", "12.50.1", "1e3", "12,50", "9".repeat(40)]) {
    assert.equal(parseQuickAddAmount(value), null, value);
  }
  const rejected = parseQuickAddUrl("quickAdd=1&amount=-4&note=Keep", categories);
  assert.equal(rejected.open, true);
  assert.equal(rejected.amount, null);
  assert.equal(rejected.amountRaw, "");
  assert.equal(rejected.note, "Keep");
});

test("notes trim, collapse control characters, cap length, and stay plain text", () => {
  assert.equal(parseQuickAddNote("  Coffee  "), "Coffee");
  assert.equal(parseQuickAddNote("Cafe\n\tLatte"), "Cafe Latte");
  assert.equal(parseQuickAddNote("A".repeat(140)).length, 100);
  assert.equal(parseQuickAddNote("<script>alert(1)</script>"), "<script>alert(1)</script>");
  assert.equal(parseQuickAddNote("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>");
  const parsed = parseQuickAddUrl("quickAdd=1&note=%3Cscript%3Ealert(1)%3C%2Fscript%3E", categories);
  assert.equal(parsed.note, "<script>alert(1)</script>");
  assert.equal([...parsed.note].some((char) => char.charCodeAt(0) < 32), false);
});

test("category matching is case-insensitive by id or name and falls back when unknown", () => {
  assert.equal(matchQuickAddCategory("Food & groceries", categories), "category-1");
  assert.equal(matchQuickAddCategory("food & GROCERIES", categories), "category-1");
  assert.equal(matchQuickAddCategory("CATEGORY-1", categories), "category-1");
  assert.equal(matchQuickAddCategory("Food", categories), "category-1");
  assert.equal(matchQuickAddCategory("missing", categories), null);
  assert.equal(matchQuickAddCategory("", categories), null);
  assert.equal(parseQuickAddUrl("quickAdd=1&category=Unknown", categories).categoryId, null);
  assert.equal(parseQuickAddUrl("quickAdd=1", categories).categoryId, null);
  assert.equal(parseQuickAddUrl("quickAdd=1&category=A", [
    { id: "one", name: "Alpha" },
    { id: "two", name: "A little extra" },
  ]).categoryId, null);
});

test("URL cleanup strips consumed Quick Add params and keeps hash and unrelated query", () => {
  assert.equal(
    stripQuickAddUrl("https://woussc.github.io/Ellies-Book/?quickAdd=1&amount=12.50&note=Coffee&category=Food"),
    "/Ellies-Book/",
  );
  assert.equal(
    stripQuickAddUrl("https://example.test/Ellies-Book/?utm=live&quickAdd=1&amount=12.50&note=Coffee#board"),
    "/Ellies-Book/?utm=live#board",
  );
  assert.equal(
    stripQuickAddUrl("/?QuickAdd=true&foo=1&NOTE=x&bar=2#keep"),
    "/?foo=1&bar=2#keep",
  );
  assert.equal(stripQuickAddUrl("/?foo=1"), "/?foo=1");
});

test("first-run Quick Add URL stays pending until a book exists, then opens once", () => {
  const parsed = parseQuickAddUrl("?quickAdd=1&amount=12.50&note=Coffee&category=Unknown", []);
  assert.equal(parsed.open, true);
  assert.equal(parsed.amountRaw, "12.50");
  assert.equal(parsed.note, "Coffee");
  assert.equal(parsed.categoryQuery, "Unknown");
  assert.equal(parsed.categoryId, null);

  const held = planQuickAddUrlHandoff({ launch: parsed, created: false });
  assert.equal(held.action, "hold");
  assert.equal(held.pending, true);
  assert.equal(held.launch?.amountRaw, "12.50");

  const created = rematchQuickAddUrlLaunch(held.launch, categories);
  const opened = planQuickAddUrlHandoff({ launch: created, created: true });
  assert.equal(opened.action, "open");
  assert.equal(opened.pending, false);
  assert.equal(opened.launch?.note, "Coffee");
  assert.equal(opened.launch?.categoryId, null, "unknown category falls back after first-run");

  const food = rematchQuickAddUrlLaunch(
    parseQuickAddUrl("quickAdd=1&amount=8&category=Food", []),
    categories,
  );
  assert.equal(food?.categoryId, "category-1");
  assert.equal(planQuickAddUrlHandoff({ launch: food, created: true }).action, "open");

  const empty = parseQuickAddUrl("quickAdd=1", categories);
  assert.equal(empty.open, true);
  assert.equal(empty.amountRaw, "");
  assert.equal(empty.note, "");
  assert.equal(planQuickAddUrlHandoff({ launch: empty, created: false }).action, "hold");
  assert.equal(planQuickAddUrlHandoff({ launch: empty, created: true }).action, "open");

  assert.equal(planQuickAddUrlHandoff({ launch: parsed, created: true, consumed: true }).action, "idle");
  assert.equal(planQuickAddUrlHandoff({ launch: parseQuickAddUrl("quickAdd=yes&amount=12.50", categories).open ? parseQuickAddUrl("quickAdd=yes&amount=12.50", categories) : null, created: false }).action, "idle");
  assert.equal(planQuickAddUrlHandoff({ created: false }).action, "idle");
});

test("first-run create and sample book open the held Quick Add URL, restore discards it", () => {
  const launch = rematchQuickAddUrlLaunch(
    parseQuickAddUrl("?quickAdd=1&amount=12.50&note=Coffee", categories),
    categories,
  );
  assert.equal(planQuickAddUrlHandoff({ launch, created: false }).action, "hold");
  assert.equal(planQuickAddUrlHandoff({ launch, created: true }).action, "open", "creating a budget opens the held spend");
  assert.equal(planQuickAddUrlHandoff({ launch, created: true }).launch?.amountRaw, "12.50");

  const sample = rematchQuickAddUrlLaunch(launch, categories);
  assert.equal(planQuickAddUrlHandoff({ launch: sample, created: true }).action, "open", "Try sample book opens the held spend");

  const restored = planQuickAddUrlHandoff({ launch, created: false, restoreRequested: true });
  assert.equal(restored.action, "discard");
  assert.equal(restored.launch, null);
  assert.equal(planQuickAddUrlHandoff({ launch, created: true, restoreRequested: true }).action, "discard");
  assert.equal(planQuickAddUrlHandoff({ launch: null, created: true }).action, "idle", "normal first-run stays closed");
});

test("Quick Add URL boot never auto-saves and stays on the Paid sheet", () => {
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../app/book/quick-add-sheet.tsx", import.meta.url), "utf8");
  const parser = readFileSync(new URL("../app/book/quick-add-url.mjs", import.meta.url), "utf8");
  assert.match(app, /parseQuickAddUrl\(window\.location\.search, categories\)/);
  assert.match(app, /window\.history\.replaceState\(window\.history\.state, "", stripQuickAddUrl\(window\.location\.href\)\)/);
  assert.match(app, /planQuickAddUrlHandoff\(/);
  assert.match(app, /discardQuickAddUrlLaunchForRestore/);
  assert.match(app, /if \(handoff\.action !== "open"/);
  assert.doesNotMatch(app, /if \(!budget\.created\) \{\s*dismissQuickAddUrlLaunch\(\);/);
  assert.match(app, /presetAmountRaw=\{quickAdd\.amountRaw\}/);
  assert.match(app, /presetNote=\{quickAdd\.note\}/);
  assert.doesNotMatch(app, /parseQuickAddUrl[\s\S]{0,400}applyQuickAdd/);
  assert.match(sheet, /presetAmountRaw/);
  assert.match(sheet, /useState\(presetAmountRaw \?\? ""\)/);
  assert.doesNotMatch(sheet, /Planned|Committed|Income/);
  assert.doesNotMatch(parser, /\b(?:window|document|localStorage|applyQuickAdd)\b/);
  const browserTest = readFileSync(new URL("./quick-add-url-browser.test.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(browserTest, /new URL\("\/\?quickAdd/);
  assert.match(browserTest, /replace\(\/\^\\\/\/, ""\)/);
});
