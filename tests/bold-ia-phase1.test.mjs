import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("IA docs keep naming contracts and point destination IA at principles", () => {
  const ia = read("docs/design/information-architecture.md");
  const principles = read("docs/design/principles.md");
  for (const text of [
    "Today · Plan · + · Insights · Profile",
    "Left to spend",
    "Subscription",
    "Ask your AI",
    "Share snapshot",
    "44×44px",
    "principles.md",
  ]) assert.ok(ia.includes(text), text);
  assert.match(principles, /The current three bottom buttons are one answer to this, not the rule itself/);
  assert.match(principles, /no browser tests for them unless the owner asks/);
});

test("Today keeps Capture, To check, and Check-ins on the canvas and Connect in Settings", () => {
  const app = read("app/book/budget-app.tsx");
  const today = read("app/book/tabcheck-today.tsx");
  const profile = read("app/book/account-pages.tsx");
  assert.match(app, /<TabCheckToday/);
  assert.match(app, />Capture</);
  assert.match(app, /aria-label=\{queue\.count > 0 \? `To check \$\{queue\.count\}` : "To check"\}/);
  assert.match(app, /<CheckInsBoard /);
  assert.match(today, /extras/);
  assert.doesNotMatch(today, />Connect</);
  assert.doesNotMatch(today, />Legend</);
  assert.match(profile, />AI services</);
  assert.match(profile, />Legend</);
});

test("opened category detail uses the category name and one entries stream", () => {
  const today = read("app/book/tabcheck-today.tsx");
  assert.match(today, /stream\.categoryName/);
  assert.match(today, /tc-bar__title/);
  assert.match(today, /stream\.bucketLabel/);
  assert.doesNotMatch(today, /<h1>\{budget\.name\}<\/h1>/);
});

test("Settings uses Subscription and leftover budget copy stays Left to spend", () => {
  const profile = read("app/book/account-pages.tsx");
  const books = read("app/book/library-pages.tsx");
  assert.match(profile, /<h2>Subscription<\/h2>/);
  assert.match(profile, /aria-label="Subscription"/);
  assert.doesNotMatch(profile, /Your plan/);
  assert.match(books, /Left to spend/);
  assert.doesNotMatch(books, /Left to commit/);
});
