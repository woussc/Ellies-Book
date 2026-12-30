import { round, localDate, money, incomeTotals } from "./model.mjs";

export const TODAY_VIEW_STORAGE_KEY = "ellies-book:today-default-view";

const BUCKETS = ["paid", "planned", "committed", "left"];
const BUCKET_LABELS = { paid: "Paid", planned: "Planned", committed: "Committed", left: "Left" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const GAP = 7;
const PAD = GAP + 0.5;
const MIN_D = 44;
const LABEL_MIN = 90;
const HERO_D = 124;
const DEFAULT_CANVAS = { width: 350, height: 470 };

const normalizeView = (v) => (v === "bubbles" ? "bubbles" : "cards");
const num = (v) => (Number.isFinite(v) ? v : 0);
const pad2 = (n) => String(n).padStart(2, "0");
const sumAmounts = (list) => round(list.reduce((s, e) => s + num(e.amount), 0));
const expensesOf = (budget) => (Array.isArray(budget?.expenses) ? budget.expenses : []);
const categoriesOf = (budget) => (Array.isArray(budget?.categories) ? budget.categories : []);
const byStatus = (budget, status) => expensesOf(budget).filter((e) => e.status === status);
const cmpDateId = (a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.id).localeCompare(String(b.id));
const plural = (n) => `${n} ${n === 1 ? "item" : "items"}`;

function parseIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return null;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y, mo, d };
}
const daysIn = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
const weekdayMon0 = (y, mo, d) => (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7;
function shortDate(iso) {
  const p = parseIso(iso);
  return p ? `${MONTHS[p.mo - 1].slice(0, 3)} ${p.d}` : "";
}

function inclusiveDays(startIso, endIso) {
  const a = parseIso(startIso);
  const b = parseIso(endIso);
  if (!a || !b) return 0;
  const ms = Date.UTC(b.y, b.mo - 1, b.d) - Date.UTC(a.y, a.mo - 1, a.d);
  return Math.round(ms / 86_400_000) + 1;
}

function periodWindow(budget, todayIso) {
  const today = parseIso(todayIso) ? String(todayIso).slice(0, 10) : localDate();
  let start = typeof budget?.startDate === "string" && parseIso(budget.startDate) ? budget.startDate.slice(0, 10) : null;
  let end = typeof budget?.endDate === "string" && parseIso(budget.endDate) ? budget.endDate.slice(0, 10) : null;
  if ((!start || !end) && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(budget?.period || ""))) {
    const y = Number(budget.period.slice(0, 4));
    const mo = Number(budget.period.slice(5, 7));
    start = `${budget.period}-01`;
    end = `${budget.period}-${pad2(daysIn(y, mo))}`;
  }
  if (!start || !end) {
    const p = parseIso(today) || parseIso(localDate());
    start = `${p.y}-${pad2(p.mo)}-01`;
    end = `${p.y}-${pad2(p.mo)}-${pad2(daysIn(p.y, p.mo))}`;
  }
  const asOf = today < start ? start : today > end ? end : today;
  return { start, end, asOf, today };
}

function totals(budget) {
  const paid = sumAmounts(byStatus(budget, "paid"));
  const committed = sumAmounts(byStatus(budget, "committed"));
  const planned = sumAmounts(byStatus(budget, "planned"));
  const total = num(budget?.total);
  const budgetSet = budget?.budgetSet !== false && total > 0;
  const left = round(total - paid - committed);
  return { paid, committed, planned, total, budgetSet, left, used: round(paid + committed), overBudget: budgetSet && left < 0 };
}

function categoryTotals(budget, category) {
  const own = expensesOf(budget).filter((e) => e.categoryId === category.id);
  const of = (s) => own.filter((e) => e.status === s);
  const paid = sumAmounts(of("paid"));
  const committed = sumAmounts(of("committed"));
  return {
    paid,
    committed,
    planned: sumAmounts(of("planned")),
    counts: { paid: of("paid").length, planned: of("planned").length, committed: of("committed").length },
    left: round(num(category.amount) - paid - committed),
  };
}

export function readDefaultTodayView(storage) {
  try {
    return normalizeView(storage ? storage.getItem(TODAY_VIEW_STORAGE_KEY) : null);
  } catch {
    return "cards";
  }
}

