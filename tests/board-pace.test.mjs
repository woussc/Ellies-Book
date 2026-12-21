import test from "node:test";
import assert from "node:assert/strict";
import { localDate, money } from "../app/book/model.mjs";
import { boardPace, boardPeriodBounds } from "../app/book/board-pace.mjs";

const december = { startDate: "2026-12-01", endDate: "2026-12-31", period: "2026-12" };

function pace(overrides = {}) {
  return boardPace({
    today: "2026-12-21",
    period: december,
    approved: 3000,
    spent: 2360,
    left: 640,
    budgetSet: true,
    ...overrides,
  });
}

test("active current month counts today in days left, including the last day", () => {
  const mid = pace();
  assert.equal(mid.state, "active");
  assert.equal(mid.daysTotal, 31);
  assert.equal(mid.daysLeft, 11);
  assert.equal(mid.daysGone, 20);
  assert.equal(mid.ringCenter, "11 days left");
  assert.equal(mid.ringCenterValue, "11");
  assert.equal(mid.ringCenterUnit, "days left");
  assert.equal(mid.showTodayTick, true);
  assert.equal(mid.showPacePill, true);
  assert.match(mid.pacePill, /\/day pace$/);
  assert.doesNotMatch(mid.pacePill, /days left/);
  assert.equal(mid.ariaLabel, `${money(640)} left of ${money(3000)}, 11 days left`);

  const last = pace({ today: "2026-12-31", spent: 100, left: 2900 });
  assert.equal(last.daysLeft, 1);
  assert.equal(last.ringCenter, "1 day left");
  assert.equal(last.ringCenterValue, "1");
  assert.equal(last.ringCenterUnit, "day left");
  assert.notEqual(last.daysLeft, 0);
});

test("day 1 starts with zero days gone and skips faster/slower unless something is spent", () => {
  const fresh = pace({ today: "2026-12-01", spent: 0, left: 3000 });
  assert.equal(fresh.daysGone, 0);
  assert.equal(fresh.daysPct, 0);
  assert.equal(fresh.daysLeft, 31);
  assert.equal(fresh.verdict, "On track for the month.");
  assert.doesNotMatch(fresh.verdict, /faster|Behind pace/);

  const spent = pace({ today: "2026-12-01", spent: 900, left: 2100 });
  assert.equal(spent.daysGone, 0);
  assert.match(spent.verdict, /Spending faster than the month/);
});

test("past, future, custom, and unparseable periods use the locked ring labels", () => {
  assert.equal(pace({ today: "2027-01-01" }).state, "closed");
  assert.equal(pace({ today: "2027-01-01" }).ringCenter, "Month closed");
  assert.equal(pace({ today: "2027-01-01" }).ringCenterValue, "");
  assert.equal(pace({ today: "2027-01-01" }).ringCenterUnit, "");
  assert.equal(pace({ today: "2027-01-01" }).showPacePill, false);
  assert.equal(pace({ today: "2027-01-01" }).showTodayTick, false);

  assert.equal(pace({ today: "2026-11-30" }).state, "upcoming");
  assert.equal(pace({ today: "2026-11-30" }).ringCenter, "Upcoming");
  assert.equal(pace({ today: "2026-11-30" }).showPacePill, false);

  const custom = { startDate: "2026-12-10", endDate: "2026-12-20", period: "Trip" };
  const active = pace({ today: "2026-12-15", period: custom, spent: 300, left: 2700 });
  assert.equal(active.state, "active");
  assert.equal(active.monthly, false);
  assert.equal(active.daysTotal, 11);
  assert.equal(active.daysLeft, 6);
  assert.equal(active.daysGone, 5);

  const ended = pace({ today: "2026-12-21", period: custom });
  assert.equal(ended.state, "ended");
  assert.equal(ended.ringCenter, "Period ended");
  assert.equal(ended.showPacePill, false);

  const fallback = pace({ period: { period: "Whenever" }, today: "2026-12-21" });
  assert.equal(fallback.state, "unparseable");
  assert.equal(boardPeriodBounds({ period: "Whenever" }), null);
  assert.equal(fallback.showPacePill, false);
});

