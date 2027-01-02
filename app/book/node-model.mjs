// Node model for the Today grid (Build 3 contract §2.1). Pure data and
// validation: no DOM, no React. Enums are closed. `widgetable` is always
// derived from `size`; it is never stored on its own.

export const GRID_COLUMNS = 4;
// `full` is 4×N where N is the view height in rows. Callers that know the view
// pass `viewRows`; everything else uses this default.
export const FULL_ROWS = 6;

export const NODE_SIZE_LIST = Object.freeze(["circle", "pill", "s2x2", "m4x2", "l4x4", "strip", "full"]);
export const NODE_KIND_LIST = Object.freeze([
  "left_to_spend", "coming_up", "category", "income_month", "ai_inbox",
  "spending_days", "chart_trend", "chart_breakdown", "chart_pace",
]);
// The default starter set. Charts and spending_days are offered in the "Add node" sheet only.
export const STARTER_KINDS = Object.freeze(NODE_KIND_LIST.slice(0, 5));

// Allowed sizes per kind. Listed smallest footprint first; when two sizes share a
// footprint (circle, pill) the first one listed wins when snapping a drag.
export const NODE_SIZES = Object.freeze({
  left_to_spend: Object.freeze(["circle", "pill", "s2x2", "m4x2", "l4x4"]),
  coming_up: Object.freeze(["pill", "s2x2", "m4x2", "l4x4", "strip"]),
  category: Object.freeze(["circle", "pill", "s2x2", "m4x2", "strip"]),
  income_month: Object.freeze(["circle", "pill", "s2x2", "m4x2", "strip"]),
  ai_inbox: Object.freeze(["circle", "s2x2", "m4x2", "strip", "full"]),
  spending_days: Object.freeze(["s2x2", "m4x2", "l4x4", "strip"]),
  chart_trend: Object.freeze(["s2x2", "m4x2", "l4x4", "strip"]),
  chart_breakdown: Object.freeze(["s2x2", "m4x2", "l4x4", "full"]),
  chart_pace: Object.freeze(["s2x2", "m4x2", "l4x4", "strip"]),
});

export const DEFAULT_NODE_SIZE = Object.freeze({
  left_to_spend: "s2x2",
  coming_up: "s2x2",
  category: "s2x2",
  income_month: "s2x2",
  ai_inbox: "strip",
  spending_days: "m4x2",
  chart_trend: "m4x2",
  chart_breakdown: "m4x2",
  chart_pace: "m4x2",
});

export const NODE_KIND_TITLES = Object.freeze({
  left_to_spend: "Left to spend",
  coming_up: "Coming up",
  category: "Category",
  income_month: "Income this month",
  ai_inbox: "AI inbox",
  spending_days: "Spending days",
  chart_trend: "Trend",
  chart_breakdown: "Breakdown",
  chart_pace: "Pace",
});

const FOOTPRINTS = Object.freeze({
  circle: Object.freeze({ w: 1, h: 1 }),
  pill: Object.freeze({ w: 1, h: 1 }),
  s2x2: Object.freeze({ w: 2, h: 2 }),
  m4x2: Object.freeze({ w: 4, h: 2 }),
  l4x4: Object.freeze({ w: 4, h: 4 }),
  strip: Object.freeze({ w: 4, h: 1 }),
});

const SIZE_LABELS = Object.freeze({
  circle: "Circle · 1×1",
  pill: "Pill · 1×1",
  s2x2: "S · 2×2",
  m4x2: "M · 4×2",
  l4x4: "L · 4×4",
  strip: "Strip · 4×1",
});

export const isNodeKind = (value) => typeof value === "string" && NODE_KIND_LIST.includes(value);
export const isNodeSize = (value) => typeof value === "string" && NODE_SIZE_LIST.includes(value);
export const isAllowedSize = (kind, size) => isNodeKind(kind) && NODE_SIZES[kind].includes(size);

// true: circle | s2x2 | m4x2 | l4x4. false: pill | strip | full.
export function isWidgetable(size) {
  return size === "circle" || size === "s2x2" || size === "m4x2" || size === "l4x4";
}

// Columns and rows a size covers. `full` is 4 columns by `viewRows`.
export function sizeFootprint(size, viewRows = FULL_ROWS) {
  if (size === "full") return { w: GRID_COLUMNS, h: Math.max(1, Math.floor(viewRows)) };
  const found = FOOTPRINTS[size];
  if (!found) throw new RangeError(`Unknown node size: ${String(size)}`);
  return { w: found.w, h: found.h };
}

