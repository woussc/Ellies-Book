// Board hero post-save feedback helpers. Currency stays on the shared
// quickAddMoney seam so Undo and spend deltas match the rest of the book.
import { round } from "./model.mjs";
import { quickAddMoney } from "./quick-add-model.mjs";

export function spendDeltaLabel(delta) {
  const amount = round(Number(delta) || 0);
  if (!amount) return "";
  const sign = amount < 0 ? "−" : "+";
  return `${sign}${quickAddMoney(Math.abs(amount))}`;
}

export function heroFitText(value, left, pulse) {
  if (!pulse || pulse.left !== left) return value;
  const start = quickAddMoney(round(left - pulse.delta));
  return start.length > value.length ? start : value;
}
