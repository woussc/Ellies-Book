import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { money } from "../app/book/model.mjs";
import { heroFitText, spendDeltaLabel } from "../app/book/board-hero-feedback.mjs";
import { applyQuickAdd, leftToSpendDelta, quickAddMoney, undoQuickAdd } from "../app/book/quick-add-model.mjs";
import { blankBudget, totals } from "../app/book/model.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function book() {
  return {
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
    expenses: [],
  };
}

test("BoardHero wires AnimatedLeft and SpendDelta beside the remaining figure", () => {
  const hero = read("app/book/board-hero.tsx");
  const css = read("app/book/board-hero.css");
  assert.match(hero, /from "\.\/quick-add-feedback"/);
  assert.match(hero, /AnimatedLeft/);
  assert.match(hero, /SpendDelta/);
  assert.match(hero, /board-hero-value-row/);
  assert.match(hero, /showPulse \? <AnimatedLeft value=\{left\} \/> : value/);
  assert.match(hero, /\{showPulse && <SpendDelta \/>\}/);
  assert.match(hero, /style=\{fit\(showPulse \? heroFitText\(value, left, pulse\) : value\)\}/);
  assert.match(hero, /data-testid="board-hero"/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*display: flex/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*flex-wrap: wrap/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*align-items: baseline/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*column-gap: 8px/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*row-gap: 4px/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*max-width: 100%/);
  assert.doesNotMatch(css, /:has\(\.quick-add-delta\)/);
  assert.doesNotMatch(css, /100cqw - 128px - 76px/);
  assert.doesNotMatch(css, /100cqw - 112px - 72px/);
  assert.doesNotMatch(css, /100cqw - 28px - 68px/);
  assert.match(css, /min-height: 44px/);
});

test("BoardHero hides the spend delta when the budget is unset or over", () => {
  const hero = read("app/book/board-hero.tsx");
  const feedback = read("app/book/quick-add-feedback.tsx");
  assert.match(hero, /const showPulse = !unset && !over/);
  assert.match(hero, /unset \? "Not set" : over \? money\(Math\.abs\(left\)\) : money\(left\)/);
  assert.match(hero, /\{showPulse \? <AnimatedLeft value=\{left\} \/> : value\}/);
  assert.match(hero, /\{showPulse && <SpendDelta \/>\}/);
  assert.doesNotMatch(hero, /over \?[\s\S]{0,80}<SpendDelta/);
  assert.match(feedback, /if \(!pulse \|\| pulse\.delta === 0 \|\| pulse\.left < 0\) return null/);
});

test("reduced motion snaps the hero figure and keeps one delta motion rule", () => {
  const feedback = read("app/book/quick-add-feedback.tsx");
  const heroCss = read("app/book/board-hero.css");
  const quickCss = read("app/book/quick-add.css");
  const app = read("app/book/budget-app.tsx");
  assert.match(feedback, /prefers-reduced-motion: reduce/);
  assert.match(feedback, /if \(!token \|\| prefersReducedMotion\(\)\) return/);
  assert.match(feedback, /const amount = !token \|\| prefersReducedMotion\(\) \? value/);
  assert.match(quickCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*animation: none/);
  assert.match(quickCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*transition: none/);
  assert.doesNotMatch(heroCss, /prefers-reduced-motion/);
  assert.doesNotMatch(heroCss, /\.quick-add-delta \{[\s\S]*animation:/);
  assert.match(app, /if \(!spendPulse\) return;\s*const id = setTimeout\(\(\) => setSpendPulse\(null\), 4500\);/);
  assert.doesNotMatch(app, /animationend|onAnimationEnd/);
  assert.match(feedback, /if \(!pulse \|\| pulse\.delta === 0 \|\| pulse\.left < 0\) return null/);
});

test("hero pulse amounts use the same book currency formatter as money()", () => {
  const hero = read("app/book/board-hero.tsx");
  const feedback = read("app/book/quick-add-feedback.tsx");
  const model = read("app/book/quick-add-model.mjs");
  const helpers = read("app/book/board-hero-feedback.mjs");
  assert.match(model, /export function quickAddMoney\(amount\) \{\s*return money\(round\(Number\(amount\) \|\| 0\)\);/);
  assert.match(feedback, /return <>\{quickAddMoney\(amount\)\}<\/>/);
  assert.match(feedback, /spendDeltaLabel\(pulse\.delta\)/);
  assert.match(helpers, /quickAddMoney\(Math\.abs\(amount\)\)/);
  assert.match(hero, /heroFitText\(value, left, pulse\)/);
  for (const amount of [0, 12.4, 3196.1, 1_000_000_000, -12.4]) {
    assert.equal(quickAddMoney(amount), money(amount));
  }
  assert.equal(quickAddMoney(12.4), "$12.40");
});

test("spend and Undo deltas format with the matching sign and book currency", () => {
  const before = book();
  const saved = applyQuickAdd(before, {
    id: "spend-1",
    amount: 12.4,
    label: "Coffee",
    categoryId: before.categories[1].id,
    date: "2026-12-21",
  });
  const spendDelta = leftToSpendDelta(before, saved);
  assert.equal(spendDelta, -12.4);
  assert.equal(spendDeltaLabel(spendDelta), "−$12.40");

  const undone = undoQuickAdd(saved, "spend-1");
  const undoDelta = leftToSpendDelta(saved, undone);
  assert.equal(undoDelta, 12.4);
  assert.equal(spendDeltaLabel(undoDelta), "+$12.40");
  assert.equal(spendDeltaLabel(-12345), "−$12,345.00");
  assert.equal(spendDeltaLabel(1_000_000), "+$1,000,000.00");
  assert.equal(spendDeltaLabel(0), "");
});

test("heroFitText keeps the longer start or settle figure for spend and Undo", () => {
  const settledSpend = money(987.6);
  const spendPulse = { delta: -12.4, left: 987.6, token: 1 };
  assert.equal(heroFitText(settledSpend, 987.6, spendPulse), money(1000));
  assert.equal(heroFitText(settledSpend, 987.6, spendPulse).length, money(1000).length);

  const settledUndo = money(5000);
  const undoPulse = { delta: 12.4, left: 5000, token: 2 };
  assert.equal(heroFitText(settledUndo, 5000, undoPulse), settledUndo);
  assert.ok(money(4987.6).length <= settledUndo.length);

  const wideSpend = money(9876.55);
  const widePulse = { delta: -123.45, left: 9876.55, token: 3 };
  assert.equal(heroFitText(wideSpend, 9876.55, widePulse), money(10000));
  assert.ok(money(10000).length > wideSpend.length);

  assert.equal(heroFitText(money(4987.6), 4987.6, null), money(4987.6));
  assert.equal(heroFitText(money(4987.6), 4987.6, { delta: -12.4, left: 100, token: 4 }), money(4987.6));
  assert.equal(totals(book()).left, 5000);
});

test("Quick Add save and undo still publish the spend pulse BoardHero reads", () => {
  const app = read("app/book/budget-app.tsx");
  assert.match(app, /<SpendPulseProvider pulse=\{spendPulse\}>/);
  assert.match(app, /setSpendPulse\(\{ delta, left: totals\(next\)\.left, token: Date\.now\(\) \}\)/);
  assert.match(app, /setSpendPulse\(\{ delta: leftToSpendDelta\(budget, next\), left: totals\(next\)\.left, token: Date\.now\(\) \}\)/);
});
