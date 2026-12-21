// Glanceable Board pace: remaining budget versus days left in the viewing
// period. Callers inject a local calendar `today` (never UTC) so the math
// stays deterministic.
import { money, round } from "./model.mjs";
import { periodRange, validRepeatDate } from "./repeat-model.mjs";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const ON_TRACK_POINTS = 5;

function utcDay(iso) {
  return Date.parse(`${iso}T00:00:00Z`);
}

function daysBetween(start, end) {
  return Math.round((utcDay(end) - utcDay(start)) / 86_400_000);
}

function inclusiveDays(start, end) {
  return daysBetween(start, end) + 1;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function monthEnd(month) {
  return periodRange(month).endDate;
}

export function boardPeriodBounds(period) {
  if (!period || typeof period !== "object") return null;
  const startDate = typeof period.startDate === "string" ? period.startDate : "";
  const endDate = typeof period.endDate === "string" ? period.endDate : "";
  if (validRepeatDate(startDate) && validRepeatDate(endDate) && startDate <= endDate) {
    return { startDate, endDate };
  }
  const month = typeof period.period === "string" ? period.period : "";
  if (MONTH.test(month) && validRepeatDate(`${month}-01`)) {
    try {
      return periodRange(month);
    } catch {
      return null;
    }
  }
  return null;
}

function isMonthlyBounds(bounds) {
  if (!bounds) return false;
  const month = bounds.startDate.slice(0, 7);
  return MONTH.test(month) && bounds.startDate === `${month}-01` && bounds.endDate === monthEnd(month);
}

function daysLeftLabel(daysLeft) {
  return daysLeft === 1 ? "1 day left" : `${daysLeft} days left`;
}

function periodWord(monthly) {
  return monthly ? "month" : "period";
}

function ringCenter({ state, daysLeft, budgetReady }) {
  if (!budgetReady && state !== "upcoming" && state !== "closed" && state !== "ended") return "No budget";
  if (state === "upcoming") return "Upcoming";
  if (state === "closed") return "Month closed";
  if (state === "ended") return "Period ended";
  if (state === "unparseable") return budgetReady ? "Period ended" : "No budget";
  if (!budgetReady) return "No budget";
  return daysLeftLabel(daysLeft);
}

function ringCenterParts({ state, daysLeft, budgetReady }) {
  const label = ringCenter({ state, daysLeft, budgetReady });
  if (state === "active" && budgetReady && daysLeft > 0) {
    return {
      ringCenter: label,
      ringCenterValue: String(daysLeft),
      ringCenterUnit: daysLeft === 1 ? "day left" : "days left",
    };
  }
  return { ringCenter: label, ringCenterValue: "", ringCenterUnit: "" };
}

function ariaLabel({ state, budgetReady, left, approved, daysLeft }) {
  if (!budgetReady) {
    if (state === "upcoming") return "No budget, upcoming period";
    if (state === "closed") return "No budget, month closed";
    if (state === "ended") return "No budget, period ended";
    return "No budget";
  }
  const moneyPart = left < 0
    ? `Over by ${money(Math.abs(left))} of ${money(approved)}`
    : `${money(left)} left of ${money(approved)}`;
  if (state === "upcoming") return `${moneyPart}, upcoming`;
  if (state === "closed") return `${moneyPart}, month closed`;
  if (state === "ended") return `${moneyPart}, period ended`;
  if (state === "unparseable") return moneyPart;
  return `${moneyPart}, ${daysLeftLabel(daysLeft)}`;
}

function verdict({ state, budgetReady, left, spent, spentPct, daysPct, daysGone, monthly }) {
  if (!budgetReady) return "Set an approved budget to track daily pace.";
  if (left < 0) return `Over budget by ${money(Math.abs(left))}.`;
  if (left === 0) return "Budget fully used.";
  if (state !== "active") return "";
  if (daysGone === 0 && !(spent > 0)) return `On track for the ${periodWord(monthly)}.`;
  const delta = spentPct - daysPct;
  if (Math.abs(delta) <= ON_TRACK_POINTS) return `On track for the ${periodWord(monthly)}.`;
  if (delta > ON_TRACK_POINTS) {
    return `Spending faster than the ${periodWord(monthly)}. ${Math.round(spentPct)}% spent, ${Math.round(daysPct)}% of days gone.`;
  }
  return "Behind pace — room to spare.";
}

export function boardPace({ today, period, approved, spent, left, budgetSet }) {
  const bounds = boardPeriodBounds(period);
  const monthly = isMonthlyBounds(bounds);
  const approvedAmount = Number(approved) || 0;
  const spentAmount = round(Number(spent) || 0);
  const leftAmount = round(Number(left) || 0);
  const budgetReady = budgetSet !== false && approvedAmount > 0;
  const todayDate = typeof today === "string" && ISO_DATE.test(today) && validRepeatDate(today) ? today : "";

  let state = "unparseable";
  if (bounds && todayDate) {
    if (todayDate < bounds.startDate) state = "upcoming";
    else if (todayDate > bounds.endDate) state = monthly ? "closed" : "ended";
    else state = "active";
  }

  const daysTotal = bounds ? inclusiveDays(bounds.startDate, bounds.endDate) : 0;
  let daysLeft = 0;
  let daysGone = 0;
  if (state === "active" && bounds) {
    daysLeft = inclusiveDays(todayDate, bounds.endDate);
    daysGone = daysBetween(bounds.startDate, todayDate);
  } else if (state === "upcoming") {
    daysLeft = daysTotal;
    daysGone = 0;
  } else if (state === "closed" || state === "ended") {
    daysLeft = 0;
    daysGone = daysTotal;
  }

  const spentPct = budgetReady ? (spentAmount / approvedAmount) * 100 : 0;
  const daysPct = daysTotal > 0 ? (daysGone / daysTotal) * 100 : 0;
  const ringPct = clamp(spentPct, 0, 100);
  const pacePerDay = state === "active" && budgetReady && leftAmount >= 0 && daysLeft > 0
    ? round(leftAmount / daysLeft)
    : null;
  const over = budgetReady && leftAmount < 0;
  const showPacePill = state === "active" && budgetReady && leftAmount >= 0;
  const showOverPill = over;
  const showTodayTick = state === "active";

  return {
    state,
    monthly,
    budgetReady,
    startDate: bounds?.startDate ?? "",
    endDate: bounds?.endDate ?? "",
    daysTotal,
    daysLeft,
    daysGone,
    daysPct,
    spentPct,
    ringPct,
    spent: spentAmount,
    left: leftAmount,
    approved: approvedAmount,
    pacePerDay,
    over,
    showPacePill,
    showOverPill,
    showTodayTick,
    ...ringCenterParts({ state, daysLeft, budgetReady }),
    pacePill: showPacePill ? `${money(pacePerDay ?? 0)}/day pace` : "",
    overPill: showOverPill ? `Over by ${money(Math.abs(leftAmount))}` : "",
    verdict: verdict({ state, budgetReady, left: leftAmount, spent: spentAmount, spentPct, daysPct, daysGone, monthly }),
    ariaLabel: ariaLabel({ state, budgetReady, left: leftAmount, approved: approvedAmount, daysLeft }),
  };
}
