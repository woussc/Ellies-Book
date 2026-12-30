import test from "node:test";
import assert from "node:assert/strict";
import { boardHeadingBook, distinctBoardProject } from "../app/book/board-heading-model.mjs";

test("compact Board heading drops a project name that only repeats the period", () => {
  assert.equal(distinctBoardProject("Dec 2026", "Dec 2026", "Dec 2026"), "");
  assert.equal(distinctBoardProject("December 2026", "December 2026", "Dec 2026"), "");
  assert.equal(distinctBoardProject("Dec 2026", "December 2026", "Dec 2026"), "");
});

test("compact Board heading keeps a named project distinct from the period", () => {
  assert.equal(distinctBoardProject("Tokyo Trip", "Dec 2026", "Dec 2026"), "Tokyo Trip");
  assert.equal(distinctBoardProject("Tokyo Trip", "December 2026", "Dec 2026"), "Tokyo Trip");
});

test("compact Board heading shows a matching project and book name once", () => {
  assert.equal(boardHeadingBook("December household", "December household"), "");
  assert.equal(boardHeadingBook("December household", "  december   household "), "");
  assert.equal(boardHeadingBook("Tokyo Trip", "December household"), "December household");
});
