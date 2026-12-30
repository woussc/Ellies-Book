import { round, totals, incomeTotals, balanceProfile, localDate } from "./model.mjs";
import { buildWidgetSnapshotData } from "./tabcheck-today-model.mjs";
import { folioView, sectionAmount, sectionEntries, sectionLabel } from "./folio-model.mjs";
import { categoryKind, comparisonRows, paidHistory, safeDisplay, signalData, signalDisplay, signalRing, usableCardColor } from "./signal-model.mjs";
import { periodDateBounds, periodId, validRepeatDate } from "./repeat-model.mjs";

const widgetEntry = (entry, budget) => ({
  description: entry.description,
  amount: round(entry.amount),
  status: entry.status,
  date: entry.date,
  category: budget.categories.find((category) => category.id === entry.categoryId)?.name || "Uncategorised",
  note: !!entry.notes,
});

function widgetFigures(budget, owner) {
  const data = signalData(budget, owner);
  return {
    approved: data.approved,
    planned: data.planned,
    paid: data.paid,
    committed: data.committed,
    exposure: data.exposure,
    left: data.left,
    count: data.count,
  };
}

function widgetDisplay(budget, owner, section, source, viewport = "phone") {
  return safeDisplay(budget, owner, signalDisplay(budget, viewport, owner, section, source), section);
}

function widgetBlock(budget, cardWindow) {
  const owner = cardWindow.owner;
  const section = cardWindow.section;
  const source = cardWindow.sourceNodeId;
  const category = budget.categories.find((item) => item.id === owner);
  const parentName = owner === "budget" ? "Budget" : category?.name || "Category";
  const entries = sectionEntries(budget, owner, section);
  const figures = widgetFigures(budget, owner);
  const total = totals(budget);
  const overRoot = owner === "budget" && section === "left" && budget.budgetSet !== false && total.left < 0;
  const display = widgetDisplay(budget, owner, section, source);
  const history = display === "history" ? paidHistory(budget, owner) : null;
  const customColor = budget.customization?.[source]?.color;
  return {
    id: source,
    owner,
    ownerName: parentName,
    section,
    title: overRoot ? "Over by" : sectionLabel(section),
    label: sectionLabel(section),
    amount: overRoot ? round(-total.left) : round(sectionAmount(budget, owner, section)),
    amountLabel: budget.budgetSet === false && section === "left" ? "Not set" : null,
    count: entries.length,
    display,
    kind: owner === "budget" ? "budget" : categoryKind(parentName),
    color: usableCardColor(customColor) ? customColor : "",
    pulled: true,
    overBudget: owner !== "budget" && figures.left !== null && figures.left < 0,
    overAmount: owner !== "budget" && figures.left !== null && figures.left < 0 ? round(-figures.left) : 0,
    figures,
    entries: entries.slice(0, 4).map((entry) => widgetEntry(entry, budget)),
    comparison: display === "comparison" ? comparisonRows(budget, owner, section).slice(0, 6).map((row) => ({ label: row.label, amount: round(row.amount), stage: row.stage })) : [],
    history: history ? { start: history.start, end: history.end, amount: history.amount, points: history.points.map((point) => ({ date: point.date, amount: point.amount })) } : null,
    ring: null,
    webSpan: cardWindow.webSpan,
  };
}

function overviewBlock(budget) {
  const source = "budget";
  const display = widgetDisplay(budget, "budget", undefined, source);
  const data = widgetFigures(budget, "budget");
  const ring = display === "ring" ? signalRing(data, true) : null;
  const customColor = budget.customization?.budget?.color;
  return {
    id: "budget/overview",
    owner: "budget",
    ownerName: "Budget",
    section: "overview",
    title: "Budget",
    label: "Whole project",
    amount: data.left ?? data.exposure,
    amountLabel: budget.budgetSet === false ? "Not set" : null,
    count: data.count,
    display,
    kind: "budget",
    color: usableCardColor(customColor) ? customColor : "",
    pulled: false,
    overBudget: data.left !== null && data.left < 0,
    overAmount: data.left !== null && data.left < 0 ? round(-data.left) : 0,
    figures: data,
    entries: budget.expenses.slice(0, 4).map((entry) => widgetEntry(entry, budget)),
    comparison: display === "comparison" ? comparisonRows(budget, "budget", "paid").slice(0, 6).map((row) => ({ label: row.label, amount: round(row.amount), stage: row.stage })) : [],
    history: display === "history" ? paidHistory(budget, "budget") : null,
    ring,
    webSpan: 6,
  };
}

export function nativeWidgetBlocks(budget) {
  const cardWindows = folioView(budget).windows.filter((cardWindow) => cardWindow.owner === "budget" || budget.categories.some((category) => category.id === cardWindow.owner));
  const blocks = cardWindows.map((cardWindow) => widgetBlock(budget, cardWindow));
  return [...blocks, overviewBlock(budget)];
}

export function nativeBudgetSnapshot(budget, now = Date.now(), toCheckCount = null, widgetBookName) {
  const total = totals(budget);
  const income = incomeTotals(budget);
  const balance = balanceProfile(budget);
  const invalidMonthLabel = /^\d{4}-\d{2}$/.test(budget.period) && !validRepeatDate(`${budget.period}-01`);
  const periodDates = invalidMonthLabel && !(budget.startDate && budget.endDate) ? undefined : periodDateBounds(budget) ?? {};
  return {
    bookId: budget.id || "",
    bookName: budget.name || "TabCheck budget",
    widgetBookName,
    period: budget.period || "Current period",
    periodId: periodId(budget),
    periodDates,
    toCheckCount,
    categories: budget.categories.map(({ id, name }) => ({ id, name, left: signalData(budget, id).left })),
    openBills: budget.expenses.filter(entry => entry.status === "committed" || entry.status === "planned")
      .map(({ id, description, amount }) => ({ id, description, openCents: Math.round(amount * 100) })),
    currency: "USD",
    budgetSet: budget.budgetSet !== false,
    remaining: round(total.left),
    paid: round(total.spent),
    committed: round(total.committed),
    planned: round(budget.expenses.filter((entry) => entry.status === "planned").reduce((sum, entry) => sum + entry.amount, 0)),
    committedCount: budget.expenses.filter((entry) => entry.status === "committed").length,
    expectedIncome: income.expected,
    receivedIncome: income.received,
    cashPosition: balance.cashPosition,
    projectedPosition: balance.projectedPosition,
    updatedAt: Math.floor(now / 1000),
    blocks: nativeWidgetBlocks(budget),
    tabcheckWidgets: buildWidgetSnapshotData(budget, localDate(new Date(now ?? Date.now())), toCheckCount ?? 0, typeof now === 'number' ? now : Date.now()),
  };
}

export function nativeRoomLeft(snapshot, category) {
  const query = category.trim().toLowerCase();
  if (!query) return null;
  const exact = snapshot.categories.find(item => item.id === category);
  const named = snapshot.categories.filter(item => item.name.trim().toLowerCase() === query);
  const match = exact ?? (named.length === 1 ? named[0] : null);
  return match ? { ...match, bookName: snapshot.bookName, period: snapshot.period, currency: snapshot.currency } : null;
}
