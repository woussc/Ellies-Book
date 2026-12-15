// Board card grid: a fixed set of card sizes on square slots, saved as card
// order plus size. Positions are never stored; they are packed for whatever
// column count the screen has, so one layout fits every screen and gaps close.
//
// Collision, sorting and the Compactor contract come from react-grid-layout's
// pure core (MIT). The dense compactor below is the Control Center rule: walk
// the cards in order and give each the first free slot that fits.
import { getFirstCollision, sortLayoutItemsByRowCol } from 'react-grid-layout/core';
import { boardLayout } from './board-model.mjs';
import { folioView, folioCategories } from './folio-model.mjs';
import { plannedCardId } from './signal-model.mjs';

export const incomeCardId = 'income';
export const boardGap = 16;

// [columns, rows]. Small, Medium and Large are the iOS Home Screen widget
// families; Pill and Icon are the Lock Screen rectangular and circular ones.
export const boardSizes = {
  icon: { w: 1, h: 1, label: 'Icon', widget: 'accessoryCircular' },
  pill: { w: 2, h: 1, label: 'Pill', widget: 'accessoryRectangular' },
  small: { w: 2, h: 2, label: 'Small', widget: 'systemSmall' },
  medium: { w: 4, h: 2, label: 'Medium', widget: 'systemMedium' },
  large: { w: 4, h: 4, label: 'Large', widget: 'systemLarge' },
};
export const boardSizeOrder = ['icon', 'pill', 'small', 'medium', 'large'];

export function boardColumns(width) {
  return width < 640 ? 4 : width < 1040 ? 8 : 12;
}

// The widest a slot may grow before the grid stops stretching.
export function boardMaxWidth(columns) {
  return columns === 4 ? 520 : columns === 8 ? 1040 : 1280;
}

export function boardUnit(width, columns) {
  return (Math.min(width, boardMaxWidth(columns)) - boardGap * (columns - 1)) / columns;
}

// Budget never drops below Medium; it must not collapse to an icon.
export function boardAllowedSizes(id) {
  if (id === 'budget') return ['medium', 'large'];
  if (id === plannedCardId || id === incomeCardId) return ['icon', 'pill', 'small', 'medium'];
  return boardSizeOrder;
}

export function boardCardIds(budget) {
  return ['budget', ...folioCategories(budget).map(c => c.id), plannedCardId, incomeCardId];
}

// Sizes a card may take before anyone has arranged the Board, best first.
// A card starts at the size its content fills: a list only when there are
// entries to list, a Large only when there are enough to fill one.
function defaultChoices(budget, id) {
  if (id === 'budget') return ['medium'];
  if (id === plannedCardId || id === incomeCardId) return ['pill', 'small', 'icon'];
  const entries = budget.expenses.filter(e => e.categoryId === id).length;
  return entries >= 4 ? ['large', 'medium', 'small'] : entries >= 2 ? ['medium', 'small', 'pill'] : ['small', 'pill'];
}

const span = (size, columns) => ({ w: Math.min(columns, boardSizes[size].w), h: boardSizes[size].h });

export function boardHoles(layout, columns) {
  return columns * boardRows(layout) - layout.reduce((sum, item) => sum + item.w * item.h, 0);
}

// Default sizes are picked together so the cards tile a solid block on this
// screen: the fewest empty slots first, then the sizes nearest each card's
// content. Cards the user has sized are fixed and never changed here. The
// search is bounded so a first render stays fast on any Board: the last six
// open cards, widened to eight only if a slot is still empty.
const tiled = new Map();
function defaultSizes(budget, order, fixed, columns, hidden) {
  const shown = order.filter(id => !hidden.includes(id));
  const arranged = Object.keys(fixed).length > 0;
  // Around a hand-picked size, an unsized card may also shrink to close a slot; it never grows past what its content fills.
  const wide = id => {
    const first = defaultChoices(budget, id), top = id === plannedCardId || id === incomeCardId ? 3 : boardSizeOrder.indexOf(first[0]);
    return id === 'budget' ? first : [...first, ...boardAllowedSizes(id).filter(size => !first.includes(size) && boardSizeOrder.indexOf(size) <= top + 1)];
  };
  const choices = order.map(id => fixed[id] ? [fixed[id]] : arranged ? wide(id) : defaultChoices(budget, id));
  const key = JSON.stringify([columns, order, choices, hidden]);
  if (tiled.has(key)) return tiled.get(key);
  const flexible = order.map((id, i) => i).filter(i => choices[i].length > 1 && shown.includes(order[i]));
  const pick = choices.map(() => 0);
  let best = null, bestCost = Infinity, open = [];
  const search = depth => {
    if (depth === open.length) {
      const sizes = Object.fromEntries(order.map((id, i) => [id, choices[i][pick[i]]]));
      const cost = boardHoles(packBoard(shown, sizes, columns), columns) * 100 + pick.reduce((sum, n) => sum + n * n, 0);
      if (cost < bestCost) { best = sizes; bestCost = cost; }
      return;
    }
    for (let n = 0; n < choices[open[depth]].length; n++) { pick[open[depth]] = n; search(depth + 1); }
    pick[open[depth]] = 0;
  };
  for (const reach of arranged ? [4, 6] : [6, 8]) {
    open = flexible.slice(-reach);
    search(0);
    if (bestCost < 100 || flexible.length <= reach) break;
  }
  if (tiled.size > 50) tiled.clear();
  tiled.set(key, best);
  return best;
}

