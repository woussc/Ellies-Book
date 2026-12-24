import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankBudget } from "../app/book/model.mjs";
import {
  createQuickAddUrlHold,
  firstRunQuickAddCue,
  matchQuickAddCategory,
  parseQuickAddAmount,
  parseQuickAddNote,
  parseQuickAddUrl,
  planQuickAddUrlHandoff,
  QUICK_ADD_URL_HOLD_KEY,
  quickAddAmountRaw,
  readQuickAddUrlHold,
  rematchQuickAddUrlLaunch,
  stripQuickAddUrl,
  writeQuickAddUrlHold,
} from "../app/book/quick-add-url.mjs";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => { values.set(key, String(value)); },
    removeItem: (key) => { values.delete(key); },
    values,
  };
}

function blockedStorage() {
  return {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); },
  };
}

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

test("first-run hold session survives reload, sample book, and a failed restore", () => {
  const storage = memoryStorage();
  const hold = createQuickAddUrlHold(storage);

  const started = hold.boot("?quickAdd=1&amount=12.50&note=Coffee&category=Food", []);
  assert.equal(started.action, "hold");
  assert.equal(started.launch?.amountRaw, "12.50");
  assert.equal(started.launch?.note, "Coffee");
  assert.equal(hold.snapshot().pending, true);
  assert.equal(readQuickAddUrlHold(storage)?.note, "Coffee");
  assert.equal(storage.getItem(QUICK_ADD_URL_HOLD_KEY)?.includes("Coffee"), true);

  const reloaded = hold.reload([]);
  assert.equal(reloaded.action, "hold", "refresh during first-run restores the held spend");
  assert.equal(reloaded.launch?.amountRaw, "12.50");
  assert.equal(reloaded.launch?.note, "Coffee");
  assert.equal(hold.snapshot().stored?.categoryQuery, "Food");

  const failed = hold.restoreFailed();
  assert.equal(failed.action, "hold", "a failed restore keeps the held spend");
  assert.equal(hold.snapshot().pending, true);
  assert.equal(hold.snapshot().consumed, false);
  assert.equal(hold.snapshot().restoreSucceeded, false);
  assert.equal(readQuickAddUrlHold(storage)?.amountRaw, "12.50");

  const opened = hold.createBudget(categories);
  assert.equal(opened.action, "open", "creating a budget after a failed restore still opens Quick Add");
  assert.equal(opened.launch?.note, "Coffee");
  assert.equal(opened.launch?.categoryId, "category-1");
  assert.equal(hold.snapshot().launch, null);
  assert.equal(hold.snapshot().consumed, true);
  assert.equal(hold.snapshot().stored, null);
  assert.equal(storage.getItem(QUICK_ADD_URL_HOLD_KEY), null);
});

test("sample book opens the held spend and a successful restore discards it", () => {
  const sampleStorage = memoryStorage();
  const sampleHold = createQuickAddUrlHold(sampleStorage);
  assert.equal(sampleHold.boot("quickAdd=1&amount=8&note=Tea", []).action, "hold");
  const sampled = sampleHold.sampleBook(categories);
  assert.equal(sampled.action, "open", "Try sample book opens the held spend");
  assert.equal(sampled.launch?.amountRaw, "8");
  assert.equal(sampled.launch?.note, "Tea");
  assert.equal(sampleHold.snapshot().consumed, true);
  assert.equal(sampleHold.snapshot().stored, null);

  const restoreStorage = memoryStorage();
  const restoreHold = createQuickAddUrlHold(restoreStorage);
  assert.equal(restoreHold.boot("quickAdd=1&amount=12.50&note=Coffee", []).action, "hold");
  const discarded = restoreHold.restoreSucceeded();
  assert.equal(discarded.action, "idle");
  assert.equal(restoreHold.snapshot().launch, null);
  assert.equal(restoreHold.snapshot().consumed, true);
  assert.equal(restoreHold.snapshot().restoreSucceeded, true);
  assert.equal(restoreHold.snapshot().stored, null);
  assert.equal(restoreHold.reload(categories).action, "idle", "a successful restore does not revive the hold");
});