export function writeDefaultTodayView(storage, view) {
  const normalized = normalizeView(view);
  try {
    if (storage) storage.setItem(TODAY_VIEW_STORAGE_KEY, normalized);
  } catch {
    /* ignore */
  }
  return normalized;
}

export function parseTodayDeepLink(rawUrl) {
  if (typeof rawUrl !== "string") return { matched: false };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { matched: false };
  let params;
  let pathView = null;
  if (trimmed.startsWith("?")) {
    params = new URLSearchParams(trimmed);
  } else {
    let url;
    try {
      url = new URL(trimmed);
    } catch {
      return { matched: false };
    }
    if (url.protocol !== "fenu:" && url.protocol !== "tabcheck:") return { matched: false };
    const host = url.hostname.toLowerCase();
    const segs = url.pathname.replace(/^\/+/, "").replace(/\/+$/, "").toLowerCase().split("/").filter(Boolean);
    if (host === "today") {
      if (segs.length > 1) return { matched: false };
      pathView = segs[0] ?? null;
    } else if (host === "" && segs[0] === "today") {
      if (segs.length > 2) return { matched: false };
      pathView = segs[1] ?? null;
    } else {
      return { matched: false };
    }
    params = url.searchParams;
  }
  const view = params.get("view") || pathView;
  if (view === "cards" || view === "bubbles") return { matched: true, view, level: 0 };
  if (view === "breakdown") {
    const categoryId = params.get("category") || params.get("categoryId");
    const bucket = params.get("bucket");
    if (categoryId && bucket && BUCKETS.includes(bucket)) {
      return { matched: true, view: "bubbles", level: 2, categoryId, bucket };
    }
    return { matched: true, view: "bubbles", level: 0 };
  }
  return { matched: false };
}

const ICON_RULES = [
  ["cat-subscriptions", /subscri|streaming|netflix|spotify|membership/],
  ["cat-groceries", /grocer|supermarket|market/],
  ["cat-dining", /dining|restaurant|\beat|food|coffee|cafe|takeout|takeaway|lunch|dinner/],
  ["cat-transport", /transport|\bcar\b|fuel|\bgas\b|petrol|uber|taxi|commut|\bbus\b|train|parking|transit/],
  ["cat-bills", /\bbills?\b|utilit|electric|water|internet|phone|insurance/],
  ["cat-health", /health|medic|doctor|pharma|dental|gym|fitness|wellness/],
  ["cat-treats", /treat|snack|dessert|candy|sweet|fun|entertain|hobb/],
  ["cat-housing", /hous|rent|mortgage|home|furnitur/],
  ["cat-travel", /travel|trip|holiday|vacation|flight|hotel/],
  ["cat-shopping", /shop|cloth|apparel|fashion|retail/],
];

export function categoryIconKey(name) {
  const n = String(name || "").toLowerCase();
  for (const [key, re] of ICON_RULES) if (re.test(n)) return key;
  return "money-budget";
}