function legacyOrder(layouts = {}) {
  const rects = [layouts.phone, layouts.web, layouts['web:tablet']].find(l => Array.isArray(l) && l.length);
  return rects ? [...rects].sort((a, b) => a.y - b.y || a.x - b.x).map(r => r.id) : [];
}

// Saved state, repaired against the cards that exist today: unknown ids are
// dropped, new cards join at the end, and a size a card may not use falls
// back to a default for this screen. Layouts saved by the earlier free-form grid keep
// their reading order.
export function boardGridState(budget, columns = 12) {
  const view = folioView(budget), ids = boardCardIds(budget), saved = view.grid;
  const wanted = (saved?.order?.length ? saved.order : legacyOrder(view.layouts)).filter((id, i, all) => ids.includes(id) && all.indexOf(id) === i);
  const order = [...wanted, ...ids.filter(id => !wanted.includes(id))];
  const fixed = Object.fromEntries(order.filter(id => boardAllowedSizes(id).includes(saved?.sizes?.[id])).map(id => [id, saved.sizes[id]]));
  return { order, sizes: defaultSizes(budget, order, fixed, columns, view.hidden ?? []), picked: fixed };
}

// react-grid-layout Compactor: first free slot in reading order.
export const denseCompactor = {
  type: 'dense',
  allowOverlap: false,
  compact(layout, cols) {
    const placed = [];
    for (const item of sortLayoutItemsByRowCol(layout)) {
      const next = { i: item.i, x: 0, y: 0, w: Math.min(cols, item.w), h: item.h };
      while (getFirstCollision(placed, next)) {
        next.x += 1;
        if (next.x + next.w > cols) { next.x = 0; next.y += 1; }
      }
      placed.push(next);
    }
    return placed;
  },
};

// Order and sizes in, slot positions out.
export function packBoard(order, sizes, columns) {
  const seeded = order.map((id, index) => ({ i: id, x: 0, y: index, ...span(sizes[id], columns) }));
  return denseCompactor.compact(seeded, columns);
}

export function boardRows(layout) {
  return Math.max(0, ...layout.map(item => item.y + item.h));
}

// Dropping a card on a slot: take the order whose packed result puts the card
// nearest that slot. Every candidate is a full repack, so no drop can leave a
// gap or an overlap.
export function moveBoardCard(order, sizes, columns, id, x, y) {
  const rest = order.filter(other => other !== id), from = order.indexOf(id);
  let best = order, bestScore = Infinity;
  for (let index = 0; index <= rest.length; index++) {
    const candidate = [...rest.slice(0, index), id, ...rest.slice(index)];
    const at = packBoard(candidate, sizes, columns).find(item => item.i === id);
    const score = Math.abs(at.x - x) + Math.abs(at.y - y) + Math.abs(index - from) / 1000;
    if (score < bestScore) { best = candidate; bestScore = score; }
  }
  return best;
}

// The corner handle: the allowed size whose frame is nearest the dragged one.
export function nearestBoardSize(id, w, h, columns) {
  let best = boardAllowedSizes(id)[0], bestScore = Infinity;
  for (const size of boardAllowedSizes(id)) {
    const s = span(size, columns), score = Math.abs(s.w - w) + Math.abs(s.h - h);
    if (score < bestScore) { best = size; bestScore = score; }
  }
  return best;
}

export function stepBoardSize(id, size, direction = 1) {
  const allowed = boardAllowedSizes(id), index = allowed.indexOf(size);
  return allowed[(index + direction + allowed.length) % allowed.length];
}

// View state only. Money, entries and allocations are never touched here.
export function saveBoardGrid(budget, grid) {
  const board = boardLayout(budget), folio = { ...folioView(budget) };
  if (grid) folio.grid = { order: [...grid.order], sizes: { ...(grid.picked ?? grid.sizes) } };
  else delete folio.grid;
  return { ...budget, board: { ...board, folio } };
}
