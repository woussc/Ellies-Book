import test from "node:test";
import assert from "node:assert/strict";
import { exampleBudget, totals, serializeBook, parseBook } from "../app/book/model.mjs";
import { plannedCardId } from "../app/book/signal-model.mjs";
import {
  boardAllowedSizes, boardCardIds, boardColumns, boardGridState, boardHoles, boardSizes, boardUnit,
  incomeCardId, moveBoardCard, nearestBoardSize, packBoard, saveBoardGrid, stepBoardSize,
} from "../app/book/board-grid.mjs";

const overlaps = layout => layout.some((a, i) => layout.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
const inside = (layout, columns) => layout.every(item => item.x >= 0 && item.y >= 0 && item.x + item.w <= columns);
const frames = layout => layout.every(item => Object.values(boardSizes).some(size => size.w === item.w && size.h === item.h));
// A slot is a gap when a card placed later could have used it: the 1x1 cell
// is free and an Icon appears after it in reading order.
function random(seed) { return () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; }

test("five fixed sizes match the iOS widget families", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(boardSizes).map(([key, size]) => [key, [size.w, size.h, size.widget]])), {
    icon: [1, 1, "accessoryCircular"], pill: [2, 1, "accessoryRectangular"], small: [2, 2, "systemSmall"],
    medium: [4, 2, "systemMedium"], large: [4, 4, "systemLarge"],
  });
});

test("slots are square and columns step 4, 8, 12", () => {
  assert.deepEqual([320, 390, 639, 640, 768, 1039, 1040, 1440].map(boardColumns), [4, 4, 4, 8, 8, 8, 12, 12]);
  assert.equal(boardUnit(358, 4), 77.5);
  assert.equal(boardUnit(4000, 12), (1280 - 16 * 11) / 12);
});

test("Budget stays Medium or Large and never becomes an icon", () => {
  assert.deepEqual(boardAllowedSizes("budget"), ["medium", "large"]);
  assert.equal(nearestBoardSize("budget", 1, 1, 12), "medium");
  assert.equal(stepBoardSize("budget", "large"), "medium");
  assert.ok(!boardAllowedSizes(plannedCardId).includes("large"));
});

test("the default board packs without gaps or overlap on every screen", () => {
  const budget = exampleBudget(), { order, sizes } = boardGridState(budget);
  assert.deepEqual(order, boardCardIds(budget));
  assert.equal(order.at(-1), incomeCardId);
  for (const columns of [4, 8, 12]) {
    const layout = packBoard(order, sizes, columns);
    assert.ok(!overlaps(layout) && inside(layout, columns) && frames(layout), `columns ${columns}`);
  }
  const desktop = packBoard(order, sizes, 12);
  assert.deepEqual(desktop.find(item => item.i === "budget"), { i: "budget", x: 0, y: 0, w: 4, h: 2 });
});

