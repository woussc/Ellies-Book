import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Bold IA Phase 2 rebuilds navigation to Today, Plan, centre +, and Insights", () => {
  const ia = read("docs/design/information-architecture.md");
  const app = read("app/book/budget-app.tsx");
  const css = read("app/book/quick-add.css");
  assert.match(ia, /Today · Plan · \+ · Insights · Profile/);
  assert.match(ia, /principles\.md/);
  assert.match(app, /\{ id: "home", label: "Today", short: "Today", icon: "home" \}/);
  assert.match(app, /\{ id: "plan", label: "Plan", short: "Plan", icon: "calendar" \}/);
  assert.match(app, /\{ id: "spend", label: "Insights", short: "Insights", icon: "insights" \}/);
  assert.doesNotMatch(app, /\{ id: "activity", label: "Activity"/);
  assert.doesNotMatch(app, /short: "Board"/);
  assert.doesNotMatch(app, /short: "Entries"/);
  assert.match(app, /calendar: <><rect /);
  assert.match(app, /insights: <><path d="M4 19V9/);
  assert.match(app, /<nav aria-label="Main navigation">\s*\{desktopNav\(pages\[0\]\)\}\s*\{desktopNav\(pages\[1\]\)\}\s*\{launchSpend\(\)\}\s*\{desktopNav\(pages\[2\]\)\}/);
  assert.match(app, /<nav className="mobile-nav"[^>]*>[\s\S]*\{phoneNav\(pages\[0\]\)\}[\s\S]*\{phoneNav\(pages\[1\]\)\}[\s\S]*\{launchSpend\(true\)[^}]*\}[\s\S]*\{phoneNav\(pages\[2\]\)\}/);
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  assert.match(app, /aria-label=\{p\.short\}/);
  assert.match(app, /min-height: var\(--tap-min\)|className=\{navigationPage === p\.id \? "nav-item active"/);
});

test("Activity stays behind Settings and returns to Today", () => {
  const profile = read("app/book/account-pages.tsx");
  const app = read("app/book/budget-app.tsx");
  assert.match(profile, />Activity</);
  assert.match(profile, /Back to Today/);
  assert.doesNotMatch(profile, /Back to Board/);
  assert.match(app, /onBoard=\{\(\)=>go\("home"\)\}/);
  assert.match(app, /onActivity=\{\(\) => go\("activity"\)\}/);
});

test("Today keeps the hero and adds recent paid spends", () => {
  const board = read("app/book/folio-board.tsx");
  const css = read("app/book/folio-board.css");
  const cards = read("app/book/board-grid.css");
  assert.match(board, /<BoardHero budget=\{budget\} askYourAi=\{askYourAi\}\/>/);
  assert.match(board, /Recent spends/);
  assert.match(board, /See all in Insights/);
  assert.match(board, /status==="paid"/);
  assert.match(board, /slice\(0,\s*5\)/);
  assert.match(css, /\.today-recent-spends/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(cards, /\.board-grid \.bg-small \.bg-title\{[^}]*width:100%/);
  assert.match(cards, /overflow:\s*hidden/);
});

test("Plan owns bills still to pay, planned spends, allocations, income, and carry-over", () => {
  const app = read("app/book/budget-app.tsx");
  assert.match(app, /Budget for this period/);
  assert.match(app, /Edit budget/);
  assert.match(app, /Categories &amp; allocations/);
  assert.match(app, /Bills still to pay/);
  assert.match(app, /Planned spends/);
  assert.match(app, /Income streams/);
  assert.match(app, /Carry over &amp; repeats/);
  assert.match(app, /Mark as paid/);
  assert.match(app, /Mark as committed/);
});

test("Insights collapses filters so history can sit above the fold", () => {
  const app = read("app/book/budget-app.tsx");
  const ui = read("app/book/ask-your-ai.tsx");
  const timeline = read("app/book/spending-timeline.tsx");
  assert.match(app, /"Insights"/);
  assert.match(app, /Share snapshot|shareSnapshot/);
  assert.match(app, /aria-expanded=\{insightsFiltersOpen\}/);
  assert.match(app, />\s*Filters/);
  assert.match(app, /insights-filter-count/);
  assert.match(app, /insightsFiltersOpen &&/);
  assert.match(ui, /Share snapshot/);
  assert.match(timeline, /Entries view/);
});
