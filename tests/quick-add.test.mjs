import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankBudget, totals } from "../app/book/model.mjs";
import {
  applyQuickAdd,
  keypadAmount,
  keypadDisplay,
  keypadPush,
  leftToSpendDelta,
  quickAddBalance,
  quickAddCanSave,
  quickAddDate,
  quickAddDatePlan,
  quickAddDescription,
  quickAddSaveLabel,
  quickAddSelection,
  undoQuickAdd,
} from "../app/book/quick-add-model.mjs";

function book() {
  const budget = {
    ...blankBudget(),
    name: "Dec 2026",
    total: 5000,
    created: true,
    budgetSet: true,
    period: "December 2026",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    categories: blankBudget().categories.map((category, index) => ({
      ...category,
      amount: [2000, 900, 450, 650, 500][index],
    })),
    expenses: [
      { id: "home", categoryId: "category-0", description: "Power", amount: 140, status: "paid", date: "2026-12-02", history: ["paid"] },
      { id: "groceries", categoryId: "category-1", description: "Groceries", amount: 70, status: "paid", date: "2026-12-04", history: ["paid"] },
    ],
  };
  return budget;
}

test("keypad builds a decimal amount and refuses a zero save", () => {
  let raw = "";
  for (const key of ["1", "2", ".", "4", "0"]) raw = keypadPush(raw, key);
  assert.equal(raw, "12.40");
  assert.equal(keypadDisplay(raw), "12.40");
  let stepped = "12.40";
  const seen = [keypadDisplay(stepped)];
  while (stepped) {
    stepped = keypadPush(stepped, "backspace");
    seen.push(keypadDisplay(stepped));
  }
  assert.deepEqual(seen, ["12.40", "12.4", "12.", "12", "1", "0"]);
  assert.equal(keypadDisplay("999999999.99"), "999,999,999.99");
  assert.equal(keypadAmount(raw), 12.4);
  assert.equal(keypadPush("12.40", "9"), "12.40");
  assert.equal(keypadPush("0", "5"), "5");
  assert.equal(keypadPush("", "backspace"), "");
  assert.equal(keypadAmount(""), 0);
  assert.equal(quickAddCanSave(0), false);
  assert.equal(quickAddCanSave(12.4), true);
  assert.equal(quickAddSaveLabel(12.4, "Food & groceries"), "Save $12.40 to Food & groceries");
  assert.equal(quickAddSaveLabel(6.5, ""), "Choose a category");
});

test("an empty label falls back to the category name and the entry is paid", () => {
  const before = book();
  const saved = applyQuickAdd(before, {
    id: "till",
    amount: 12.4,
    label: "   ",
    categoryId: "category-1",
    date: "2026-12-07",
  });
  const entry = saved.expenses.find((item) => item.id === "till");
  assert.equal(entry.description, "Food & groceries");
  assert.equal(entry.status, "paid");
  assert.deepEqual(entry.history, ["paid"]);
  assert.equal(entry.amount, 12.4);
  assert.equal(quickAddDescription("Groceries", "Food & groceries"), "Groceries");
  assert.equal(totals(saved).left, roundLeft(before, -12.4));
  assert.equal(leftToSpendDelta(before, saved), -12.4);
});

test("undo removes the quick-add entry and restores left to spend", () => {
  const before = book();
  const saved = applyQuickAdd(before, {
    id: "till",
    amount: 12.4,
    label: "Market",
    categoryId: "category-1",
    date: "2026-12-07",
  });
  assert.equal(saved.expenses.find((item) => item.id === "till").description, "Market");
  const undone = undoQuickAdd(saved, "till");
  assert.equal(undone.expenses.some((item) => item.id === "till"), false);
  assert.equal(totals(undone).left, totals(before).left);
  assert.equal(totals(undone).spent, totals(before).spent);
  assert.equal(undoQuickAdd(undone, "till"), undone);
});

test("a Quick Add save is a paid spend in the chosen category, and Undo removes it", () => {
  const before = book();
  const saved = applyQuickAdd(before, {
    id: "till",
    amount: 12.4,
    label: "Market",
    categoryId: "category-0",
    date: "2026-12-07",
  });
  const entry = saved.expenses.find((item) => item.id === "till");
  assert.equal(entry.categoryId, "category-0");
  assert.equal(entry.description, "Market");
  assert.equal(entry.amount, 12.4);
  assert.equal(entry.status, "paid");
  assert.deepEqual(entry.history, ["paid"]);
  assert.equal(leftToSpendDelta(before, saved), -12.4);
  assert.equal(totals(saved).spent, totals(before).spent + 12.4);
  const undone = undoQuickAdd(saved, "till");
  assert.equal(undone.expenses.some((item) => item.id === "till"), false);
  assert.equal(totals(undone).left, totals(before).left);
  assert.equal(totals(undone).spent, totals(before).spent);
});

