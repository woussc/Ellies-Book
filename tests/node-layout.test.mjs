import assert from "node:assert/strict";
import test from "node:test";
import {
  addNode, layoutRows, moveNode, packNodes, removeNode, resizeNode, snapCell, snapSize,
} from "../app/book/node-layout.mjs";
import { NODE_KIND_LIST, NODE_SIZES, createNode, isWidgetable, sizeFootprint, starterNodes } from "../app/book/node-model.mjs";

const node = (id, kind, col, row, size) => createNode(kind, { id: `node_${id}`, col, row, size });
const at = (nodes, id) => nodes.find((item) => item.id === `node_${id}`);
const cells = (nodes) => Object.fromEntries(nodes.map((item) => [item.id.slice(5), `${item.col},${item.row},${item.size}`]));

function assertNoOverlap(nodes) {
  const taken = new Set();
  for (const item of nodes) {
    const { w, h } = sizeFootprint(item.size);
    assert.ok(item.col >= 0 && item.col + w <= 4, `${item.id} stays inside 4 columns`);
    for (let r = item.row; r < item.row + h; r += 1) {
      for (let c = item.col; c < item.col + w; c += 1) {
        const key = `${c},${r}`;
        assert.ok(!taken.has(key), `${item.id} overlaps at ${key}`);
        taken.add(key);
      }
    }
  }
}

test("gravity lifts nodes into empty cells above them", () => {
  const packed = packNodes([
    node("A", "left_to_spend", 0, 3, "s2x2"),
    node("B", "coming_up", 2, 7, "s2x2"),
    node("C", "ai_inbox", 0, 9, "strip"),
  ]);
  assert.deepEqual(cells(packed), { A: "0,0,s2x2", B: "2,0,s2x2", C: "0,2,strip" });
});

test("gravity keeps a node's column and fills the first gap that fits", () => {
  const packed = packNodes([
    node("A", "left_to_spend", 0, 0, "s2x2"),
    node("B", "category", 3, 5, "circle"),
    node("C", "category", 3, 6, "circle"),
  ]);
  assert.deepEqual(cells(packed), { A: "0,0,s2x2", B: "3,0,circle", C: "3,1,circle" });
});

test("gravity will not slide a node sideways or let it overlap another", () => {
  const packed = packNodes([
    node("A", "left_to_spend", 0, 0, "s2x2"),
    node("B", "coming_up", 0, 0, "s2x2"),
  ]);
  assert.equal(at(packed, "A").row, 0);
  assert.equal(at(packed, "B").col, 0);
  assert.equal(at(packed, "B").row, 2);
  assertNoOverlap(packed);
});

test("packing is deterministic: row, then col, then id, whatever the input order", () => {
  const list = [
    node("Z", "category", 0, 0, "circle"),
    node("M", "category", 0, 0, "circle"),
    node("A", "category", 0, 0, "circle"),
    node("K", "category", 1, 0, "circle"),
  ];
  const forward = packNodes(list);
  const backward = packNodes([...list].reverse());
  assert.deepEqual(forward, backward);
  assert.deepEqual(forward.map((item) => item.id), ["node_A", "node_K", "node_M", "node_Z"]);
  assert.deepEqual(cells(forward), { A: "0,0,circle", K: "1,0,circle", M: "0,1,circle", Z: "0,2,circle" });
});

test("packing a packed list changes nothing, and the input is not mutated", () => {
  const input = starterNodes({ categoryId: "cat" });
  const snapshot = JSON.stringify(input);
  const once = packNodes(input);
  assert.equal(JSON.stringify(input), snapshot);
  assert.deepEqual(packNodes(once), once);
  assertNoOverlap(once);
});

test("the starter set packs into a 4-column grid with Left to spend top-left", () => {
  const packed = packNodes(starterNodes({ categoryId: null }));
  assert.deepEqual(packed.map((item) => item.kind), ["left_to_spend", "coming_up", "category", "income_month", "ai_inbox"]);
  assert.deepEqual(cells(packed.map((item) => ({ ...item, id: `node_${item.kind}` }))), {
    left_to_spend: "0,0,s2x2", coming_up: "2,0,s2x2", category: "0,2,s2x2", income_month: "2,2,s2x2", ai_inbox: "0,4,strip",
  });
});

test("reflow: expanding a 2x2 to 4x2 pushes its neighbours down and everything stays on the grid", () => {
  const start = packNodes([
    node("L", "left_to_spend", 0, 0, "s2x2"),
    node("C", "coming_up", 2, 0, "s2x2"),
    node("I", "income_month", 0, 2, "s2x2"),
    node("X", "category", 2, 2, "s2x2"),
    node("S", "ai_inbox", 0, 4, "strip"),
  ]);
  const grown = resizeNode(start, "node_L", "m4x2");
  assert.deepEqual(cells(grown), {
    L: "0,0,m4x2", C: "2,2,s2x2", I: "0,2,s2x2", X: "2,4,s2x2", S: "0,6,strip",
  });
  assertNoOverlap(grown);
  assert.equal(at(grown, "L").widgetable, true);
});

