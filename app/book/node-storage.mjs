// Where the Today nodes are kept. The layout sits beside the book under its own key, so the
// saved book format is untouched. The key starts with `ellies-book:`, which puts it in the
// durable copy and in JSON backups.

import { normalizeNodes, serializeNodes, starterNodes } from "./node-model.mjs";
import { packNodes } from "./node-layout.mjs";

export const nodeLayoutKey = (bookId) => `ellies-book:nodes:v1:${bookId}`;

const quiet = () => {};

export function defaultNodes(budget, options = {}) {
  return packNodes(starterNodes({ categoryId: budget.categories?.[0]?.id ?? null, ...options }));
}

// Saved nodes when there are any. A book that never saved a layout gets the five first nodes.
// A saved empty list stays empty: the person removed every node on purpose.
export function readNodeLayout(storage, budget) {
  let raw = null;
  try {
    raw = storage.getItem(nodeLayoutKey(budget.id));
  } catch {
    return defaultNodes(budget);
  }
  if (raw === null) return defaultNodes(budget);
  try {
    return packNodes(normalizeNodes(JSON.parse(raw), { log: quiet }));
  } catch {
    return defaultNodes(budget);
  }
}

// Returns false when the browser refused the write. The layout then lasts until the page closes.
export function writeNodeLayout(storage, bookId, nodes) {
  try {
    storage.setItem(nodeLayoutKey(bookId), JSON.stringify(serializeNodes(nodes)));
    return true;
  } catch {
    return false;
  }
}
