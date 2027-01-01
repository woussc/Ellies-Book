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

test("Board tools sit in a More tools overflow menu and Connect leaves the canvas", () => {
  const board = read("app/book/folio-board.tsx");
  const menu = read("app/book/board-tools-menu.tsx");
  const css = read("app/book/board-tools-menu.css");
  assert.match(board, /<BoardToolsMenu>/);
  assert.match(board, /Categories/);
  assert.doesNotMatch(board, /board-categories-controls/);
  assert.doesNotMatch(board, />Connect</);
  assert.doesNotMatch(board, />Legend</);
  assert.match(menu, /aria-label="More tools"/);
  assert.match(menu, /aria-haspopup="menu"/);
  assert.match(menu, /Escape/);
  assert.match(menu, /pointerdown/);
  assert.match(menu, /board-tools-backdrop/);
  assert.match(css, /min-width:\s*44px/);
  assert.match(css, /min-height:\s*44px/);
});

test("opened category detail uses the category name and one summary plus entries list", () => {
  const board = read("app/book/folio-board.tsx");
  assert.match(board, /<h1>\{parentName\(id\)\}<\/h1>/);
  assert.match(board, /folio-category-summary/);
  assert.match(board, /folio-category-entries/);
  assert.match(board, /id==='budget'\?sections\(budget,id\):\[\]/);
  assert.doesNotMatch(board, /<h1>\{budget\.name\}<\/h1>/);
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