export function buildWidgetSnapshotData(budget, todayIso = localDate(), toCheckCount = 0, updatedAt = Date.now()) {
  const t = totals(budget);
  const range = periodWindow(budget, todayIso);
  const todayParts = parseIso(range.today) || parseIso(localDate());
  const p = parseIso(range.asOf) || todayParts || parseIso(localDate());
  const { y, mo } = p;
  const daysInMonth = daysIn(y, mo);
  const todayInMonth = Boolean(todayParts && todayParts.y === y && todayParts.mo === mo);
  const todayDay = todayInMonth ? todayParts.d : 0;
  const monthIsFuture = Boolean(todayParts && (todayParts.y < y || (todayParts.y === y && todayParts.mo < mo)));
  const prefix = `${y}-${pad2(mo)}-`;
  const periodDays = Math.max(1, inclusiveDays(range.start, range.end));
  const elapsedDays = range.today < range.start ? 0 : inclusiveDays(range.start, range.asOf);
  const daysLeft = range.today > range.end ? 0 : inclusiveDays(range.asOf, range.end);
  const endParts = parseIso(range.end);
  const monthLabel = `${MONTHS[mo - 1]} ${y}`;
  const periodEndLabel = endParts ? `${MONTHS[endParts.mo - 1].slice(0, 3)} ${endParts.d}` : `${MONTHS[mo - 1].slice(0, 3)} ${daysInMonth}`;

  const perDay = new Array(daysInMonth + 1).fill(0);
  for (const e of expensesOf(budget)) {
    if (e.status === "paid" && typeof e.date === "string" && e.date.startsWith(prefix)) {
      const d = parseInt(e.date.slice(8, 10), 10);
      if (d >= 1 && d <= daysInMonth) perDay[d] += num(e.amount);
    }
  }
  const maxDaySpend = round(Math.max(0, ...perDay));
  const days = [];
  let daysWithSpending = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const amount = round(perDay[d]);
    if (amount > 0) daysWithSpending++;
    const ratio = maxDaySpend > 0 ? amount / maxDaySpend : 0;
    const level = amount <= 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
    days.push({ day: d, iso: `${prefix}${pad2(d)}`, amount, level, isToday: todayInMonth && d === todayDay, isFuture: monthIsFuture || (todayInMonth && d > todayDay) });
  }

  const catById = new Map(categoriesOf(budget).map((c) => [c.id, c]));
  const upcoming = expensesOf(budget)
    .filter((e) => (e.status === "planned" || e.status === "committed") && String(e.date || "") >= range.asOf && String(e.date || "") <= range.end)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || num(b.amount) - num(a.amount) || String(a.id).localeCompare(String(b.id)));
  const items = upcoming
    .slice(0, 6)
    .map((e) => {
      const categoryName = catById.get(e.categoryId)?.name ?? "";
      return {
        id: e.id,
        date: e.date,
        dateLabel: shortDate(e.date),
        description: e.description ?? "",
        amount: num(e.amount),
        status: e.status,
        categoryId: e.categoryId,
        categoryName,
        iconKey: categoryIconKey(categoryName),
      };
    });

  return {
    leftToSpend: {
      left: t.left,
      budget: t.total,
      paid: t.paid,
      committed: t.committed,
      planned: t.planned,
      used: t.used,
      usedPct: t.budgetSet ? Math.round((t.used / t.total) * 1000) / 10 : 0,
      dailyAllowance: t.budgetSet && daysLeft > 0 ? round(Math.max(0, t.left) / daysLeft) : 0,
      daysLeft,
      elapsedPct: Math.round((elapsedDays / periodDays) * 100),
      overBudget: t.overBudget,
      budgetSet: t.budgetSet,
      periodLabel: monthLabel,
      periodEndLabel,
      periodEnd: range.end,
      updatedAt,
    },
    spendingDays: {
      monthLabel,
      year: y,
      month: mo,
      daysInMonth,
      startWeekdayMon0: weekdayMon0(y, mo, 1),
      todayDay,
      elapsedDays: monthIsFuture ? 0 : todayInMonth ? todayDay : daysInMonth,
      daysWithSpending,
      maxDaySpend,
      days,
    },
    comingUp: {
      totalAmount: sumAmounts(upcoming),
      untilLabel: periodEndLabel,
      items,
    },
    toCheckCount,
  };
}

/* ---------- deterministic collision separation ---------- */

function overlaps(items, gap) {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r + gap) return true;
    }
  }
  return false;
}

const canvasMetrics = (width) => {
  const scale = width / DEFAULT_CANVAS.width;
  const minD = Math.max(LABEL_MIN, MIN_D, Math.round(MIN_D * scale));
  const gap = Math.max(4, GAP * scale);
  return {
    scale,
    minD,
    gap,
    pad: gap + 0.5,
    heroD: Math.max(minD + 32, Math.round(HERO_D * scale), 118),
    size: (n) => Math.max(minD, Math.round(n * scale)),
  };
};

const labelFloor = (label, minD) => {
  const n = String(label || "").trim().length;
  if (n >= 14) return Math.max(minD, 110);
  if (n >= 9) return Math.max(minD, 98);
  return minD;
};

function clampItem(it, w, h) {
  if (it.fixed) return;
  it.x = Math.min(w - it.r - 2, Math.max(it.r + 2, it.x));
  it.y = Math.min(h - it.r - 2, Math.max(it.r + 2, it.y));
}

function clampLevel1Node(node, w, h, inset) {
  const r = node.diameter / 2;
  node.x = r1(Math.min(w - r - inset, Math.max(r + inset, node.x)));
  node.y = r1(Math.min(h - r - inset, Math.max(r + inset, node.y)));
}

