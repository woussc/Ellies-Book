import test from "node:test";
import assert from "node:assert/strict";
import { distinctBoardProject } from "../app/book/board-heading-model.mjs";

test("compact Board heading drops a project name that only repeats the period", () => {
  assert.equal(distinctBoardProject("Dec 2026", "Dec 2026", "Dec 2026"), "");
  assert.equal(distinctBoardProject("December 2026", "December 2026", "Dec 2026"), "");
  assert.equal(distinctBoardProject("Dec 2026", "December 2026", "Dec 2026"), "");
});

test("compact Board heading keeps a named project distinct from the period", () => {
  assert.equal(distinctBoardProject("Tokyo Trip", "Dec 2026", "Dec 2026"), "Tokyo Trip");
  assert.equal(distinctBoardProject("Tokyo Trip", "December 2026", "Dec 2026"), "Tokyo Trip");
});
