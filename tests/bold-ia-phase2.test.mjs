import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Build 3 navigation is Today, centre + and Plan, with Insights reached from Today", () => {
  const ia = read("docs/design/information-architecture.md");
  const app = read("app/book/budget-app.tsx");
  const bar = read("app/book/bottom-bar.tsx");
  assert.match(ia, /Today · \+ · Plan/);
  assert.match(ia, /principles\.md/);
  assert.match(app, /<BottomBar/);
  assert.match(app, /<TopChrome/);
  assert.doesNotMatch(app, /\{ id: "spend", label: "Insights"/);
  assert.doesNotMatch(app, /\{ id: "activity", label: "Activity"/);
  assert.doesNotMatch(app, /short: "Board"/);
  assert.doesNotMatch(app, /short: "Entries"/);
  assert.doesNotMatch(bar, /Insights/);
  assert.match(bar, /aria-label="Add a spend"/);
  // The Cards view has no text link to the entries list. It opens from the + hold menu (Income) and the Plan rows.
  assert.doesNotMatch(app, /onOpenEntries/);
  assert.match(app, /onAddIncome=\{\(\) => \{ setEntriesSegment\("Income"\); go\("spend"\); \}\}/);
  assert.match(app, /calendar: <><rect /);
  assert.match(app, /insights: <><path d="M4 19V9/);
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

test("Today keeps Left to spend and the spending-days card", () => {
  const today = read("app/book/tabcheck-today.tsx");
  const app = read("app/book/budget-app.tsx");
  const cards = read("app/book/board-grid.css");
  assert.match(app, /<TabCheckToday/);
  assert.match(today, /data-testid="board-hero"/);
  assert.match(today, /aria-label="Spending days"/);
  assert.match(today, /aria-label="Coming up"/);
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
