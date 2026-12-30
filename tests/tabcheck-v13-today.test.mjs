import test from "node:test";
import assert from "node:assert/strict";

import {
  TODAY_VIEW_STORAGE_KEY,
  readDefaultTodayView,
  writeDefaultTodayView,
  parseTodayDeepLink,
  categoryIconKey,
  buildWidgetSnapshotData,
  buildBubbleOverviewLayout,
  buildLevel1Cluster,
  computeCapsuleHeight,
  buildLevel2Stream,
  buildLevel3Focus,
} from "../app/book/tabcheck-today-model.mjs";
import * as nativeStatus from "../app/book/native-status-model.mjs";

// ---------- test-only fixture (December 2026, today = 2026-12-27) ----------
const TODAY = "2026-12-27";
const TO_CHECK = 3;
const UPDATED_AT = 1_800_000_000_000;
const GAP_TOL = 6.5;

function exp(id, categoryId, description, amount, date, status) {
  return { id, categoryId, description, amount, date, status };
}

function makeBudget({ total = 2400, income = 4850 } = {}) {
  return {
    total,
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    categories: [
      { id: "dining", name: "Dining", amount: 500 },
      { id: "bills", name: "Bills & Home", amount: 550 },
      { id: "treats", name: "Treats & Fun", amount: 180 },
    ],
    expenses: [
      exp("d1", "dining", "Brunch", 100, "2026-12-02", "paid"),
      exp("d2", "dining", "Dinner out", 120, "2026-12-05", "paid"),
      exp("d3", "dining", "Lunch", 90, "2026-12-12", "paid"),
      exp("d4", "dining", "Takeaway", 110, "2026-12-20", "paid"),
      exp("d5", "dining", "New Year dinner", 120, "2026-12-29", "planned"),
      exp("b1", "bills", "Electricity", 150, "2026-12-03", "paid"),
      exp("b2", "bills", "Rent", 400, "2026-12-28", "committed"),
      exp("t1", "treats", "Concert", 200, "2026-12-12", "paid"),
    ],
    incomeEntries: [{ id: "i1", description: "Salary", amount: income, date: "2026-12-01", status: "received" }],
  };
}

const PAID = 420 + 150 + 200; // 770
const COMMITTED = 400;
const PLANNED = 120;
const LEFT = 2400 - PAID - COMMITTED; // 1230

const catLeft = (budget, id) => {
  const cat = budget.categories.find((c) => c.id === id);
  const sum = (s) =>
    budget.expenses.filter((e) => e.categoryId === id && e.status === s).reduce((a, e) => a + e.amount, 0);
  return cat.amount - sum("paid") - sum("committed");
};

const snap = () => buildWidgetSnapshotData(makeBudget(), TODAY, TO_CHECK, UPDATED_AT);

// ---------- 1. Left to spend ----------
test("Left to spend = budget - paid - committed", () => {
  const l = snap().leftToSpend;
  assert.equal(l.budget, 2400);
  assert.equal(l.paid, PAID);
  assert.equal(l.committed, COMMITTED);
  assert.equal(l.planned, PLANNED);
  assert.equal(l.left, LEFT);
  assert.equal(l.left, l.budget - l.paid - l.committed);
  assert.equal(l.used, PAID + COMMITTED);
  assert.equal(l.budgetSet, true);
  assert.equal(l.overBudget, false);
  assert.equal(l.updatedAt, UPDATED_AT);
});