export function sizeLabel(size, viewRows = FULL_ROWS) {
  if (size === "full") return `Full · 4×${Math.max(1, Math.floor(viewRows))}`;
  const label = SIZE_LABELS[size];
  if (!label) throw new RangeError(`Unknown node size: ${String(size)}`);
  return label;
}

const ULID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// "node_<ulid>": 10 time characters and 16 random characters.
export function newNodeId(now = Date.now()) {
  let time = Math.floor(now);
  let head = "";
  for (let i = 0; i < 10; i += 1) {
    head = ULID_ALPHABET[time % 32] + head;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let tail = "";
  for (const byte of bytes) tail += ULID_ALPHABET[byte % 32];
  return `node_${head}${tail}`;
}

const ID_PATTERN = /^node_[A-Za-z0-9_-]+$/;

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isJsonSafe(value, seen = new Set()) {
  if (value === null) return true;
  const type = typeof value;
  if (type === "string" || type === "boolean") return true;
  if (type === "number") return Number.isFinite(value);
  if (type !== "object" || seen.has(value)) return false;
  seen.add(value);
  const ok = Array.isArray(value)
    ? value.every((item) => isJsonSafe(item, seen))
    : isPlainObject(value) && Object.values(value).every((item) => isJsonSafe(item, seen));
  seen.delete(value);
  return ok;
}

const defaultLog = (message) => {
  console.warn(`[node-model] ${message}`);
};

// Returns a valid BookNode, or null after logging why the input was dropped.
export function validateNode(raw, { log = defaultLog } = {}) {
  const drop = (reason) => {
    log(`Dropped node ${typeof raw?.id === "string" ? raw.id : "(no id)"}: ${reason}`);
    return null;
  };
  if (!isPlainObject(raw)) return drop("not an object");
  if (typeof raw.id !== "string" || !ID_PATTERN.test(raw.id)) return drop("bad id");
  if (!isNodeKind(raw.kind)) return drop(`unknown kind ${JSON.stringify(raw.kind)}`);
  if (!isNodeSize(raw.size)) return drop(`unknown size ${JSON.stringify(raw.size)}`);
  if (!NODE_SIZES[raw.kind].includes(raw.size)) return drop(`size ${raw.size} is not allowed for ${raw.kind}`);
  if (!Number.isInteger(raw.col) || raw.col < 0 || raw.col >= GRID_COLUMNS) return drop("col must be 0 to 3");
  if (!Number.isInteger(raw.row) || raw.row < 0) return drop("row must be a whole number of 0 or more");
  const config = raw.config === undefined ? {} : raw.config;
  if (!isPlainObject(config) || !isJsonSafe(config)) return drop("config is not JSON-safe");
  const next = { ...config };
  if (raw.kind === "category") {
    const categoryId = config.categoryId ?? null;
    if (categoryId !== null && typeof categoryId !== "string") return drop("category needs config.categoryId as a string");
    next.categoryId = categoryId; // null means "not chosen yet"
  }
  const { w } = sizeFootprint(raw.size);
  return {
    id: raw.id,
    kind: raw.kind,
    col: Math.min(raw.col, GRID_COLUMNS - w),
    row: raw.row,
    size: raw.size,
    widgetable: isWidgetable(raw.size),
    config: next,
  };
}

// Validates a saved list. Invalid and duplicate-id entries are dropped with a log line.
export function normalizeNodes(raw, { log = defaultLog } = {}) {
  if (!Array.isArray(raw)) {
    log("Dropped node list: not an array");
    return [];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const node = validateNode(item, { log });
    if (!node) continue;
    if (seen.has(node.id)) {
      log(`Dropped node ${node.id}: duplicate id`);
      continue;
    }
    seen.add(node.id);
    out.push(node);
  }
  return out;
}

export function createNode(kind, { id = newNodeId(), col = 0, row = 0, size, config = {} } = {}) {
  const node = validateNode({ id, kind, col, row, size: size ?? DEFAULT_NODE_SIZE[kind], config }, {
    log: (message) => {
      throw new RangeError(message);
    },
  });
  return node;
}

// The shape to save: `widgetable` is left out because it is re-derived on load.
export function serializeNodes(nodes) {
  return nodes.map(({ id, kind, col, row, size, config }) => ({ id, kind, col, row, size, config }));
}

// Default starter set. Positions are packed by node-layout on first render.
export function starterNodes({ categoryId = null, newId = newNodeId } = {}) {
  const plan = [
    ["left_to_spend", 0, 0, {}],
    ["coming_up", 2, 0, {}],
    ["category", 0, 2, { categoryId }],
    ["income_month", 2, 2, {}],
    ["ai_inbox", 0, 4, {}],
  ];
  return plan.map(([kind, col, row, config]) => createNode(kind, { id: newId(), col, row, config }));
}
