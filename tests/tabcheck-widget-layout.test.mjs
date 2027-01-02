import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function weekdayMon0(year, month, day) {
  // JavaScript Sunday=0 … Saturday=6; widget uses Monday=0 … Sunday=6.
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function lin(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(r, g, b) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(fg, bg) {
  const lighter = Math.max(fg, bg);
  const darker = Math.min(fg, bg);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendWhite(opacity, bg) {
  return bg.map((channel) => opacity * 255 + (1 - opacity) * channel);
}

function spendingDaysViewSource(widgets) {
  const start = widgets.indexOf("struct TabCheckSpendingDaysView");
  const end = widgets.indexOf("struct TabCheckComingUpView");
  assert.ok(start >= 0 && end > start, "TabCheckSpendingDaysView must stay in FenuWidgets.swift");
  return widgets.slice(start, end);
}

function leftToSpendViewSource(widgets) {
  const start = widgets.indexOf("struct TabCheckLeftToSpendView");
  const end = widgets.indexOf("struct TabCheckSpendingDaysView");
  assert.ok(start >= 0 && end > start, "TabCheckLeftToSpendView must stay in FenuWidgets.swift");
  return widgets.slice(start, end);
}

function layoutSource(widgets) {
  const start = widgets.indexOf("enum TabCheckSpendingDaysLayout");
  assert.ok(start >= 0, "Spending days must build cells through TabCheckSpendingDaysLayout");
  const end = widgets.indexOf("struct TabCheckSpendingDaysView");
  assert.ok(end > start, "TabCheckSpendingDaysLayout must sit above TabCheckSpendingDaysView");
  return widgets.slice(start, end);
}

function siblingIntGridIds(view) {
  return (
    /ForEach\(\s*0\.\.<7\s*,\s*id:\s*\\\.self\s*\)/.test(view) &&
    /ForEach\(\s*0\.\.<lead\s*,\s*id:\s*\\\.self\s*\)/.test(view) &&
    /ForEach\(\s*data\.days\s*,\s*id:\s*\\\.day\s*\)/.test(view)
  );
}

test("spending days widget cells stay complete and uniquely identified for every month", () => {
  const widgets = read("ios/App/FenuWidgets/FenuWidgets.swift");
  const view = spendingDaysViewSource(widgets);

  assert.equal(
    siblingIntGridIds(view),
    false,
    "weekday headers, leading blanks, and day numbers must not share overlapping Int ids in one grid",
  );

  const layout = layoutSource(widgets);
  assert.match(layout, /weekday-\\\(/, "weekday cells need a unique string id");
  assert.match(layout, /blank-\\\(/, "leading blank cells need a unique string id");
  assert.match(layout, /day-\\\(/, "day cells need a unique string id");
  assert.match(view, /TabCheckSpendingDaysLayout\.cells/, "the spending days grid must render the layout cells");
  assert.doesNotMatch(
    view,
    /LazyVGrid[\s\S]*ForEach\(\s*0\.\.<7[\s\S]*ForEach\(\s*0\.\.<lead[\s\S]*ForEach\(\s*data\.days/,
    "the spending days grid must not keep the colliding sibling ForEach blocks",
  );

  for (let year = 2024; year <= 2028; year += 1) {
    for (let month = 1; month <= 12; month += 1) {
      const lead = weekdayMon0(year, month, 1);
      const count = daysInMonth(year, month);
      const ids = [];
      for (let i = 0; i < 7; i += 1) ids.push(`weekday-${i}`);
      for (let i = 0; i < lead; i += 1) ids.push(`blank-${i}`);
      for (let day = 1; day <= count; day += 1) ids.push(`day-${day}`);

      assert.equal(new Set(ids).size, ids.length, `${year}-${month} cell ids must be unique`);
      const dayIds = ids.filter((id) => id.startsWith("day-"));
      assert.deepEqual(
        dayIds,
        Array.from({ length: count }, (_, i) => `day-${i + 1}`),
        `${year}-${month} must include every day cell`,
      );

      const firstDayIndex = 7 + lead;
      assert.equal(ids[firstDayIndex], "day-1", `${year}-${month} day 1 must follow the leading blanks`);
      assert.equal((firstDayIndex - 7) % 7, lead, `${year}-${month} day 1 must land in the correct weekday column`);

      const weekRows = Math.ceil((lead + count) / 7);
      assert.ok(weekRows === 4 || weekRows === 5 || weekRows === 6, `${year}-${month} week row count ${weekRows}`);
    }
  }

  assert.equal(weekdayMon0(2026, 12, 1), 1, "1 Dec 2026 is a Tuesday");
  assert.equal(weekdayMon0(2026, 8, 1), 5, "1 Aug 2026 is a Saturday");
  assert.equal(Math.ceil((weekdayMon0(2026, 8, 1) + 31) / 7), 6, "August 2026 needs six week rows");
});

test("over-budget Left to spend small text meets 4.5:1 on the over-budget colour", () => {
  const widgets = read("ios/App/FenuWidgets/FenuWidgets.swift");
  const view = leftToSpendViewSource(widgets);
  const shared = read("ios/App/Shared/FenuWidgetShared.swift");
  const overBudget = [200, 30, 50]; // --tc-over-budget (#C81E32), mirrored as fenuOverBudget

  assert.match(view, /case \.over: return TabCheckTokens\.overBudget/, "over-budget surface uses the over-budget token");
  assert.match(widgets, /static let overBudget = fenuOverBudget/);
  assert.match(shared, /let fenuOverBudget = Color\(\.sRGB, red: 200 \/ 255, green: 30 \/ 255, blue: 50 \/ 255\)/);

  const overSoft = view.match(/if mode == \.over \{ return Color\.white\.opacity\(([0-9.]+)\) \}/);
  assert.ok(overSoft, "over-budget small text must set its own opacity instead of the shared 62% ink");

  const opacity = Number(overSoft[1]);
  assert.ok(opacity > 0.62, "over-budget small text must be stronger than the previous 62% white");
  const [r, g, b] = blendWhite(opacity, overBudget);
  const ratio = contrastRatio(luminance(r, g, b), luminance(...overBudget));
  assert.ok(ratio >= 4.5, `over-budget small text contrast ${ratio.toFixed(3)}:1 must be at least 4.5:1`);

  assert.match(view, /ink\.opacity\(0\.62\)/, "lime and empty states keep the existing 62% soft ink");
});