test("an unarranged board tiles a solid block and sizes cards to their content", () => {
  const base = exampleBudget(), categories = boardCardIds(base).slice(1, -2), entry = base.expenses[0];
  for (const counts of [[0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [7, 7, 7, 7, 7], [7, 2, 0, 1, 3], [0, 7, 2, 0, 0]]) {
    const expenses = categories.flatMap((id, i) => Array.from({ length: counts[i] ?? 0 }, (_, n) => ({ ...entry, id: `${id}-${n}`, categoryId: id })));
    const budget = { ...base, expenses };
    for (const columns of [4, 8, 12]) {
      const { order, sizes } = boardGridState(budget, columns), layout = packBoard(order, sizes, columns);
      assert.equal(boardHoles(layout, columns), 0, `${counts} on ${columns} columns leaves no empty slot`);
      assert.ok(!overlaps(layout) && inside(layout, columns));
      categories.forEach((id, i) => {
        if ((counts[i] ?? 0) < 2) assert.ok(["small", "pill"].includes(sizes[id]), "a card with nothing to list has no list");
        if ((counts[i] ?? 0) < 4) assert.notEqual(sizes[id], "large", "Large needs entries to fill it");
      });
      assert.equal(sizes.budget, "medium");
    }
  }
});

test("sizes the user chose are kept when the rest of the board tiles", () => {
  const base = exampleBudget(), first = boardGridState(base, 4);
  const saved = saveBoardGrid(base, { order: first.order, sizes: { ...first.sizes, budget: "large" } });
  for (const columns of [4, 8, 12]) assert.deepEqual(boardGridState(saved, columns).sizes, { ...first.sizes, budget: "large" });
});

test("clearing the saved grid returns the Board to automatic sizes", () => {
  const base = exampleBudget(), first = boardGridState(base, 4);
  const edited = saveBoardGrid(base, { order: first.order, sizes: { ...first.sizes, budget: "large" } });
  const undone = saveBoardGrid(edited, null);
  assert.equal(undone.board.folio.grid, undefined);
  for (const columns of [4, 8, 12]) assert.deepEqual(boardGridState(undone, columns), boardGridState(base, columns));
});

test("any move or resize repacks to fixed frames with no overlap, on every column count", () => {
  const next = random(7), budget = exampleBudget();
  let { order, sizes } = boardGridState(budget);
  for (let step = 0; step < 400; step++) {
    const columns = [4, 8, 12][Math.floor(next() * 3)], id = order[Math.floor(next() * order.length)];
    if (next() < .5) order = moveBoardCard(order, sizes, columns, id, Math.floor(next() * columns), Math.floor(next() * 12));
    else sizes = { ...sizes, [id]: nearestBoardSize(id, 1 + Math.floor(next() * 4), 1 + Math.floor(next() * 4), columns) };
    assert.ok(boardAllowedSizes(id).includes(sizes[id]));
    assert.deepEqual([...order].sort(), [...boardCardIds(budget)].sort());
    for (const cols of [4, 8, 12]) {
      const layout = packBoard(order, sizes, cols);
      assert.ok(!overlaps(layout) && inside(layout, cols) && frames(layout), `step ${step} columns ${cols}`);
      // First fit: no card could move to an earlier free slot.
      const first = layout.find(item => item.i === order[0]);
      assert.deepEqual([first.x, first.y], [0, 0]);
    }
  }
});

test("dropping a card on a slot lands it there when the slot can hold it", () => {
  const budget = exampleBudget(), { order, sizes } = boardGridState(budget);
  const moved = moveBoardCard(order, sizes, 12, "category-1", 0, 0);
  assert.deepEqual(packBoard(moved, sizes, 12).find(item => item.i === "category-1"), { i: "category-1", x: 0, y: 0, w: 2, h: boardSizes[sizes["category-1"]].h });
  assert.deepEqual(moveBoardCard(order, sizes, 12, "budget", 0, 0), order);
});

test("saved state is repaired and layout saves never change money", () => {
  const budget = exampleBudget(), before = JSON.stringify(totals(budget));
  const saved = saveBoardGrid(budget, { order: ["ghost", "category-1", "budget", "category-1"], sizes: { budget: "icon", "category-1": "icon", ghost: "large" } });
  const state = boardGridState(saved);
  assert.deepEqual(state.order.slice(0, 2), ["category-1", "budget"]);
  assert.equal(state.sizes.budget, "medium");
  assert.equal(state.sizes["category-1"], "icon");
  assert.ok(!("ghost" in state.sizes));
  assert.equal(JSON.stringify(totals(saved)), before);
  assert.deepEqual(saved.expenses, budget.expenses);
  assert.deepEqual(saved.categories, budget.categories);
});

test("layouts from the earlier free-form grid keep their reading order", () => {
  const budget = exampleBudget();
  const old = { ...budget, board: { order: [], sizes: {}, expanded: [], nodeOrder: [], folio: { windows: [], orders: {}, layouts: { phone: [
    { id: "budget", x: 0, y: 3, w: 4, h: 3 }, { id: "category-2", x: 0, y: 0, w: 2, h: 3 }, { id: "category-0", x: 2, y: 0, w: 2, h: 3 },
  ] } } } };
  assert.deepEqual(boardGridState(old).order.slice(0, 3), ["category-2", "category-0", "budget"]);
});

test("card sizes survive a backup round trip and bad sizes are refused", () => {
  const budget = saveBoardGrid(exampleBudget(), { order: ["budget", "category-0"], sizes: { budget: "large", "category-0": "pill" } });
  const restored = parseBook(serializeBook(budget));
  assert.deepEqual(restored.board.folio.grid, budget.board.folio.grid);
  const bad = saveBoardGrid(exampleBudget(), { order: ["budget"], sizes: { budget: "huge" } });
  assert.throws(() => parseBook(serializeBook(bad)), /Board card sizes/);
});

test("cards nobody sized re-fit around a hand-picked size, so a resize leaves no hole", () => {
  const budget = exampleBudget();
  const category = boardCardIds(budget)[1];
  for (const columns of [4, 8, 12]) {
    const auto = boardGridState(budget, columns);
    for (const size of ['icon', 'pill', 'small', 'medium', 'large']) {
      const next = boardGridState(saveBoardGrid(budget, { order: auto.order, sizes: { [category]: size } }), columns);
      assert.equal(next.sizes[category], size);
      assert.deepEqual(next.picked, { [category]: size });
      assert.equal(boardHoles(packBoard(next.order, next.sizes, columns), columns), 0, `${size} at ${columns}`);
    }
    const large = boardGridState(saveBoardGrid(budget, { order: auto.order, sizes: { budget: 'large' } }), columns);
    assert.equal(boardHoles(packBoard(large.order, large.sizes, columns), columns), 0, `Budget large at ${columns}`);
  }
});

test("any single hand-picked size on any card still tiles a solid block", () => {
  const base = exampleBudget(), ids = boardCardIds(base), categories = ids.slice(1, -2), entry = base.expenses[0];
  for (const counts of [[7, 2, 0, 0, 0], [0, 0, 0, 0, 0], [7, 7, 7, 7, 7]]) {
    const budget = { ...base, expenses: categories.flatMap((id, i) => Array.from({ length: counts[i] }, (_, n) => ({ ...entry, id: `${id}-${n}`, categoryId: id }))) };
    for (const columns of [4, 8, 12]) {
      const { order } = boardGridState(budget, columns);
      for (const id of ids) for (const size of boardAllowedSizes(id)) {
        const next = boardGridState(saveBoardGrid(budget, { order, sizes: { [id]: size } }), columns);
        assert.equal(next.sizes[id], size);
        assert.equal(boardHoles(packBoard(next.order, next.sizes, columns), columns), 0, `${id} ${size} at ${columns} with ${counts}`);
      }
    }
  }
});
