// Pure layout for the Today node grid (Build 3 contract §2.2): 4 columns,
// gravity toward the top, and the move, resize, add and remove operations
// that re-pack the grid. No DOM, no React.
import {
  FULL_ROWS, GRID_COLUMNS, NODE_SIZES, isAllowedSize, isNodeKind, isWidgetable, sizeFootprint,
} from "./node-model.mjs";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function compareNodes(a, b) {
  if (a.row !== b.row) return a.row - b.row;
  if (a.col !== b.col) return a.col - b.col;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function columnMask(col, w) {
  return ((1 << w) - 1) << col;
}

function fits(occupied, mask, row, h) {
  for (let r = row; r < row + h; r += 1) {
    if ((occupied[r] ?? 0) & mask) return false;
  }
  return true;
}

function mark(occupied, mask, row, h) {
  for (let r = row; r < row + h; r += 1) occupied[r] = (occupied[r] ?? 0) | mask;
}

function firstFitRow(occupied, mask, h) {
  let row = 0;
  while (!fits(occupied, mask, row, h)) row += 1;
  return row;
}

function pack(nodes, viewRows, priority) {
  const occupied = [];
  const placed = [];
  const put = (node, col, row, w, h) => {
    mark(occupied, columnMask(col, w), row, h);
    placed.push({ ...node, col, row, widgetable: isWidgetable(node.size) });
  };
  let rest = [...nodes].sort(compareNodes);
  if (priority) {
    const node = rest.find((item) => item.id === priority.id);
    if (node) {
      const { w, h } = sizeFootprint(node.size, viewRows);
      put(node, clamp(priority.col, 0, GRID_COLUMNS - w), Math.max(0, priority.row), w, h);
      rest = rest.filter((item) => item !== node);
    }
  }
  for (const node of rest) {
    const { w, h } = sizeFootprint(node.size, viewRows);
    const col = clamp(node.col, 0, GRID_COLUMNS - w);
    put(node, col, firstFitRow(occupied, columnMask(col, w), h), w, h);
  }
  return placed.sort(compareNodes);
}

// Gravity. Every node keeps its column and drops to the first free row that fits,
// so nodes pack upward into empty cells. Sorted by row, col, then id; the same
// input always gives the same output, and packing a packed list changes nothing.
export function packNodes(nodes, { viewRows = FULL_ROWS } = {}) {
  return pack(nodes, viewRows, null);
}

// Puts one node at a cell first, then packs the rest around it. The node keeps
// its cell unless gravity can lift it; neighbours are pushed aside.
function packAround(nodes, id, col, row, viewRows) {
  return pack(pack(nodes, viewRows, { id, col, row }), viewRows, null);
}

export function moveNode(nodes, id, col, row, { viewRows = FULL_ROWS } = {}) {
  if (!nodes.some((node) => node.id === id)) return nodes;
  return packAround(nodes, id, col, row, viewRows);
}

// Returns the same array when the size is not allowed for the node's kind.
export function resizeNode(nodes, id, size, { viewRows = FULL_ROWS } = {}) {
  const target = nodes.find((node) => node.id === id);
  if (!target || !isAllowedSize(target.kind, size)) return nodes;
  const resized = nodes.map((node) => (node.id === id ? { ...node, size, widgetable: isWidgetable(size) } : node));
  return packAround(resized, id, target.col, target.row, viewRows);
}

// The new node goes under everything and gravity lifts it into the first gap it fits.
export function addNode(nodes, node, { viewRows = FULL_ROWS } = {}) {
  if (nodes.some((item) => item.id === node.id)) return nodes;
  const bottom = layoutRows(nodes, viewRows);
  return pack([...nodes, { ...node, row: bottom }], viewRows, null);
}

export function removeNode(nodes, id, { viewRows = FULL_ROWS } = {}) {
  return pack(nodes.filter((node) => node.id !== id), viewRows, null);
}

export function layoutRows(nodes, viewRows = FULL_ROWS) {
  let rows = 0;
  for (const node of nodes) rows = Math.max(rows, node.row + sizeFootprint(node.size, viewRows).h);
  return rows;
}

// A corner drag ends on a footprint of `dCols` × `dRows` grid cells (fractional while
// dragging). Returns the allowed size for the kind whose footprint is nearest; ties go
// to the size listed first in NODE_SIZES. The grid calls this on every pointermove.
export function snapSize(kind, dCols, dRows, { viewRows = FULL_ROWS } = {}) {
  if (!isNodeKind(kind)) throw new RangeError(`Unknown node kind: ${String(kind)}`);
  const allowed = NODE_SIZES[kind];
  if (!Number.isFinite(dCols) || !Number.isFinite(dRows)) return allowed[0];
  let best = allowed[0];
  let bestDistance = Infinity;
  for (const size of allowed) {
    const { w, h } = sizeFootprint(size, viewRows);
    const distance = (w - dCols) ** 2 + (h - dRows) ** 2;
    if (distance < bestDistance) {
      best = size;
      bestDistance = distance;
    }
  }
  return best;
}

// Nearest cell for a node whose top-left corner is at (x, y) pixels from the grid's
// top-left, where `pitch` is one cell plus one gap in pixels and `w` is its width in columns.
export function snapCell(x, y, pitch, w) {
  if (!(pitch > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return { col: 0, row: 0 };
  return { col: clamp(Math.round(x / pitch), 0, GRID_COLUMNS - w), row: Math.max(0, Math.round(y / pitch)) };
}