test("reflow: shrinking pulls neighbours back up", () => {
  const grown = packNodes([
    node("L", "left_to_spend", 0, 0, "m4x2"),
    node("C", "coming_up", 2, 2, "s2x2"),
  ]);
  const shrunk = resizeNode(grown, "node_L", "s2x2");
  assert.deepEqual(cells(shrunk), { L: "0,0,s2x2", C: "2,0,s2x2" });
});

test("a node that grows past the right edge shifts left to stay inside the 4 columns", () => {
  const start = packNodes([node("C", "coming_up", 2, 0, "s2x2")]);
  const grown = resizeNode(start, "node_C", "m4x2");
  assert.deepEqual(cells(grown), { C: "0,0,m4x2" });
});

test("resizing to a size the kind does not allow returns the list untouched", () => {
  const start = packNodes([node("A", "chart_trend", 0, 0, "m4x2")]);
  assert.equal(resizeNode(start, "node_A", "circle"), start);
  assert.equal(resizeNode(start, "node_missing", "s2x2"), start);
  assert.equal(resizeNode(start, "node_A", "huge"), start);
});

test("resizing flips widgetable with the size", () => {
  const start = packNodes([node("A", "coming_up", 0, 0, "s2x2")]);
  const strip = resizeNode(start, "node_A", "strip");
  assert.equal(at(strip, "A").widgetable, false);
  assert.equal(at(resizeNode(strip, "node_A", "l4x4"), "A").widgetable, true);
});

test("move: the dropped node keeps its cell and the occupant is pushed aside", () => {
  const start = packNodes([
    node("A", "left_to_spend", 0, 0, "s2x2"),
    node("B", "coming_up", 2, 0, "s2x2"),
    node("C", "income_month", 0, 2, "s2x2"),
  ]);
  const moved = moveNode(start, "node_C", 0, 0);
  assert.deepEqual(cells(moved), { C: "0,0,s2x2", A: "0,2,s2x2", B: "2,0,s2x2" });
  assertNoOverlap(moved);
});

test("move: dropping into empty space far below is pulled up by gravity", () => {
  const start = packNodes([node("A", "left_to_spend", 0, 0, "s2x2"), node("B", "coming_up", 2, 0, "s2x2")]);
  assert.deepEqual(cells(moveNode(start, "node_B", 2, 9)), { A: "0,0,s2x2", B: "2,0,s2x2" });
});

test("move: the column is clamped so a wide node stays on the grid", () => {
  const start = packNodes([node("A", "left_to_spend", 0, 0, "s2x2")]);
  assert.deepEqual(cells(moveNode(start, "node_A", 3, 0)), { A: "2,0,s2x2" });
  assert.equal(moveNode(start, "node_missing", 1, 1), start);
});

test("add puts the node in the first gap it fits, or at the bottom", () => {
  const start = packNodes([node("A", "left_to_spend", 0, 0, "s2x2")]);
  assert.deepEqual(cells(addNode(start, node("B", "coming_up", 0, 0, "s2x2"))), { A: "0,0,s2x2", B: "0,2,s2x2" });
  const gap = addNode(start, node("C", "category", 3, 0, "circle"));
  assert.deepEqual(cells(gap), { A: "0,0,s2x2", C: "3,0,circle" });
  assert.equal(addNode(start, node("A", "coming_up", 0, 0, "s2x2")), start, "a repeated id is ignored");
});

test("remove closes the gap", () => {
  const start = packNodes([
    node("A", "left_to_spend", 0, 0, "m4x2"),
    node("B", "coming_up", 0, 2, "s2x2"),
    node("C", "income_month", 0, 4, "s2x2"),
  ]);
  assert.deepEqual(cells(removeNode(start, "node_A")), { B: "0,0,s2x2", C: "0,2,s2x2" });
});

test("a full node spans the view rows; viewRows is adjustable", () => {
  const start = packNodes([node("A", "ai_inbox", 0, 0, "full"), node("Z", "category", 0, 0, "circle")], { viewRows: 5 });
  assert.equal(at(start, "Z").row, 5);
  assert.equal(layoutRows(start, 5), 6);
});

test("snapSize picks the allowed size whose footprint is nearest", () => {
  assert.equal(snapSize("left_to_spend", 2, 2), "s2x2");
  assert.equal(snapSize("left_to_spend", 3.8, 2.2), "m4x2");
  assert.equal(snapSize("left_to_spend", 4, 4.4), "l4x4");
  assert.equal(snapSize("left_to_spend", 0.6, 0.7), "circle");
  assert.equal(snapSize("coming_up", 4, 1), "strip");
  assert.equal(snapSize("ai_inbox", 4, 6), "full");
});

