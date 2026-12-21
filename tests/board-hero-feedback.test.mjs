import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { money } from "../app/book/model.mjs";
import { quickAddMoney } from "../app/book/quick-add-model.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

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
  assert.match(css, /\.board-hero-value-row \{[\s\S]*flex-wrap: nowrap/);
  assert.match(css, /\.board-hero-value-row \{[\s\S]*max-width: 100%/);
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

test("reduced motion snaps the hero figure and disables delta transitions", () => {
  const feedback = read("app/book/quick-add-feedback.tsx");
  const heroCss = read("app/book/board-hero.css");
  const quickCss = read("app/book/quick-add.css");
  assert.match(feedback, /prefers-reduced-motion: reduce/);
  assert.match(feedback, /if \(!token \|\| prefersReducedMotion\(\)\) return/);
  assert.match(feedback, /const amount = !token \|\| prefersReducedMotion\(\) \? value/);
  assert.match(quickCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*animation: none/);
  assert.match(quickCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*transition: none/);
  assert.match(heroCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*animation: none/);
  assert.match(heroCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.quick-add-delta \{[\s\S]*transition: none/);
});

test("hero pulse amounts use the same book currency formatter as money()", () => {
  const hero = read("app/book/board-hero.tsx");
  const feedback = read("app/book/quick-add-feedback.tsx");
  const model = read("app/book/quick-add-model.mjs");
  assert.match(model, /export function quickAddMoney\(amount\) \{\s*return money\(round\(Number\(amount\) \|\| 0\)\);/);
  assert.match(feedback, /return <>\{quickAddMoney\(amount\)\}<\/>/);
  assert.match(feedback, /quickAddMoney\(Math\.abs\(pulse\.delta\)\)/);
  assert.match(hero, /quickAddMoney\(round\(left - pulse\.delta\)\)/);
  for (const amount of [0, 12.4, 3196.1, 1_000_000_000, -12.4]) {
    assert.equal(quickAddMoney(amount), money(amount));
  }
  assert.equal(quickAddMoney(12.4), "$12.40");
  assert.equal(`−${quickAddMoney(12.4)}`, "−$12.40");
});

test("Quick Add save and undo still publish the spend pulse BoardHero reads", () => {
  const app = read("app/book/budget-app.tsx");
  assert.match(app, /<SpendPulseProvider pulse=\{spendPulse\}>/);
  assert.match(app, /setSpendPulse\(\{ delta, left: totals\(next\)\.left, token: Date\.now\(\) \}\)/);
  assert.match(app, /setSpendPulse\(\{ delta: leftToSpendDelta\(budget, next\), left: totals\(next\)\.left, token: Date\.now\(\) \}\)/);
});