test("normal first-run stays closed and blocked storage still holds in memory", () => {
  const storage = memoryStorage();
  const hold = createQuickAddUrlHold(storage);
  assert.equal(hold.boot("", categories).action, "idle");
  assert.equal(hold.createBudget(categories).action, "idle", "normal first-run stays closed");
  assert.equal(hold.snapshot().stored, null);

  const blocked = createQuickAddUrlHold(blockedStorage());
  assert.equal(blocked.boot("quickAdd=1&amount=12.50&note=Coffee", []).action, "hold");
  assert.equal(blocked.snapshot().launch?.note, "Coffee");
  assert.equal(blocked.restoreFailed().action, "hold");
  assert.equal(blocked.createBudget(categories).action, "open");
  writeQuickAddUrlHold(blockedStorage(), { amountRaw: "1", note: "x", categoryQuery: "", categoryId: null });
  assert.equal(readQuickAddUrlHold(blockedStorage()), null);
});

test("first-run waiting cue names the held note and amount when present", () => {
  assert.equal(
    firstRunQuickAddCue({ amountRaw: "12.50", note: "Coffee", categoryQuery: "", categoryId: null }),
    "We'll add Coffee · $12.50 once your board is ready.",
  );
  assert.equal(
    firstRunQuickAddCue({ amountRaw: "12.50", note: "Coffee", categoryQuery: "", categoryId: null }, "SGD"),
    "We'll add Coffee · S$12.50 once your board is ready.",
  );
  assert.equal(
    firstRunQuickAddCue({ amountRaw: "", note: "Coffee", categoryQuery: "", categoryId: null }),
    "We'll add Coffee once your board is ready.",
  );
  assert.equal(
    firstRunQuickAddCue({ amountRaw: "12.50", note: "", categoryQuery: "", categoryId: null }),
    "We'll add $12.50 once your board is ready.",
  );
  assert.equal(
    firstRunQuickAddCue({ amountRaw: "", note: "", categoryQuery: "", categoryId: null }),
    "We'll open Add a spend once your board is ready.",
  );
  assert.equal(firstRunQuickAddCue(null), "");
});

test("Quick Add URL boot never auto-saves and stays on the Paid sheet", () => {
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../app/book/quick-add-sheet.tsx", import.meta.url), "utf8");
  const parser = readFileSync(new URL("../app/book/quick-add-url.mjs", import.meta.url), "utf8");
  assert.match(app, /parseQuickAddUrl\(window\.location\.search, categories\)/);
  assert.match(app, /window\.history\.replaceState\(window\.history\.state, "", stripQuickAddUrl\(window\.location\.href\)\)/);
  assert.match(app, /planQuickAddUrlHandoff\(/);
  assert.match(app, /discardQuickAddUrlLaunchAfterRestore/);
  assert.match(app, /writeQuickAddUrlHold/);
  assert.match(app, /readQuickAddUrlHold/);
  assert.match(app, /sessionStorage/);
  assert.match(app, /if \(handoff\.action !== "open"/);
  assert.doesNotMatch(app, /if \(!budget\.created\) \{\s*dismissQuickAddUrlLaunch\(\);/);
  assert.doesNotMatch(app, /onRestore=\{file => \{ discardQuickAddUrlLaunch/);
  assert.match(app, /discardQuickAddUrlLaunchAfterRestore\(\);\s*go\("books"\)/);
  assert.match(app, /pendingLaunch=\{heldQuickAddLaunch\}/);
  assert.match(app, /saved && holdQuickAdd/);
  assert.match(app, /presetAmountRaw=\{quickAdd\.amountRaw\}/);
  assert.match(app, /presetNote=\{quickAdd\.note\}/);
  assert.doesNotMatch(app, /parseQuickAddUrl[\s\S]{0,400}applyQuickAdd/);
  assert.match(sheet, /presetAmountRaw/);
  assert.match(sheet, /useState\(presetAmountRaw \?\? ""\)/);
  assert.match(sheet, /quick-add-launch/);
  assert.doesNotMatch(sheet, /Planned|Committed|Income/);
  assert.doesNotMatch(parser, /\b(?:window|document|localStorage|applyQuickAdd)\b/);
  const setup = readFileSync(new URL("../app/book/first-run-setup.tsx", import.meta.url), "utf8");
  assert.match(setup, /first-run-pending/);
  assert.match(setup, /pendingLaunch/);
  assert.match(setup, /firstRunQuickAddCue\(pendingLaunch, currency\)/);
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  assert.match(workflow, /BASE_URL is empty; browser tests cannot run/);
  const browserTest = readFileSync(new URL("./quick-add-url-browser.test.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(browserTest, /new URL\("\/\?quickAdd/);
  assert.match(browserTest, /replace\(\/\^\\\/\/, ""\)/);
  assert.match(browserTest, /reload during first-run/);
  assert.match(browserTest, /Try sample book/);
  assert.match(browserTest, /failed restore/);
});
