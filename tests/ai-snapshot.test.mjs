import test from "node:test";
import assert from "node:assert/strict";
import {
  AI_SNAPSHOT_PROMPT,
  AI_SNAPSHOT_RECENT_LIMIT,
  buildAiSnapshot,
  formatSnapshotMoney,
  sanitizeSnapshotNote,
} from "../app/book/ai-snapshot.ts";
import { blankBudget, exampleBudget, totals } from "../app/book/model.mjs";
import { registerNativeShare, shareAiSnapshot } from "../app/book/ai-share.ts";

const asOf = "2026-11-16";

test("empty book snapshot stays privacy-clean and uses Left to spend", () => {
  const book = blankBudget();
  book.name = "";
  book.created = true;
  book.period = "2026-12";
  const text = buildAiSnapshot(book, { asOf: "2026-12-20" });
  assert.match(text, /^# Untitled book$/m);
  assert.match(text, /^Currency: USD$/m);
  assert.match(text, /^Period: 2026-12$/m);
  assert.match(text, /^As of: 2026-12-20$/m);
  assert.match(text, /^Left to spend: \$0\.00$/m);
  assert.match(text, /^Total budget: \$0\.00$/m);
  assert.match(text, /^Total spent: \$0\.00$/m);
  assert.match(text, /No paid spends yet/);
  assert.match(text, new RegExp(AI_SNAPSHOT_PROMPT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(text, /Room left/);
  assert.doesNotMatch(text, /ellies-book:|category-0|Bearer /);
});

test("populated book snapshot includes headline figures, categories and recent paid spends", () => {
  const book = exampleBudget();
  const figures = totals(book);
  const text = buildAiSnapshot(book, { asOf });
  assert.match(text, /^# Our November$/m);
  assert.match(text, /Period: 2026-11 · 2026-11-01 — 2026-11-30/);
  assert.equal(figures.left, 3208.5);
  assert.match(text, /Left to spend: \$3,208\.50/);
  assert.match(text, /Total budget: \$5,000\.00/);
  assert.match(text, /Total spent: \$1,726\.50/);
  assert.match(text, /Day 16 of 30/);
  assert.match(text, /This week: \$126\.50 paid/);
  assert.match(text, /Home & bills — budget \$2,000\.00, spent \$1,600\.00, Left to spend \$335\.00/);
  assert.match(text, /Food & groceries — budget \$900\.00, spent \$126\.50, Left to spend \$773\.50/);
  const home = text.indexOf("Home & bills —");
  const food = text.indexOf("Food & groceries —");
  assert.ok(home > 0 && food > home, "tightest Left to spend categories come first");
  assert.match(text, /2026-11-16 · Food & groceries · \$126\.50 · Weekly grocery shop/);
  assert.match(text, /2026-11-01 · Home & bills · \$1,600\.00 · November rent/);
  assert.doesNotMatch(text, /Internet bill/);
  assert.doesNotMatch(text, /Weekend at the lake/);
  assert.doesNotMatch(text, /Room left/);
  assert.doesNotMatch(text, /Keep room for a weekend/);
});

test("negative Left to spend stays labelled Left to spend", () => {
  const book = exampleBudget();
  book.total = 1000;
  const text = buildAiSnapshot(book, { asOf });
  assert.ok(totals(book).left < 0);
  assert.match(text, /Left to spend: -\$791\.50/);
  assert.doesNotMatch(text, /Room left/);
});

test("currency formatting uses the requested ISO currency", () => {
  assert.equal(formatSnapshotMoney(1726.5), "$1,726.50");
  assert.equal(formatSnapshotMoney(1726.5, "EUR"), "€1,726.50");
  const text = buildAiSnapshot(exampleBudget(), { asOf, currency: "EUR" });
  assert.match(text, /^Currency: EUR$/m);
  assert.match(text, /Total spent: €1,726\.50/);
  assert.match(text, /Left to spend: €3,208\.50/);
});

test("note sanitization strips controls, pipes and extra whitespace", () => {
  assert.equal(sanitizeSnapshotNote("  Weekly\nshop\t| aisle 4  "), "Weekly shop / aisle 4");
  assert.equal(sanitizeSnapshotNote("Keep\u0000 this"), "Keep this");
  const long = "n".repeat(180);
  assert.equal(sanitizeSnapshotNote(long).endsWith("…"), true);
  assert.ok(sanitizeSnapshotNote(long).length <= 140);
  const book = exampleBudget();
  book.expenses[1].description = "Weekly | shop\nwith   fruit";
  book.expenses[1].notes = "Paid cash\u0007 at stall";
  const text = buildAiSnapshot(book, { asOf });
  assert.match(text, /Weekly \/ shop with fruit · Paid cash at stall/);
  assert.doesNotMatch(text, /Weekly \| shop/);
});

test("recent paid spends stop at 10 and ignore planned or committed rows", () => {
  const book = exampleBudget();
  book.expenses = Array.from({ length: 12 }, (_, index) => ({
    id: `paid-${String(index).padStart(2, "0")}`,
    categoryId: "category-1",
    description: `Spend ${index + 1}`,
    amount: 10 + index,
    status: "paid",
    date: `2026-11-${String(index + 1).padStart(2, "0")}`,
    history: ["paid"],
  }));
  book.expenses.push({
    id: "still-open",
    categoryId: "category-0",
    description: "Open bill",
    amount: 40,
    status: "committed",
    date: "2026-11-20",
    history: ["committed"],
  });
  const text = buildAiSnapshot(book, { asOf: "2026-11-20" });
  const recent = text.split("## Recent paid spends\n")[1].split("\n---")[0].trim().split("\n");
  assert.equal(recent.length, AI_SNAPSHOT_RECENT_LIMIT);
  assert.match(recent[0], /Spend 12/);
  assert.match(recent[9], /Spend 3/);
  assert.doesNotMatch(text, /Spend 1\b/);
  assert.doesNotMatch(text, /Spend 2\b/);
  assert.doesNotMatch(text, /Open bill/);
});

test("unset budget keeps Left to spend unset", () => {
  const book = exampleBudget();
  book.budgetSet = false;
  const text = buildAiSnapshot(book, { asOf });
  assert.match(text, /^Left to spend: Not set$/m);
  assert.match(text, /^Total budget: Not set$/m);
  assert.match(text, /Left to spend Not set/);
});

test("snapshot share uses Web Share text, ignores cancel, and falls back to the clipboard", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const pack = buildAiSnapshot(exampleBudget(), { asOf });
  const setNavigator = (value) => Object.defineProperty(globalThis, "navigator", { configurable: true, value });
  try {
    registerNativeShare();
    let shared;
    setNavigator({ share: async (data) => { shared = data; } });
    assert.deepEqual(await shareAiSnapshot(pack), { method: "share" });
    assert.equal(shared.title, "TabCheck · Ask your AI");
    assert.equal(shared.text, pack);
    assert.equal(shared.files, undefined);

    setNavigator({ share: async () => { throw new DOMException("Cancelled", "AbortError"); } });
    assert.deepEqual(await shareAiSnapshot(pack), { method: "cancelled" });

    let copied;
    setNavigator({ clipboard: { writeText: async (text) => { copied = text; } } });
    assert.deepEqual(await shareAiSnapshot(pack), { method: "clipboard" });
    assert.equal(copied, pack);

    setNavigator({
      share: async () => { throw new Error("Share failed"); },
      clipboard: { writeText: async (text) => { copied = text; } },
    });
    assert.equal((await shareAiSnapshot(pack)).method, "clipboard");

    setNavigator({
      share: async () => { throw new DOMException("Cancelled", "AbortError"); },
      clipboard: { writeText: async () => { throw new Error("Should not copy after cancel"); } },
    });
    assert.equal((await shareAiSnapshot(pack)).method, "cancelled");

    setNavigator({});
    assert.deepEqual(await shareAiSnapshot(pack), { method: "failed" });

    let nativePack;
    registerNativeShare(async (text) => { nativePack = text; });
    setNavigator({ share: () => { throw new Error("Must prefer native"); } });
    assert.equal((await shareAiSnapshot(pack)).method, "native");
    assert.equal(nativePack, pack);

    registerNativeShare(async () => { throw new DOMException("Sharing cancelled", "AbortError"); });
    assert.equal((await shareAiSnapshot(pack)).method, "cancelled");
  } finally {
    registerNativeShare();
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