test("planned spending never reduces Left", () => {
  const b = makeBudget();
  b.expenses.push(exp("p9", "dining", "Big plan", 900, "2026-12-30", "planned"));
  const l = buildWidgetSnapshotData(b, TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  assert.equal(l.left, LEFT);
  assert.equal(l.planned, PLANNED + 900);
});

test("income never changes the budget or Left", () => {
  const a = buildWidgetSnapshotData(makeBudget({ income: 4850 }), TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  const b = buildWidgetSnapshotData(makeBudget({ income: 0 }), TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  const c = buildWidgetSnapshotData(makeBudget({ income: 99999 }), TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  assert.equal(a.budget, 2400);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
});

test("over-budget detection", () => {
  const l = buildWidgetSnapshotData(makeBudget({ total: 1000 }), TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  assert.equal(l.left, 1000 - PAID - COMMITTED);
  assert.ok(l.left < 0);
  assert.equal(l.overBudget, true);
});

test("budget not set when total is 0", () => {
  const l = buildWidgetSnapshotData(makeBudget({ total: 0 }), TODAY, TO_CHECK, UPDATED_AT).leftToSpend;
  assert.equal(l.budgetSet, false);
});

// ---------- 2. Spending days ----------
test("spending days calendar heatmap", () => {
  const s = snap().spendingDays;
  assert.equal(s.year, 2026);
  assert.equal(s.month, 12);
  assert.equal(s.daysInMonth, 31);
  assert.equal(s.days.length, 31);
  assert.equal(s.todayDay, 27);
  assert.equal(s.startWeekdayMon0, 1); // 1 Dec 2026 is a Tuesday
  assert.equal(s.maxDaySpend, 290); // 12-12: Lunch 90 + Concert 200

  for (const d of s.days) {
    assert.ok([0, 1, 2, 3, 4].includes(d.level), `level ${d.level}`);
    assert.equal(d.isFuture, d.day > 27, `day ${d.day} isFuture`);
    assert.equal(d.isToday, d.day === 27);
    assert.equal(d.iso, `2026-12-${String(d.day).padStart(2, "0")}`);
  }
  for (const day of [28, 29, 30, 31]) assert.equal(s.days[day - 1].isFuture, true);
  assert.equal(s.days[26].isFuture, false);

  const uniquePaidDates = new Set(
    makeBudget()
      .expenses.filter((e) => e.status === "paid")
      .map((e) => e.date),
  );
  assert.equal(s.daysWithSpending, uniquePaidDates.size);
  assert.equal(s.days.filter((d) => d.amount > 0).length, uniquePaidDates.size);
  assert.equal(s.days[11].amount, 290);
  assert.equal(s.days[11].level, 4);

  const pastBudget = makeBudget();
  pastBudget.startDate = "2026-11-01";
  pastBudget.endDate = "2026-11-30";
  const past = buildWidgetSnapshotData(pastBudget, "2026-12-28", TO_CHECK, UPDATED_AT).spendingDays;
  assert.equal(past.month, 11);
  assert.equal(past.todayDay, 0);
  assert.equal(past.elapsedDays, 30);
  assert.equal(past.startWeekdayMon0, 6); // 1 Nov 2026 is a Sunday
  assert.ok(past.days.every((d) => d.isToday === false && d.isFuture === false));
  assert.equal(s.days[0].amount, 0);
  assert.equal(s.days[0].level, 0);
});

// ---------- 3. Coming up ----------
test("coming up: sorted ascending, planned + committed only, total = sum", () => {
  const c = snap().comingUp;
  assert.ok(c.items.length >= 2);
  const dates = c.items.map((i) => i.date);
  assert.deepEqual(dates, [...dates].sort());
  assert.deepEqual(
    c.items.map((i) => i.id),
    ["b2", "d5"],
  );
  assert.ok(c.items.every((i) => i.status === "planned" || i.status === "committed"));
  assert.ok(c.items.some((i) => i.status === "planned"));
  assert.ok(c.items.some((i) => i.status === "committed"));
  assert.ok(!c.items.some((i) => ["d1", "d2", "d3", "d4", "b1", "t1"].includes(i.id)));
  assert.equal(
    c.totalAmount,
    c.items.reduce((a, i) => a + i.amount, 0),
  );
  assert.equal(c.totalAmount, 520);
  assert.equal(c.untilLabel, "Dec 31");
  for (const i of c.items) {
    assert.equal(typeof i.dateLabel, "string");
    assert.equal(typeof i.categoryName, "string");
    assert.equal(typeof i.iconKey, "string");
  }
});

test("coming up total includes every upcoming item, not only the displayed slice", () => {
  const b = makeBudget();
  for (let i = 0; i < 6; i++) {
    b.expenses.push(exp(`u${i}`, "dining", `Upcoming ${i}`, 10, `2026-12-${28 + (i % 3)}`, "planned"));
  }
  const c = buildWidgetSnapshotData(b, TODAY, TO_CHECK, UPDATED_AT).comingUp;
  assert.equal(c.items.length, 6);
  assert.equal(c.totalAmount, 520 + 60);
});

test("bubble overview reads received incomeEntries and repeatId amounts", () => {
  const b = makeBudget();
  b.expenses[0].repeatId = "rent-rule";
  const layout = buildBubbleOverviewLayout(b, TO_CHECK, { width: 390, height: 640 });
  const income = layout.nodes.find((n) => n.id === "anchor-income");
  const recurring = layout.nodes.find((n) => n.id === "anchor-recurring");
  assert.equal(income.amount, 4850);
  assert.equal(recurring.amount, 100);

  const rulesOnly = makeBudget();
  rulesOnly.repeatRules = [{ id: "rent-rule", frequency: "monthly", startDate: "2026-12-01", description: "Rent", amount: 1600, categoryId: "bills", skipped: [] }];
  const rulesLayout = buildBubbleOverviewLayout(rulesOnly, TO_CHECK, { width: 390, height: 640 });
  assert.equal(rulesLayout.nodes.find((n) => n.id === "anchor-recurring").amount, 1600);
  assert.equal(rulesLayout.nodes.find((n) => n.id === "anchor-planned").amount, rulesOnly.expenses.filter((e) => e.status === "planned").reduce((sum, e) => sum + e.amount, 0));
});

test("categoryIconKey maps names and falls back to money-budget", () => {
  assert.equal(categoryIconKey("Dining"), "cat-dining");
  assert.equal(categoryIconKey("Treats & Fun"), "cat-treats");
  assert.equal(categoryIconKey(null), "money-budget");
  assert.equal(categoryIconKey(undefined), "money-budget");
  assert.equal(categoryIconKey(""), "money-budget");
});

// ---------- 4. Bubble overview ----------
test("bubble overview layout", () => {
  const b = makeBudget();
  const canvas = { width: 390, height: 640 };
  const layout = buildBubbleOverviewLayout(b, TO_CHECK, canvas);
  assert.equal(layout.width, canvas.width);
  assert.equal(layout.height, canvas.height);

  const heroes = layout.nodes.filter((n) => n.kind === "hero");
  assert.equal(heroes.length, 1);
  const hero = heroes[0];
  assert.ok(Math.abs(hero.x - layout.width / 2) <= 1, `hero x ${hero.x}`);
  assert.ok(Math.abs(hero.y - layout.height / 2) <= layout.height * 0.2, `hero y ${hero.y}`);
  assert.equal(hero.amount, LEFT);
  assert.equal(hero.budgetSet, true);
  assert.equal(hero.overBudget, false);

  const cats = layout.nodes.filter((n) => n.kind === "category");
  assert.equal(cats.length, 3);
  assert.deepEqual(cats.map((c) => c.categoryId).sort(), ["bills", "dining", "treats"]);
  assert.equal(cats.find((c) => c.categoryId === "dining").amount, 500);
  assert.equal(cats.find((c) => c.categoryId === "treats").amount, -20);
  assert.equal(cats.find((c) => c.categoryId === "treats").overBudget, true);

  for (const n of layout.nodes) {
    assert.ok(n.diameter >= 44, `${n.id} diameter ${n.diameter}`);
  }

  let overlaps = 0;
  for (let i = 0; i < layout.nodes.length; i++) {
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const a = layout.nodes[i];
      const c = layout.nodes[j];
      const dist = Math.hypot(a.x - c.x, a.y - c.y);
      if (dist < a.diameter / 2 + c.diameter / 2 + GAP_TOL) overlaps++;
    }
  }
  assert.equal(overlaps, 0);

  const toCheck = layout.nodes.find((n) => n.kind === "tocheck");
  assert.ok(toCheck);
  assert.equal(toCheck.badgeCount, TO_CHECK);
});

test("bubble overview stays packed at a 320-wide canvas", () => {
  const layout = buildBubbleOverviewLayout(makeBudget(), TO_CHECK, { width: 320, height: 695 });
  for (const n of layout.nodes) {
    assert.ok(n.diameter >= 44, `${n.id} diameter ${n.diameter}`);
    assert.ok(n.x - n.diameter / 2 >= -1, `${n.id} clipped left`);
    assert.ok(n.y - n.diameter / 2 >= -1, `${n.id} clipped top`);
    assert.ok(n.x + n.diameter / 2 <= layout.width + 1, `${n.id} clipped right`);
    assert.ok(n.y + n.diameter / 2 <= layout.height + 1, `${n.id} clipped bottom`);
  }
  let overlaps = 0;
  for (let i = 0; i < layout.nodes.length; i++) {
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const a = layout.nodes[i];
      const c = layout.nodes[j];
      const dist = Math.hypot(a.x - c.x, a.y - c.y);
      if (dist < a.diameter / 2 + c.diameter / 2 + GAP_TOL) overlaps++;
    }
  }
  assert.equal(overlaps, 0);
});

test("bubble overview flags over-budget hero", () => {
  const layout = buildBubbleOverviewLayout(makeBudget({ total: 1000 }), 0, { width: 390, height: 640 });
  const hero = layout.nodes.find((n) => n.kind === "hero");
  assert.equal(hero.overBudget, true);
  assert.ok(hero.amount < 0);
});

// ---------- 5. Level 1 cluster ----------
test("level 1 cluster: four ordered summary bubbles", () => {
  const b = makeBudget();
  const c = buildLevel1Cluster(b, "dining", { width: 390, height: 640 });
  assert.ok(c);
  assert.equal(c.categoryId, "dining");
  assert.equal(c.bubbles.length, 4);
  assert.deepEqual(
    c.bubbles.map((x) => x.bucket),
    ["paid", "planned", "committed", "left"],
  );
  const [paid, planned, committed, left] = c.bubbles;
  assert.equal(paid.amount, 420);
  assert.equal(paid.count, 4);
  assert.equal(planned.amount, 120);
  assert.equal(planned.count, 1);
  assert.equal(left.amount, 500 - 420 - 0);
  assert.equal(left.amount, catLeft(b, "dining"));
  assert.equal(committed.amount, 0);
  assert.equal(c.center.label, "Dining");
  assert.ok(c.neighbors.every((n) => n.dimmed === true && n.categoryId !== "dining"));
});

test("level 1 cluster: $0 bucket is quiet with caption 'none'", () => {
  const c = buildLevel1Cluster(makeBudget(), "dining");
  const committed = c.bubbles.find((x) => x.bucket === "committed");
  assert.equal(committed.amount, 0);
  assert.equal(committed.quiet, true);
  assert.equal(committed.caption, "none");
  const paid = c.bubbles.find((x) => x.bucket === "paid");
  assert.equal(paid.quiet, false);
});

test("level 1 cluster: Left = category amount - paid - committed", () => {
  const b = makeBudget();
  const bills = buildLevel1Cluster(b, "bills");
  assert.equal(bills.bubbles[3].amount, 550 - 150 - 400);
  assert.equal(bills.bubbles[3].amount, catLeft(b, "bills"));
  const treats = buildLevel1Cluster(b, "treats");
  assert.equal(treats.bubbles[3].amount, -20);
  assert.equal(treats.bubbles[3].amount, catLeft(b, "treats"));
  assert.equal(treats.bubbles[3].overBudget, true);
  assert.deepEqual(
    treats.bubbles.map((x) => x.bucket),
    ["paid", "planned", "committed", "left"],
  );
});

test("level 1 cluster: unknown category returns null", () => {
  assert.equal(buildLevel1Cluster(makeBudget(), "nope"), null);
});

function level1Nodes(cluster) {
  return [
    { id: "center", ...cluster.center },
    ...cluster.bubbles.map((b) => ({ id: b.bucket, ...b })),
    ...cluster.neighbors.map((n) => ({ id: n.categoryId, ...n })),
  ];
}

function assertLevel1Packed(cluster, label) {
  const nodes = level1Nodes(cluster);
  for (const n of nodes) {
    assert.ok(n.diameter >= 44, `${label} ${n.id} diameter ${n.diameter}`);
    assert.ok(n.x - n.diameter / 2 >= 0, `${label} ${n.id} clipped left ${n.x - n.diameter / 2}`);
    assert.ok(n.y - n.diameter / 2 >= 0, `${label} ${n.id} clipped top ${n.y - n.diameter / 2}`);
    assert.ok(n.x + n.diameter / 2 <= cluster.width, `${label} ${n.id} clipped right ${cluster.width - (n.x + n.diameter / 2)}`);
    assert.ok(n.y + n.diameter / 2 <= cluster.height, `${label} ${n.id} clipped bottom ${cluster.height - (n.y + n.diameter / 2)}`);
    if (n.id === "paid" || n.id === "planned" || n.id === "committed" || n.id === "left") {
      assert.ok(n.diameter >= 80, `${label} ${n.id} too small for its label ${n.diameter}`);
    }
  }
  let overlaps = 0;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const c = nodes[j];
      const dist = Math.hypot(a.x - c.x, a.y - c.y);
      if (dist < a.diameter / 2 + c.diameter / 2 + GAP_TOL) overlaps++;
    }
  }
  assert.equal(overlaps, 0, `${label} overlaps ${overlaps}`);
}

test("level 1 layout stays packed on a 320-wide canvas", () => {
  const cluster = buildLevel1Cluster(makeBudget(), "dining", { width: 288, height: 625 });
  assert.equal(cluster.width, 288);
  assertLevel1Packed(cluster, "320");
});

test("level 1 layout stays packed on a 375-wide canvas", () => {
  const cluster = buildLevel1Cluster(makeBudget(), "dining", { width: 311, height: 604 });
  assert.equal(cluster.width, 311);
  assertLevel1Packed(cluster, "375");
});

test("level 1 layout stays packed with the household categories", () => {
  const budget = {
    total: 4200,
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    categories: [
      { id: "home", name: "Home & bills", amount: 1600 },
      { id: "food", name: "Food & groceries", amount: 400 },
      { id: "travel", name: "Getting around", amount: 400 },
      { id: "family", name: "Family & fun", amount: 500 },
      { id: "extra", name: "A little extra", amount: 400 },
    ],
    expenses: [
      { id: "g1", categoryId: "food", description: "Market", amount: 478.5, date: "2026-12-06", status: "paid" },
    ],
  };
  for (const [label, size] of [
    ["320", { width: 288, height: 625 }],
    ["375", { width: 311, height: 604 }],
    ["390", { width: 326, height: 632 }],
  ]) {
    assertLevel1Packed(buildLevel1Cluster(budget, "food", size), label);
  }
});

test("level 1 Left bubble drops the repeated caption and labels a negative remainder Over", () => {
  const ok = buildLevel1Cluster(makeBudget(), "dining");
  const left = ok.bubbles.find((b) => b.bucket === "left");
  assert.equal(left.label, "Left");
  assert.equal(left.caption, "");
  assert.equal(left.overBudget, false);

  const over = buildLevel1Cluster(makeBudget(), "treats");
  const overLeft = over.bubbles.find((b) => b.bucket === "left");
  assert.equal(overLeft.amount, -20);
  assert.equal(overLeft.label, "Over");
  assert.equal(overLeft.caption, "");
  assert.equal(overLeft.overBudget, true);
});

// ---------- 6. Capsules and Level 2 ----------
test("computeCapsuleHeight scales 56..168", () => {
  assert.equal(computeCapsuleHeight(10, 10, 100), 56);
  assert.equal(computeCapsuleHeight(100, 10, 100), 168);
  assert.equal(computeCapsuleHeight(50, 50, 50), 112);
  const mid = computeCapsuleHeight(55, 10, 100);
  assert.ok(mid > 56 && mid < 168);
});

test("level 2 stream: fixed capsule geometry and height range", () => {
  const s = buildLevel2Stream(makeBudget(), "dining", "paid");
  assert.ok(s);
  assert.equal(s.categoryName, "Dining");
  assert.equal(s.bucket, "paid");
  assert.equal(s.totalAmount, 420);
  assert.equal(s.count, 4);
  assert.equal(s.isEmpty, false);
  assert.equal(s.showLines, true);
  assert.equal(s.rows.length, 4);
  for (const c of [s.headerCapsule, ...s.rows]) {
    assert.equal(c.width, 56);
    assert.equal(c.iconSize, 22);
    assert.equal(c.radius, 28);
  }
  const heights = s.rows.map((r) => r.height);
  assert.equal(Math.min(...heights), 56);
  assert.equal(s.headerCapsule.height, 168);
  const byId = Object.fromEntries(s.rows.map((r) => [r.id, r]));
  assert.equal(byId.d3.height, 56); // smallest (90)
  assert.ok(byId.d2.height > byId.d3.height && byId.d2.height < s.headerCapsule.height); // largest item (120) < header (420)
  assert.ok(s.rows.every((r) => r.kind === "expense"));
});

test("level 2 stream: 'left' bucket yields four sum rows", () => {
  const s = buildLevel2Stream(makeBudget(), "dining", "left");
  assert.ok(s);
  assert.equal(s.bucket, "left");
  assert.equal(s.rows.length, 4);
  assert.ok(s.rows.every((r) => r.kind === "sum"));
  for (const r of s.rows) {
    assert.equal(r.width, 56);
    assert.equal(r.iconSize, 22);
    assert.equal(r.radius, 28);
  }
});

test("level 2 stream: empty bucket", () => {
  const s = buildLevel2Stream(makeBudget(), "treats", "planned");
  assert.ok(s);
  assert.equal(s.isEmpty, true);
  assert.equal(s.showLines, false);
  assert.equal(s.count, 0);
  assert.equal(s.totalAmount, 0);
  assert.equal(s.rows.length, 0);
  assert.equal(typeof s.emptyMessage, "string");
  assert.ok(s.emptyMessage.length > 0);
});

test("level 2 stream: unknown category returns null", () => {
  assert.equal(buildLevel2Stream(makeBudget(), "nope", "paid"), null);
});

// ---------- 7. Level 3 focus ----------
test("level 3 focus: share and cumulative values", () => {
  const f = buildLevel3Focus(makeBudget(), "dining", "paid", "d3");
  assert.ok(f);
  assert.equal(f.expense.id, "d3");
  assert.equal(f.categoryName, "Dining");
  assert.equal(f.bucket, "paid");
  assert.ok(Math.abs(f.bucketSharePct - (90 / 420) * 100) <= 0.5, `share ${f.bucketSharePct}`);
  assert.equal(f.cumulativeBefore, 100 + 120);
  assert.equal(f.cumulativeAfter, 100 + 120 + 90);
  assert.equal(f.cumulativeAfter - f.cumulativeBefore, f.expense.amount);
  assert.equal(f.categoryBudget, 500);
  assert.equal(f.categoryLeft, 500 - 420);
});

test("level 3 focus: first expense starts at zero; unknown ids return null", () => {
  const b = makeBudget();
  const f = buildLevel3Focus(b, "dining", "paid", "d1");
  assert.equal(f.cumulativeBefore, 0);
  assert.equal(f.cumulativeAfter, 100);
  const bills = buildLevel3Focus(b, "bills", "committed", "b2");
  assert.equal(bills.bucketSharePct, 100);
  assert.equal(bills.categoryLeft, 0);
  assert.equal(buildLevel3Focus(b, "dining", "paid", "nope"), null);
  assert.equal(buildLevel3Focus(b, "nope", "paid", "d1"), null);
});

// ---------- 8. Preference storage and deep links ----------
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    _map: map,
  };
}

