import { round, totals } from './model.mjs';
import { parentId, sectionEntries } from './folio-model.mjs';

export const displayLabels = {
  values: 'Values', allocation: 'Allocation', split: 'Paid / committed split',
  ring: 'Ring', comparison: 'Comparison', history: 'Paid history',
};

export function signalOptions(owner, section) {
  if (section) return section === 'paid' || section === 'spending' || section === 'entries'
    ? ['values', 'comparison', 'history'] : section === 'planned' || section === 'committed'
      ? ['values', 'comparison'] : ['values'];
  return ['values', owner === 'budget' ? 'allocation' : 'split', 'ring', 'comparison', 'history'];
}

export function signalDisplay(budget, viewport, owner, section, source = parentId(owner)) {
  const value = budget.board?.folio?.displays?.[viewport]?.[source];
  if (signalOptions(owner, section).includes(value)) return value;
  if (section) return 'values';
  if (owner === 'budget') return 'allocation';
  const name = budget.categories.find(category => category.id === owner)?.name;
  return categoryKind(name) === 'home' ? 'ring' : categoryKind(name) === 'everyday' ? 'comparison' : 'values';
}

export function signalData(budget, owner, section) {
  const summary = totals(budget, owner === 'budget' ? undefined : owner);
  const entries = sectionEntries(budget, owner, section ?? 'entries');
  const approved = budget.budgetSet === false ? null : budget.total;
  const planned = round(sectionEntries(budget, owner, 'planned').reduce((sum, entry) => sum + entry.amount, 0));
  const paid = summary.spent, committed = summary.committed, exposure = round(paid + committed);
  const left = approved === null ? null : summary.left;
  return { approved, planned, paid, committed, exposure, left, count: entries.length };
}

export function categoryKind(name = '') {
  const word = name.trim().toLowerCase();
  if (/^home\b/.test(word)) return 'home';
  if (/^(everyday|food|groceries)\b/.test(word)) return 'everyday';
  if (/^travel\b/.test(word)) return 'travel';
  if (/^together\b/.test(word)) return 'together';
  return 'category';
}

export function comparisonRows(budget, owner, section = 'paid') {
  if (owner === 'budget' && section === 'paid') return budget.categories.map(category => ({
    id: category.id, label: category.name, amount: totals(budget, category.id).spent, stage: 'paid',
  })).filter(row => row.amount > 0);
  return sectionEntries(budget, owner, section).map(entry => ({
    id: entry.id, label: entry.description, amount: entry.amount, stage: entry.status,
  }));
}

export function paidHistory(budget, owner) {
  const entries = sectionEntries(budget, owner, 'paid');
  const withinPeriod = date => (!budget.startDate || date >= budget.startDate) && (!budget.endDate || date <= budget.endDate);
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
  if (entries.some(entry => !validDate(entry.date) || !withinPeriod(entry.date))) return null;
  const byDate = new Map();
  for (const entry of entries) byDate.set(entry.date, round((byDate.get(entry.date) ?? 0) + entry.amount));
  if (byDate.size < 2) return null;
  let amount = 0;
  const points = [...byDate.keys()].sort().map(date => ({ date, amount: amount = round(amount + byDate.get(date)) }));
  return { start: budget.startDate || points[0].date, end: budget.endDate || points.at(-1).date, points, amount };
}

export function signalSegments(data, budget) {
  if (budget ? !data.approved : !data.exposure) return null;
  const max = budget ? Math.max(data.approved, data.exposure) : data.exposure;
  const segments = [['paid', data.paid], ['committed', data.committed]];
  if (budget) segments.push(['left', Math.max(0, data.left)]);
  return { segments, max, limit: budget && data.approved < max ? data.approved / max : null };
}

export function signalRects(ids, phone, heights, travel) {
  const height = id => heights[id] ?? 1;
  const rect = (id, x, y, w, h = height(id)) => ({ id, x, y, w, h, heightEdited:false });
  const side = ids.includes(travel) ? travel : undefined;
  const initial = phone ? [rect('budget',0,0,4)] :
    [rect('budget',0,0,side ? 8 : 12,Math.max(height('budget'),side ? height(side) : 1)),
      ...(side ? [rect(side,8,0,4,Math.max(height('budget'),height(side)))] : [])];
  const others = phone ? ids : ids.filter(id => id !== side), perRow = phone ? 2 : 3, span = phone ? 2 : 4;
  let y = initial[0].h;
  for(let i = 0; i < others.length; i += perRow) {
    const row = others.slice(i,i+perRow), h = Math.max(...row.map(height));
    row.forEach((id,index) => initial.push(rect(id,index*span,y,span,h)));
    y += h;
  }
  return initial;
}

export function signalRing(data, budget) {
  if (budget) return data.approved > 0 && data.left >= 0 ? { amount: data.left, basis: data.approved } : null;
  return data.exposure > 0 ? { amount: data.paid, basis: data.exposure } : null;
}

export function safeDisplay(budget, owner, choice) {
  const project = owner === 'budget', data = signalData(budget, owner);
  if (choice === 'ring' && !signalRing(data,project))
    return project && data.approved > 0 && data.left < 0 ? 'allocation' : 'values';
  if ((choice === 'allocation' || choice === 'split') && !signalSegments(data,project)) return 'values';
  if (choice === 'comparison' && !comparisonRows(budget,owner).length) return 'values';
  if (choice === 'history' && !paidHistory(budget,owner)) return 'values';
  return choice;
}

export function usableCardColor(color = '') {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return false;
  const [r, g, b] = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
  const min = Math.min(r, g, b), max = Math.max(r, g, b), delta = max - min;
  if (delta < 12 || delta / max < .28) return true;
  const hue = ((r === max ? (g - b) / delta : g === max ? 2 + (b - r) / delta : 4 + (r - g) / delta) * 60 + 360) % 360;
  return hue >= 165 && hue < 345;
}