// Fit Paid / hero / Planned on one row. Prefer readable bucket labels, then a
// larger centre, and only then a tighter canvas inset. The canvas itself is
// already padded in from the screen, so a 0 canvas inset still stays inside.
function fitLevel1Row(width, heroD, bucketD, gap) {
  let inset = 8;
  let sideGap = Math.max(gap, 7);
  let hero = heroD;
  let bucket = bucketD;
  const fits = () => inset * 2 + bucket * 2 + hero + sideGap * 2 <= width + 0.01;
  while (!fits() && inset > 0) inset -= 1;
  while (!fits() && sideGap > 7) sideGap = Math.max(7, sideGap - 0.5);
  while (!fits() && bucket > 90) bucket -= 1;
  while (!fits() && hero > 100) hero -= 1;
  while (!fits() && bucket > 80) bucket -= 1;
  while (!fits() && hero > 88) hero -= 1;
  while (!fits() && bucket > 44) bucket -= 1;
  const spare = width - (bucket * 2 + hero + sideGap * 2);
  inset = Math.max(0, Math.min(8, Math.floor(spare / 2)));
  return { inset, sideGap, hero, bucket };
}

function separate(items, w, h, passes, pad = PAD) {
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.fixed && b.fixed) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const min = a.r + b.r + pad;
        if (dist >= min) continue;
        if (dist < 1e-6) {
          const ang = (i * 7 + j * 13) * 0.7;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          dist = 1;
        }
        const ux = dx / dist;
        const uy = dy / dist;
        const push = min - Math.hypot(b.x - a.x, b.y - a.y) || min;
        const fa = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        const fb = b.fixed ? 0 : a.fixed ? 1 : 0.5;
        a.x -= ux * push * fa;
        a.y -= uy * push * fa;
        b.x += ux * push * fb;
        b.y += uy * push * fb;
        moved = true;
      }
    }
    for (const it of items) clampItem(it, w, h);
    if (!moved) break;
  }
}

function relax(items, w, h, minD = MIN_D, gap = GAP, pad = PAD) {
  for (let attempt = 0; attempt < 28; attempt++) {
    separate(items, w, h, 120, pad);
    if (!overlaps(items, gap + 0.2)) return;
    let shrunk = false;
    for (const it of items) {
      if (it.fixed) continue;
      const floor = Math.max(minD, it.minD || minD);
      const d = Math.max(floor, Math.floor(it.d * 0.96));
      if (d < it.d) {
        it.d = d;
        it.r = d / 2;
        shrunk = true;
      }
    }
    if (!shrunk) {
      separate(items, w, h, 60, pad);
      return;
    }
  }
}

const r1 = (n) => Math.round(n * 10) / 10;
const canvasOf = (c) => ({
  width: Number.isFinite(c?.width) && c.width > 0 ? c.width : DEFAULT_CANVAS.width,
  height: Number.isFinite(c?.height) && c.height > 0 ? c.height : DEFAULT_CANVAS.height,
});