test("storage key is stable", () => {
  assert.equal(TODAY_VIEW_STORAGE_KEY, "ellies-book:today-default-view");
});

test("readDefaultTodayView falls back to cards", () => {
  assert.equal(readDefaultTodayView(null), "cards");
  assert.equal(readDefaultTodayView(undefined), "cards");
  assert.equal(readDefaultTodayView(memoryStorage()), "cards");
  assert.equal(readDefaultTodayView(memoryStorage({ [TODAY_VIEW_STORAGE_KEY]: "garbage" })), "cards");
});

test("readDefaultTodayView returns stored valid views", () => {
  assert.equal(readDefaultTodayView(memoryStorage({ [TODAY_VIEW_STORAGE_KEY]: "bubbles" })), "bubbles");
  assert.equal(readDefaultTodayView(memoryStorage({ [TODAY_VIEW_STORAGE_KEY]: "cards" })), "cards");
});

test("writeDefaultTodayView persists valid views and normalizes invalid ones", () => {
  const s = memoryStorage();
  assert.equal(writeDefaultTodayView(s, "bubbles"), "bubbles");
  assert.equal(s.getItem(TODAY_VIEW_STORAGE_KEY), "bubbles");
  assert.equal(writeDefaultTodayView(s, "cards"), "cards");
  assert.equal(s.getItem(TODAY_VIEW_STORAGE_KEY), "cards");
  assert.equal(writeDefaultTodayView(s, "nonsense"), "cards");
  assert.equal(s.getItem(TODAY_VIEW_STORAGE_KEY), "cards");
  assert.equal(writeDefaultTodayView(null, "bubbles"), "bubbles");
  assert.equal(writeDefaultTodayView(undefined, "bubbles"), "bubbles");
});