test("snapSize walks through the allowed sizes in order as a corner is dragged out", () => {
  const walk = (from, to, point) => {
    const seen = [];
    for (let step = 0; step <= 40; step += 1) {
      const t = from + ((to - from) * step) / 40;
      const size = snapSize("left_to_spend", ...point(t));
      if (seen.at(-1) !== size) seen.push(size);
    }
    return seen;
  };
  assert.deepEqual(walk(1, 4.4, (t) => [t, t]), ["circle", "s2x2", "l4x4"], "a diagonal drag skips 4x2");
  assert.deepEqual(walk(1.6, 4.4, (t) => [t, 2]), ["s2x2", "m4x2"], "dragging wider keeps the height");
  assert.deepEqual(walk(2, 4.4, (t) => [4, t]), ["m4x2", "l4x4"], "dragging taller keeps the width");
  assert.deepEqual(walk(4.4, 1, (t) => [t, t]), ["l4x4", "s2x2", "circle"], "dragging back in retraces the sizes");
});

test("snapSize never returns a size the kind does not allow, for any drag", () => {
  for (const kind of NODE_KIND_LIST) {
    for (let cols = 0; cols <= 8; cols += 0.5) {
      for (let rows = 0; rows <= 8; rows += 0.5) {
        assert.ok(NODE_SIZES[kind].includes(snapSize(kind, cols, rows)), `${kind} ${cols}x${rows}`);
      }
    }
  }
});

test("snapSize is deterministic on ties and safe on bad input", () => {
  assert.equal(snapSize("category", 1, 1), "circle", "circle and pill tie; the first listed wins");
  assert.equal(snapSize("left_to_spend", Number.NaN, 2), "circle");
  assert.equal(snapSize("chart_trend", -5, -5), "s2x2");
  assert.throws(() => snapSize("insights", 2, 2), /Unknown node kind/);
});

test("snapCell rounds to the nearest cell and keeps wide nodes on the grid", () => {
  assert.deepEqual(snapCell(0, 0, 100, 2), { col: 0, row: 0 });
  assert.deepEqual(snapCell(160, 240, 100, 2), { col: 2, row: 2 });
  assert.deepEqual(snapCell(149, 151, 100, 1), { col: 1, row: 2 });
  assert.deepEqual(snapCell(900, 40, 100, 2), { col: 2, row: 0 });
  assert.deepEqual(snapCell(900, 40, 100, 4), { col: 0, row: 0 });
  assert.deepEqual(snapCell(-50, -50, 100, 1), { col: 0, row: 0 });
  assert.deepEqual(snapCell(10, 10, 0, 1), { col: 0, row: 0 });
});

test("random moves and resizes never overlap, leave the grid or break widgetable", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  let nodes = packNodes(starterNodes({ categoryId: "cat" }));
  for (let i = 0; i < 300; i += 1) {
    const target = nodes[Math.floor(random() * nodes.length)];
    if (random() < 0.5) {
      nodes = moveNode(nodes, target.id, Math.floor(random() * 4), Math.floor(random() * 8));
    } else {
      const options = NODE_SIZES[target.kind];
      nodes = resizeNode(nodes, target.id, options[Math.floor(random() * options.length)]);
    }
    assertNoOverlap(nodes);
    assert.deepEqual(packNodes(nodes), nodes, `step ${i} leaves a packed grid`);
    for (const item of nodes) assert.equal(item.widgetable, isWidgetable(item.size));
  }
});

// Hot path: while a node is dragged or resized, every snapped-cell or snapped-size change
// re-runs moveNode/resizeNode (gravity included) on the whole grid. One 120 Hz frame is 8.3 ms.
test("hot path: 100 live drag/resize reflows on a 12-node grid stay well under the 8.3 ms frame", () => {
  const FRAME_MS = 1000 / 120;
  const kinds = [
    "left_to_spend", "coming_up", "category", "income_month", "ai_inbox", "spending_days",
    "chart_trend", "chart_breakdown", "chart_pace", "category", "category", "income_month",
  ];
  const base = packNodes(kinds.map((kind, i) => node(String(i).padStart(2, "0"), kind, i % 4, i, NODE_SIZES[kind].includes("s2x2") ? "s2x2" : NODE_SIZES[kind][0])));
  assert.equal(base.length, 12);

  const run = (step) => {
    const target = base[step % base.length];
    if (step % 2 === 0) {
      const { col, row } = snapCell((step * 37) % 300, (step * 53) % 700, 100, sizeFootprint(target.size).w);
      return moveNode(base, target.id, col, row);
    }
    const sizes = NODE_SIZES[target.kind];
    return resizeNode(base, target.id, sizes[step % sizes.length]);
  };

  for (let i = 0; i < 200; i += 1) run(i); // warm up the JIT so the timing reflects steady state
  const samples = [];
  for (let i = 0; i < 100; i += 1) {
    const start = performance.now();
    const next = run(i);
    samples.push(performance.now() - start);
    assertNoOverlap(next);
  }
  samples.sort((a, b) => a - b);
  const median = samples[49];
  const p95 = samples[94];
  console.log(`hot path, 100 reflows, 12 nodes: median ${median.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${samples[99].toFixed(3)} ms (frame budget ${FRAME_MS.toFixed(2)} ms)`);
  assert.ok(median < FRAME_MS / 8, `median ${median.toFixed(3)} ms is within an eighth of the frame`);
  assert.ok(p95 < FRAME_MS / 2, `p95 ${p95.toFixed(3)} ms is within half the frame`);
});