test("over budget, fully used, and unset budgets stay calm and never divide by zero", () => {
  const over = pace({ spent: 3400, left: -400 });
  assert.equal(over.over, true);
  assert.equal(over.ringPct, 100);
  assert.equal(over.showPacePill, false);
  assert.equal(over.showOverPill, true);
  assert.equal(over.overPill, `Over by ${money(400)}`);
  assert.equal(over.verdict, `Over budget by ${money(400)}.`);
  assert.equal(over.pacePerDay, null);

  const used = pace({ spent: 3000, left: 0 });
  assert.equal(used.pacePill, `${money(0)}/day pace`);
  assert.equal(used.verdict, "Budget fully used.");
  assert.equal(used.showOverPill, false);

  const unset = pace({ budgetSet: false, approved: 0, spent: 120, left: 0 });
  assert.equal(unset.budgetReady, false);
  assert.equal(unset.ringCenter, "No budget");
  assert.equal(unset.verdict, "Set an approved budget to track daily pace.");
  assert.equal(unset.showPacePill, false);
  assert.equal(unset.spentPct, 0);
  assert.equal(Number.isFinite(unset.ringPct), true);

  const zeroApproved = pace({ approved: 0, spent: 0, left: 0, budgetSet: true });
  assert.equal(zeroApproved.budgetReady, false);
  assert.equal(zeroApproved.verdict, "Set an approved budget to track daily pace.");
});

test("on-track uses a five-point tolerance against days gone", () => {
  // 21 Dec: 20/31 days gone ≈ 64.516%. 5 points either side stays on track.
  const onTrack = pace({ spent: 1935.48, left: 1064.52 });
  assert.ok(Math.abs(onTrack.spentPct - onTrack.daysPct) <= 5);
  assert.equal(onTrack.verdict, "On track for the month.");

  const faster = pace({ spent: 2370, left: 630 });
  assert.ok(faster.spentPct - faster.daysPct > 5);
  assert.equal(
    faster.verdict,
    `Spending faster than the month. ${Math.round(faster.spentPct)}% spent, ${Math.round(faster.daysPct)}% of days gone.`,
  );

  const behind = pace({ spent: 900, left: 2100 });
  assert.ok(behind.daysPct - behind.spentPct > 5);
  assert.equal(behind.verdict, "Behind pace — room to spare.");
});

test("leap-year February, 28/29/30/31-day months, and the year boundary stay inclusive", () => {
  const feb2024 = pace({
    today: "2024-02-01",
    period: { startDate: "2024-02-01", endDate: "2024-02-29", period: "2024-02" },
    spent: 0,
    left: 3000,
  });
  assert.equal(feb2024.daysTotal, 29);
  assert.equal(feb2024.daysLeft, 29);
  assert.equal(pace({
    today: "2024-02-29",
    period: { startDate: "2024-02-01", endDate: "2024-02-29", period: "2024-02" },
    spent: 0,
    left: 3000,
  }).daysLeft, 1);

  const feb2026 = pace({
    today: "2026-02-01",
    period: { startDate: "2026-02-01", endDate: "2026-02-28", period: "2026-02" },
    spent: 0,
    left: 3000,
  });
  assert.equal(feb2026.daysTotal, 28);
  assert.equal(pace({
    today: "2026-02-28",
    period: { startDate: "2026-02-01", endDate: "2026-02-28", period: "2026-02" },
    spent: 0,
    left: 3000,
  }).ringCenter, "1 day left");

  assert.equal(pace({
    today: "2026-04-30",
    period: { startDate: "2026-04-01", endDate: "2026-04-30", period: "2026-04" },
    spent: 0,
    left: 3000,
  }).daysTotal, 30);
  assert.equal(pace({
    today: "2026-01-31",
    period: { startDate: "2026-01-01", endDate: "2026-01-31", period: "2026-01" },
    spent: 0,
    left: 3000,
  }).daysLeft, 1);

  assert.equal(pace({
    today: "2026-12-31",
    period: { startDate: "2027-01-01", endDate: "2027-01-31", period: "2027-01" },
    spent: 0,
    left: 3000,
  }).ringCenter, "Upcoming");
  assert.equal(pace({
    today: "2027-01-01",
    period: { startDate: "2026-12-01", endDate: "2026-12-31", period: "2026-12" },
    spent: 0,
    left: 3000,
  }).ringCenter, "Month closed");
});

test("a +08:00 local-date boundary uses the local calendar day, never UTC", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Asia/Shanghai";
  try {
    const instant = new Date("2026-12-20T16:30:00.000Z");
    assert.equal(instant.toISOString().slice(0, 10), "2026-12-20");
    assert.equal(localDate(instant), "2026-12-21");
    const local = pace({ today: localDate(instant), spent: 0, left: 3000 });
    const utc = pace({ today: instant.toISOString().slice(0, 10), spent: 0, left: 3000 });
    assert.equal(local.daysLeft, 11);
    assert.equal(utc.daysLeft, 12);
    assert.equal(local.daysGone, 20);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