test("parseTodayDeepLink: cards and bubbles", () => {
  assert.deepEqual(parseTodayDeepLink("tabcheck://today/cards"), { matched: true, view: "cards", level: 0 });
  assert.deepEqual(parseTodayDeepLink("tabcheck://today/bubbles"), { matched: true, view: "bubbles", level: 0 });
});

test("parseTodayDeepLink: retired breakdown link", () => {
  assert.deepEqual(parseTodayDeepLink("tabcheck://today/breakdown?categoryId=dining&bucket=paid"), {
    matched: true,
    view: "bubbles",
    level: 2,
    categoryId: "dining",
    bucket: "paid",
  });
  assert.deepEqual(parseTodayDeepLink("tabcheck://today/breakdown"), {
    matched: true,
    view: "bubbles",
    level: 0,
  });
});

test("parseTodayDeepLink: unrelated URLs do not match", () => {
  assert.deepEqual(parseTodayDeepLink("https://example.com/other"), { matched: false });
  assert.deepEqual(parseTodayDeepLink(""), { matched: false });
});

// ---------- 9. Native status snapshot ----------
test("nativeBudgetSnapshot.tabcheckWidgets matches buildWidgetSnapshotData 1:1", () => {
  assert.equal(typeof nativeStatus.nativeBudgetSnapshot, "function");
  const b = makeBudget();
  const nowMs = new Date(`${TODAY}T12:00:00Z`).getTime();
  const native = nativeStatus.nativeBudgetSnapshot(b, nowMs, TO_CHECK);
  assert.ok(native.tabcheckWidgets, "tabcheckWidgets present");
  const expected = buildWidgetSnapshotData(b, TODAY, TO_CHECK, nowMs);
  assert.deepEqual(native.tabcheckWidgets, expected);

  const w = native.tabcheckWidgets;
  assert.equal(w.leftToSpend.left, LEFT);
  assert.equal(w.leftToSpend.budget, 2400);
  assert.equal(w.leftToSpend.paid, PAID);
  assert.equal(w.leftToSpend.committed, COMMITTED);
  assert.equal(w.leftToSpend.planned, PLANNED);
  assert.equal(w.spendingDays.daysWithSpending, 5);
  assert.equal(w.comingUp.totalAmount, 520);
  assert.equal(w.toCheckCount, TO_CHECK);
});
