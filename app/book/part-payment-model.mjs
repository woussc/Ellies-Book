import { appendActivity } from "./activity-model.mjs";
import { observedLedgerIds, nextLedgerId } from "./finance-id-model.mjs";
import { activeBudget, updateLibraryProject } from "./library-model.mjs";
import { settleAccounts, totals, validateBudget } from "./model.mjs";
import { formatMoney } from "./currency-model.mjs";
import { splitExpensePayment } from "./payment-split.mjs";
import { includesPeriodDate, periodId } from "./repeat-model.mjs";

const cents = amount => Math.round(amount * 100);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const paymentOf = event => event.after?.action === "part-payment" ? event.after : null;

export function reviewPartPayment(project, entryId, amount, date) {
  const before = project.expenses.find(entry => entry.id === entryId);
  if (!before || !["committed", "planned"].includes(before.status))
    throw new Error("Choose an open Planned or Committed bill.");
  if (!Number.isFinite(amount) || cents(amount) < 1 || Math.abs(amount * 100 - cents(amount)) > 0.0001 || cents(amount) > cents(before.amount))
    throw new Error("Enter a payment amount in cents up to the open balance.");
  if (!includesPeriodDate(project, date)) throw new Error("Choose a valid payment date in the open budget period.");
  const remaining = (cents(before.amount) - cents(amount)) / 100;
  const { left } = totals(project);
  return { id: crypto.randomUUID(), projectId: project.id, period: periodId(project), before: structuredClone(before),
    amount, date, remaining, roomLeft: before.status === "planned" ? (cents(left) - cents(amount)) / 100 : left };
}

export function payPart(project, review, actor) {
  const money = value => formatMoney(value, project.bookCurrency);
  if (typeof review?.id !== "string" || !review.id || project.events.some(event => paymentOf(event)?.id === review.id))
    throw new Error("This payment was already recorded or the review is invalid.");
  const current = project.expenses.find(entry => entry.id === review.before?.id);
  if (project.id !== review.projectId || periodId(project) !== review.period || !same(current, review.before))
    throw new Error("The bill changed. Review the payment again.");
  const check = reviewPartPayment(project, current.id, review.amount, review.date);
  if (check.roomLeft !== review.roomLeft) throw new Error("The budget changed. Review the payment again.");
  const amount = cents(review.amount) / 100;
  const { remaining, after } = check.remaining > 0
    ? splitExpensePayment(current, amount, review.date, nextLedgerId("expense", observedLedgerIds("expense", project), project.idAlignment, project.period))
    : { remaining: null, after: { ...current, status: "paid", history: [...current.history, "paid"], date: review.date } };
  const audit = { action: "part-payment", id: review.id, period: review.period, before: current, entry: after, remaining };
  const expenses = project.expenses.map(entry => entry.id === current.id ? remaining ?? after : entry);
  if (remaining) expenses.push(after);
  const withActivity = appendActivity(project, actor, { category: "Payment", subject: current.description, verb: "approved",
    entryId: after.id, period: review.period, evidence: [{ kind: "payment", id: review.id }], after: money(amount) });
  return validateBudget({ ...withActivity, ...settleAccounts(project, current, after), periodId: review.period, expenses, events: [...project.events, {
    text: `Recorded ${money(amount)} payment · ${current.description}`, at: new Date().toISOString(), after: audit,
  }] });
}

export function undoPartPayment(library, id, actor) {
  const project = activeBudget(library);
  if (!project) throw new Error("Open the project that recorded this payment.");
  const bookProjects = library.books.find(book => book.projects.some(other => other.id === project.id))?.projects ?? [project];
  const payment = project.events.map(paymentOf).find(event => event?.id === id);
  if (!payment || project.events.some(event => event.after?.action === "undo-part-payment" && event.after.id === id))
    throw new Error("This payment has already been undone or is unavailable.");
  const { before, entry, remaining, period } = payment;
  const get = key => project.expenses.find(expense => expense.id === key);
  const statementLinked = bookProjects.some(other => other.statementImports?.batches.some(batch => !batch.undone &&
    batch.items.some(item => item.projectId === project.id && item.period === period && item.entryId === entry.id)));
  if (periodId(project) !== period || !same(get(entry.id), entry) || (remaining && !same(get(remaining.id), remaining)) || statementLinked)
    throw new Error("This payment or bill has changed. Undo the later change first.");
  const expenses = project.expenses.filter(expense => !remaining || expense.id !== entry.id)
    .map(expense => expense.id === before.id ? before : expense);
  const withActivity = appendActivity(project, actor, { category: "Payment", subject: before.description,
    verb: "undid payment", entryId: entry.id, period, evidence: [{ kind: "payment", id }] });
  const reversed = settleAccounts(project, entry, remaining ? null : before);
  return updateLibraryProject(library, validateBudget({ ...withActivity, ...reversed, expenses, events: [...project.events, {
    text: `Undid payment · ${before.description}`, at: new Date().toISOString(), after: { action: "undo-part-payment", id },
  }] }));
}