export function buildBubbleOverviewLayout(budget, toCheckCount = 0, canvasSize = DEFAULT_CANVAS) {
  const { width, height } = canvasOf(canvasSize);
  const metrics = canvasMetrics(width);
  const cx = width / 2;
  const cy = height / 2;
  const t = totals(budget);

  const items = [];
  items.push({
    fixed: true,
    x: cx,
    y: cy,
    d: metrics.heroD,
    r: metrics.heroD / 2,
    node: {
      id: "hero-left",
      kind: "hero",
      label: "Left to spend",
      amount: t.left,
      sublabel: t.budgetSet ? (t.overBudget ? "Over budget" : `of ${money(t.total)}`) : "No budget set",
      overBudget: t.overBudget,
      budgetSet: t.budgetSet,
    },
  });

  const cats = categoriesOf(budget)
    .map((c, i) => ({ c, i }))
    .sort((a, b) => num(b.c.amount) - num(a.c.amount) || a.i - b.i)
    .slice(0, 16)
    .map((x) => x.c);
  const maxAmt = Math.max(1, ...cats.map((c) => num(c.amount)));
  cats.forEach((c, i) => {
    const floor = labelFloor(c.name, metrics.minD);
    const d = Math.max(floor, metrics.size(Math.round(72 + 20 * Math.sqrt(Math.max(0, num(c.amount)) / maxAmt))));
    const ang = i * 2.39996323 - Math.PI / 2 + 0.42;
    const dist = metrics.heroD / 2 + metrics.gap + d / 2 + 28 * metrics.scale * Math.sqrt(i);
    const ct = categoryTotals(budget, c);
    items.push({
      fixed: false,
      minD: floor,
      x: cx + Math.cos(ang) * dist,
      y: cy + Math.sin(ang) * dist,
      d,
      r: d / 2,
      node: {
        id: `cat:${c.id}`,
        kind: "category",
        categoryId: c.id,
        label: c.name,
        amount: ct.left < 0 ? ct.left : num(c.amount),
        budgetAmount: num(c.amount),
        left: ct.left,
        overBudget: ct.left < 0,
        iconKey: categoryIconKey(c.name),
      },
    });
  });

  const income = Array.isArray(budget?.incomeEntries)
    ? incomeTotals(budget).received
    : sumAmounts(Array.isArray(budget?.income) ? budget.income : []);
  const recurringExpenses = expensesOf(budget).filter((e) => e.repeatId || e.recurring);
  const coveredRules = new Set(recurringExpenses.map((e) => e.repeatId).filter(Boolean));
  const uncoveredRules = (Array.isArray(budget?.repeatRules) ? budget.repeatRules : []).filter((rule) => rule?.id && !coveredRules.has(rule.id));
  const recurring = round(sumAmounts(recurringExpenses) + sumAmounts(uncoveredRules));
  const anchors = [
    { id: "anchor-income", kind: "anchor", label: "Income", amount: income },
    { id: "anchor-committed", kind: "anchor", label: "Committed", amount: t.committed },
    { id: "anchor-planned", kind: "anchor", label: "Planned", amount: t.planned },
    { id: "anchor-paid", kind: "anchor", label: "Paid", amount: t.paid },
    { id: "anchor-recurring", kind: "anchor", label: "Recurring", amount: recurring },
    { id: "anchor-tocheck", kind: "tocheck", label: "To check", amount: 0, badgeCount: toCheckCount },
  ];
  anchors.forEach((a, k) => {
    const ang = -Math.PI / 2 + (k * Math.PI) / 3;
    const floor = labelFloor(a.label, metrics.minD);
    const d = Math.max(floor, metrics.size(86));
    const inset = d / 2 + 2;
    items.push({
      fixed: false,
      minD: floor,
      x: cx + Math.cos(ang) * Math.max(0, width / 2 - inset),
      y: cy + Math.sin(ang) * Math.max(0, height / 2 - inset),
      d,
      r: d / 2,
      node: a,
    });
  });

  relax(items, width, height, metrics.minD, metrics.gap, metrics.pad);

  return {
    width,
    height,
    nodes: items.map((it) => ({ ...it.node, diameter: Math.max(metrics.minD, it.d), x: r1(it.x), y: r1(it.y) })),
  };
}