test("Quick Add refuses a stage other than paid", () => {
  const before = book();
  assert.throws(() => applyQuickAdd(before, { amount: 12.4, categoryId: "category-1", status: "planned" }), /paid spend/);
  assert.throws(() => applyQuickAdd(before, { amount: 12.4, categoryId: "category-1", status: "committed" }), /paid spend/);
  const saved = applyQuickAdd(before, { id: "explicit", amount: 12.4, categoryId: "category-1", date: "2026-12-07", status: "paid" });
  assert.equal(saved.expenses.find((item) => item.id === "explicit").status, "paid");
  assert.equal(before.expenses.some((item) => item.id === "explicit"), false);
});

test("a category card preset wins over the last-used category", () => {
  const budget = book();
  const lastUsed = quickAddSelection(budget, null);
  assert.equal(lastUsed.selectedId, "category-1");
  assert.equal(lastUsed.chips[0].name, "Food & groceries");
  const fromCard = quickAddSelection(budget, "category-0");
  assert.equal(fromCard.selectedId, "category-0");
  assert.equal(fromCard.chips[0].name, "Home & bills");
  assert.equal(quickAddSelection(budget, "missing").selectedId, "category-1");
  const plannedLast = {
    ...budget,
    expenses: [...budget.expenses, { id: "rent", categoryId: "category-0", description: "Rent", amount: 1200, status: "committed", date: "2026-12-20", history: ["committed"] }],
  };
  assert.equal(quickAddSelection(plannedLast, null).selectedId, "category-1");
  const firstSpend = { ...budget, expenses: [] };
  assert.equal(quickAddSelection(firstSpend, null).selectedId, "category-1");
  assert.equal(quickAddSelection(firstSpend, null).chips[0].name, "Food & groceries");
  const noEveryday = { ...firstSpend, categories: firstSpend.categories.map((category, index) => index === 1 ? { ...category, name: "Household extras" } : category) };
  assert.equal(quickAddSelection(noEveryday, null).selectedId, "");
  assert.equal(quickAddSelection({ ...firstSpend, categories: firstSpend.categories.map(category => ({ ...category, name: category.name.replace("Food & groceries", "Dining out") })) }, null).chips[0].name, "Dining out");
  assert.equal(quickAddDate(budget, "2026-11-02"), "2026-12-01");
  assert.equal(quickAddDate(budget, "2027-01-04"), "2026-12-31");
  assert.deepEqual(quickAddDatePlan(budget, "2026-11-02"), { date: "2026-12-01", clamped: true, label: "Dec 1, 2026" });
  assert.equal(quickAddDatePlan(budget, "2026-12-07").clamped, false);
  assert.equal(quickAddBalance(-500).text, "Over by $500.00");
  assert.equal(quickAddBalance(3560.1).label, "Left to spend");
  assert.equal(quickAddBalance(3560.1).text, "Left to spend $3,560.10");
  assert.equal(quickAddBalance(-12, false).text, "Saved as paid");
});

test("the Quick Add snackbar names the remaining budget Left to spend", () => {
  const sheet = readFileSync(new URL("../app/book/quick-add-sheet.tsx", import.meta.url), "utf8");
  assert.equal(quickAddBalance(3196.1).text, "Left to spend $3,196.10");
  assert.match(sheet, /quickAddBalance\(left \?\? 0, budgetSet\)\.text/);
  assert.doesNotMatch(sheet, /Room left/);
});

function roundLeft(budget, delta) {
  return totals(budget).left + delta;
}

test("entry removal reuses the quick-add snackbar, its window, and a polite undo", () => {
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../app/book/quick-add-sheet.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/book/quick-add.css", import.meta.url), "utf8");
  assert.match(sheet, /useRef\(QUICK_ADD_UNDO_MS\)/);
  assert.match(sheet, /aria-describedby=\{messageId\}/);
  assert.match(app, /aria-live="polite" aria-atomic="true"/);
  assert.match(app, /text=\{removalUndoText\(removalUndo\.expense\)\}/);
  assert.match(app, /onExpire=\{\(\) => expireSnackbar\(\(\) => setRemovalUndo\(null\)\)\}/);
  assert.match(app, /restoreRemovedExpense\(current, expense, index\)/);
  assert.match(app, /focusUndo/);
  assert.match(app, /data-entry-id=\{e\.id\}/);
  assert.doesNotMatch(app, /Entry removed\. Your totals are up to date/);
  assert.match(css, /\.quick-add-snackbar-dock \{[^}]*position:\s*fixed/);
  assert.match(css, /bottom:\s*calc\(80px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(app, /quick-add-snackbar-dock/);
  assert.match(app, /setSpendUndo\(null\);\s*setRemovalUndo\(null\);/);
});
