import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_NODE_SIZE, GRID_COLUMNS, NODE_KIND_LIST, NODE_SIZES, NODE_SIZE_LIST, STARTER_KINDS,
  createNode, isWidgetable, newNodeId, normalizeNodes, serializeNodes, sizeFootprint, sizeLabel,
  starterNodes, validateNode,
} from "../app/book/node-model.mjs";

const good = (over = {}) => ({ id: "node_A", kind: "left_to_spend", col: 0, row: 0, size: "s2x2", config: {}, ...over });
const collect = () => {
  const lines = [];
  return { lines, log: (line) => lines.push(line) };
};

test("widgetable is true for circle, s2x2, m4x2 and l4x4 only", () => {
  for (const size of ["circle", "s2x2", "m4x2", "l4x4"]) assert.equal(isWidgetable(size), true, size);
  for (const size of ["pill", "strip", "full"]) assert.equal(isWidgetable(size), false, size);
  assert.deepEqual(NODE_SIZE_LIST.filter(isWidgetable), ["circle", "s2x2", "m4x2", "l4x4"]);
});

test("widgetable is re-derived from size and a stored value is ignored", () => {
  const { log } = collect();
  const lying = validateNode(good({ kind: "coming_up", size: "strip", widgetable: true }), { log });
  assert.equal(lying.widgetable, false);
  const hidden = validateNode(good({ kind: "coming_up", size: "m4x2", widgetable: false }), { log });
  assert.equal(hidden.widgetable, true);
  assert.equal("widgetable" in serializeNodes([hidden])[0], false, "widgetable is never saved on its own");
});

test("the closed enums hold nine kinds and seven sizes, five of the kinds are the starter set", () => {
  assert.equal(NODE_KIND_LIST.length, 9);
  assert.equal(NODE_SIZE_LIST.length, 7);
  assert.deepEqual(STARTER_KINDS, ["left_to_spend", "coming_up", "category", "income_month", "ai_inbox"]);
  assert.deepEqual(Object.keys(NODE_SIZES).sort(), [...NODE_KIND_LIST].sort());
});

test("every kind lists only known sizes and its default size is one of them", () => {
  for (const kind of NODE_KIND_LIST) {
    assert.ok(NODE_SIZES[kind].length > 0, kind);
    for (const size of NODE_SIZES[kind]) assert.ok(NODE_SIZE_LIST.includes(size), `${kind} ${size}`);
    assert.ok(NODE_SIZES[kind].includes(DEFAULT_NODE_SIZE[kind]), `${kind} default`);
  }
});

test("an unknown kind or size is dropped with a log line", () => {
  const { lines, log } = collect();
  assert.equal(validateNode(good({ kind: "insights" }), { log }), null);
  assert.equal(validateNode(good({ size: "huge" }), { log }), null);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /unknown kind "insights"/);
  assert.match(lines[1], /unknown size "huge"/);
});

test("a size outside NODE_SIZES for its kind is rejected", () => {
  const { lines, log } = collect();
  assert.equal(validateNode(good({ kind: "chart_trend", size: "circle" }), { log }), null);
  assert.equal(validateNode(good({ kind: "ai_inbox", size: "l4x4" }), { log }), null);
  assert.match(lines[0], /circle is not allowed for chart_trend/);
  assert.equal(lines.length, 2);
  assert.throws(() => createNode("chart_trend", { size: "circle" }), /not allowed/);
});

test("normalizeNodes keeps valid nodes, drops invalid and duplicate ones, and logs each", () => {
  const { lines, log } = collect();
  const nodes = normalizeNodes([
    good({ id: "node_A" }),
    good({ id: "node_B", kind: "nope" }),
    good({ id: "node_A", row: 2 }),
    null,
    good({ id: "node_C", col: 1.5 }),
    good({ id: "node_D", row: -1 }),
    good({ id: "bad id" }),
    good({ id: "node_E", kind: "coming_up", col: 2, row: 2 }),
  ], { log });
  assert.deepEqual(nodes.map((node) => node.id), ["node_A", "node_E"]);
  assert.equal(lines.length, 6);
  assert.deepEqual(normalizeNodes("nope", { log }), []);
});

test("config must be JSON-safe", () => {
  const { lines, log } = collect();
  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(validateNode(good({ config: { fn: () => 1 } }), { log }), null);
  assert.equal(validateNode(good({ config: cyclic }), { log }), null);
  assert.equal(validateNode(good({ config: { n: Infinity } }), { log }), null);
  assert.equal(validateNode(good({ config: [] }), { log }), null);
  assert.equal(lines.length, 4);
  assert.deepEqual(validateNode(good({ config: { a: [1, "b", null, { c: true }] } }), { log }).config, { a: [1, "b", null, { c: true }] });
});

test("a category node carries config.categoryId, or null until one is chosen", () => {
  const { log } = collect();
  assert.equal(validateNode(good({ kind: "category", config: { categoryId: "cat_food" } }), { log }).config.categoryId, "cat_food");
  assert.equal(validateNode(good({ kind: "category", config: {} }), { log }).config.categoryId, null);
  assert.equal(validateNode(good({ kind: "category", config: { categoryId: 7 } }), { log }), null);
});

test("a column that would push a wide node off the grid is pulled back inside it", () => {
  const { log } = collect();
  assert.equal(validateNode(good({ col: 3, size: "s2x2" }), { log }).col, 2);
  assert.equal(validateNode(good({ col: 3, size: "m4x2" }), { log }).col, 0);
  assert.equal(validateNode(good({ col: 4 }), { log }), null);
});

test("footprints and labels follow the contract units", () => {
  assert.deepEqual(sizeFootprint("circle"), { w: 1, h: 1 });
  assert.deepEqual(sizeFootprint("pill"), { w: 1, h: 1 });
  assert.deepEqual(sizeFootprint("s2x2"), { w: 2, h: 2 });
  assert.deepEqual(sizeFootprint("m4x2"), { w: 4, h: 2 });
  assert.deepEqual(sizeFootprint("l4x4"), { w: 4, h: 4 });
  assert.deepEqual(sizeFootprint("strip"), { w: 4, h: 1 });
  assert.deepEqual(sizeFootprint("full", 9), { w: 4, h: 9 });
  assert.equal(GRID_COLUMNS, 4);
  assert.equal(sizeLabel("m4x2"), "M · 4×2");
  assert.equal(sizeLabel("s2x2"), "S · 2×2");
  assert.equal(sizeLabel("full", 7), "Full · 4×7");
  assert.throws(() => sizeFootprint("huge"));
});

test("node ids look like node_<ulid> and are unique", () => {
  const ids = new Set(Array.from({ length: 200 }, () => newNodeId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^node_[0-9A-HJKMNP-TV-Z]{26}$/);
});

test("the starter set is the five starter kinds, valid, in their default sizes", () => {
  const nodes = starterNodes({ categoryId: "cat_food" });
  assert.deepEqual(nodes.map((node) => node.kind), STARTER_KINDS);
  assert.equal(new Set(nodes.map((node) => node.id)).size, 5);
  assert.equal(nodes[0].size, "s2x2");
  assert.equal(nodes[0].widgetable, true);
  assert.equal(nodes[2].config.categoryId, "cat_food");
  assert.equal(nodes[4].widgetable, false, "the AI inbox strip is not a widget");
  const { lines, log } = collect();
  assert.equal(normalizeNodes(serializeNodes(nodes), { log }).length, 5);
  assert.equal(lines.length, 0);
});