export function buildLevel1Cluster(budget, categoryId, canvasSize = DEFAULT_CANVAS) {
  const category = categoriesOf(budget).find((c) => c.id === categoryId);
  if (!category) return null;
  const { width, height } = canvasOf(canvasSize);
  const metrics = canvasMetrics(width);
  const cx = width / 2;
  const cy = height / 2;
  const ct = categoryTotals(budget, category);
  const bubbles = BUCKETS.map((bucket) => {
    let amount;
    let count;
    let quiet;
    let caption;
    let overBudget;
    if (bucket === "left") {
      amount = ct.left;
      count = ct.counts.paid + ct.counts.committed;
      quiet = false;
      caption = "";
      overBudget = amount < 0;
    } else {
      amount = ct[bucket];
      count = ct.counts[bucket];
      quiet = amount === 0 && count === 0;
      caption = quiet ? "none" : plural(count);
    }
    const out = {
      bucket,
      label: bucket === "left" && overBudget ? "Over" : BUCKET_LABELS[bucket],
      amount,
      count,
      caption,
      quiet,
      iconKey: `bucket-${bucket}`,
      x: cx,
      y: cy,
      diameter: Math.max(labelFloor(BUCKET_LABELS[bucket], metrics.minD), metrics.size(quiet ? 72 : 96)),
    };
    if (bucket === "left") out.overBudget = overBudget;
    return out;
  });
  const desiredBucketD = Math.max(...bubbles.map((b) => b.diameter));
  const fitted = fitLevel1Row(width, metrics.heroD, desiredBucketD, metrics.gap);
  const inset = fitted.inset;
  const sideGap = fitted.sideGap;
  const heroD = fitted.hero;
  for (const bubble of bubbles) {
    bubble.diameter = fitted.bucket;
  }
  const maxBucketR = fitted.bucket / 2;
  const ring = heroD / 2 + maxBucketR + sideGap;
  const maxR = Math.max(0, width / 2 - inset - maxBucketR);
  const R = Math.min(ring, maxR);
  // Paid left, Planned right, Committed upper-right, Left below — v13 Level 1.
  // The diagonal ring stays large enough for the label gap even when the side
  // bubbles sit on the canvas edge.
  const committedAng = -Math.PI / 3.1;
  const committedX = Math.min(maxR, ring * Math.cos(committedAng));
  const committedY = ring * Math.sin(-committedAng);
  const spots = [
    [-R, 10 * metrics.scale],
    [R, 10 * metrics.scale],
    [committedX, -committedY],
    [0, ring],
  ];
  bubbles.forEach((b, i) => {
    b.x = r1(cx + spots[i][0]);
    b.y = r1(cy + spots[i][1]);
    clampLevel1Node(b, width, height, inset);
  });

  const items = [
    { fixed: true, x: cx, y: cy, d: heroD, r: heroD / 2, id: null },
    ...bubbles.map((b) => ({ fixed: true, x: b.x, y: b.y, d: b.diameter, r: b.diameter / 2, id: null })),
  ];
  const neighborInset = Math.max(inset, 8);
  const others = categoriesOf(budget).filter((c) => c.id !== categoryId).slice(0, 8);
  others.forEach((c, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(others.length, 1) + Math.PI / 8;
    const d = Math.max(labelFloor(c.name, metrics.minD), Math.round(78 * metrics.scale));
    const edge = d / 2 + neighborInset;
    items.push({
      fixed: false,
      x: cx + Math.cos(ang) * Math.max(0, width / 2 - edge),
      y: cy + Math.sin(ang) * Math.max(0, height / 2 - edge),
      d,
      r: d / 2,
      id: c,
    });
  });
  relax(items, width, height, metrics.minD, metrics.gap, metrics.pad);
  const clampNeighbors = () => {
    for (const it of items) {
      if (!it.id) continue;
      it.x = Math.min(width - it.r - neighborInset, Math.max(it.r + neighborInset, it.x));
      it.y = Math.min(height - it.r - neighborInset, Math.max(it.r + neighborInset, it.y));
    }
  };
  clampNeighbors();
  for (let pass = 0; pass < 10; pass++) {
    separate(items, width, height, 40, Math.max(metrics.pad, 7));
    clampNeighbors();
  }
  for (const neighbor of items.filter((it) => it.id)) {
    for (let guard = 0; guard < 16; guard++) {
      const tight = items.some((other) => {
        if (other === neighbor) return false;
        const gap = Math.hypot(neighbor.x - other.x, neighbor.y - other.y) - neighbor.r - other.r;
        return gap < 7;
      });
      if (!tight || neighbor.d <= 88) break;
      neighbor.d -= 2;
      neighbor.r = neighbor.d / 2;
      separate(items, width, height, 20, Math.max(metrics.pad, 7));
      clampNeighbors();
    }
  }

  return {
    width,
    height,
    categoryId: category.id,
    center: {
      kind: "category",
      dark: true,
      label: category.name,
      amount: num(category.amount),
      iconKey: categoryIconKey(category.name),
      x: cx,
      y: cy,
      diameter: heroD,
    },
    bubbles,
    neighbors: items
      .filter((it) => it.id)
      .map((it) => ({
        categoryId: it.id.id,
        label: it.id.name,
        iconKey: categoryIconKey(it.id.name),
        dimmed: true,
        x: r1(it.x),
        y: r1(it.y),
        diameter: Math.max(44, it.d),
      })),
  };
}

export function computeCapsuleHeight(amount, minAmount, maxAmount) {
  if (maxAmount <= minAmount) return 112;
  const t = Math.max(0, Math.min(1, (amount - minAmount) / (maxAmount - minAmount)));
  return Math.round(56 + 112 * Math.pow(t, 0.6));
}

const capsule = (fields) => ({ width: 56, iconSize: 22, radius: 28, dateLabel: null, ...fields });

export function buildLevel2Stream(budget, categoryId, bucket) {
  const category = categoriesOf(budget).find((c) => c.id === categoryId);
  if (!category || !BUCKETS.includes(bucket)) return null;
  const ct = categoryTotals(budget, category);
  const iconKey = categoryIconKey(category.name);
  const base = { categoryId: category.id, categoryName: category.name, bucket, bucketLabel: BUCKET_LABELS[bucket] };

  if (bucket === "left") {
    const sums = [
      { id: "sum-budget", label: "Budget", amount: num(category.amount) },
      { id: "sum-paid", label: "− Paid", amount: ct.paid },
      { id: "sum-committed", label: "− Committed", amount: ct.committed },
      { id: "sum-left", label: "= Left", amount: ct.left },
    ];
    const abs = [...sums.map((s) => Math.abs(s.amount)), Math.abs(ct.left)];
    const lo = Math.min(...abs);
    const hi = Math.max(...abs);
    return {
      ...base,
      totalAmount: ct.left,
      count: 4,
      isEmpty: false,
      emptyMessage: null,
      showLines: true,
      headerCapsule: capsule({ id: "header", kind: "header", label: category.name, amount: ct.left, iconKey, height: computeCapsuleHeight(Math.abs(ct.left), lo, hi) }),
      rows: sums.map((s) => capsule({ ...s, kind: "sum", iconKey, height: computeCapsuleHeight(Math.abs(s.amount), lo, hi) })),
    };
  }

  const items = expensesOf(budget)
    .filter((e) => e.categoryId === category.id && e.status === bucket)
    .sort(cmpDateId);
  const totalAmount = sumAmounts(items);
  if (items.length === 0) {
    return {
      ...base,
      totalAmount: 0,
      count: 0,
      isEmpty: true,
      emptyMessage: `Nothing ${bucket} in ${category.name} yet.`,
      showLines: false,
      headerCapsule: capsule({ id: "header", kind: "header", label: category.name, amount: 0, iconKey, height: 56 }),
      rows: [],
    };
  }
  const all = [totalAmount, ...items.map((i) => num(i.amount))];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  return {
    ...base,
    totalAmount,
    count: items.length,
    isEmpty: false,
    emptyMessage: null,
    showLines: true,
    headerCapsule: capsule({ id: "header", kind: "header", label: category.name, amount: totalAmount, iconKey, height: computeCapsuleHeight(totalAmount, lo, hi) }),
    rows: items.map((e) =>
      capsule({
        id: e.id,
        kind: "expense",
        label: e.description ?? "",
        amount: num(e.amount),
        dateLabel: shortDate(e.date),
        iconKey,
        height: computeCapsuleHeight(num(e.amount), lo, hi),
      }),
    ),
  };
}

export function buildLevel3Focus(budget, categoryId, bucket, expenseId) {
  const category = categoriesOf(budget).find((c) => c.id === categoryId);
  if (!category || !BUCKETS.includes(bucket) || bucket === "left") return null;
  const items = expensesOf(budget)
    .filter((e) => e.categoryId === category.id && e.status === bucket)
    .sort(cmpDateId);
  const idx = items.findIndex((e) => e.id === expenseId);
  if (idx < 0) return null;
  const expense = items[idx];
  const total = sumAmounts(items);
  const before = sumAmounts(items.slice(0, idx));
  const label = BUCKET_LABELS[bucket];
  return {
    expense,
    categoryName: category.name,
    iconKey: categoryIconKey(category.name),
    bucket,
    bucketLabel: label,
    rankLabel: `${idx + 1} of ${items.length}`,
    dateLabel: shortDate(expense.date),
    statusLabel: label,
    bucketSharePct: total > 0 ? Math.round((num(expense.amount) / total) * 100) : 0,
    cumulativeBefore: before,
    cumulativeAfter: round(before + num(expense.amount)),
    categoryBudget: num(category.amount),
    categoryLeft: categoryTotals(budget, category).left,
  };
}
