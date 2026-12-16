import test from "node:test";
import assert from "node:assert/strict";
import { blankBudget, editBudgetDetails, editExpense, totals } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, restoreLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { makeActivity, validActivityEvent } from "../app/book/activity-model.mjs";
import { validateAndNormalizeAgentProposal } from "../app/book/agent-proposal-model.mjs";
import { payPart, reviewPartPayment, undoPartPayment } from "../app/book/part-payment-model.mjs";
import { entryProvenance } from "../app/book/provenance-model.mjs";
import { stageDraft, stageNativeDraft, classifyNativeSpend, stageMonthCloseDrafts, listDrafts, discardDraft, reviewDrafts, approveDrafts } from "../app/book/draft-queue-model.mjs";
import { advanceCheckIns, checkInAlerts, draftMonthClose, monthCloseAlert, quietHoursEnd } from "../app/book/check-in-model.mjs";
import { nativeIntakeRoute } from "../app/book/native-intake-model.mjs";
import { applyStatement, undoStatement } from "../app/book/statement-model.mjs";
import { nextPeriodId, openPeriod, periodId, saveRepeatingEntry } from "../app/book/repeat-model.mjs";

const date = "2026-12-14";
const bill = { id: "EX0042", description: "Printer", categoryId: "tools", status: "committed", history: ["planned", "committed"], amount: 620, date };
const fixture = (entry = bill) => changeLibrary(emptyLibrary(), { type: "book", name: "Home", project: {
  ...blankBudget(), id: "project", total: 1000, budgetSet: true, period: "2026-12", created: true,
  categories: [{ id: "tools", name: "Tools", owner: "", glCode: "", amount: 800 }],
  expenses: [entry], incomeEntries: [{ id: "IN0001", description: "Salary", amount: 1500, status: "received", history: ["received"], date }],
} });
const undoPayment = (library, project, id, actor) =>
  activeBudget(undoPartPayment(changeLibrary(library, {type: "update", project}), id, actor));

test("native Share and Siri writes replay into To check without altering the ledger", () => {
  const library = fixture(), storage = store(), saved = serializeLibrary(library);
  const base = { version: 1, projectId: "project", period: "2026-12" };
  const payloads = [
    { kind: "share", format: "photo", name: "Receipt.jpg" },
    { kind: "share", format: "pdf", name: "Receipt.pdf", attached: true },
    { kind: "share", format: "email", name: "Forwarded bill", text: "December bill" },
    { kind: "log-spend", description: "Coffee", cents: 1200, date },
    { kind: "part-payment", entryId: bill.id, description: bill.description, openCents: 62000, cents: 2500, date },
  ].map(payload => ({ ...base, id: crypto.randomUUID(), ...payload }));
  const drafts = payloads.map(payload => stageNativeDraft(storage, library, payload));
  assert.deepEqual(payloads.map(payload => stageNativeDraft(storage, library, payload)), drafts);
  assert.throws(() => stageNativeDraft(storage, library, { ...payloads[1], name: "Different.pdf" }), /already used/);
  assert.throws(() => stageNativeDraft(storage, library, { ...payloads[1], period: "2026-11" }), /original project and period/);
  assert.throws(() => stageNativeDraft(storage, library, { ...payloads[3], cents: 12.3 }), /could not be read safely/);
  const review = reviewDrafts(library, storage, drafts.map(draft => draft.id));
  assert.deepEqual(review.visible.map(row => row.draft.intake), payloads);
  assert.ok(review.visible.slice(0, 4).every(row => row.error && row.changes === null));
  assert.equal(review.visible[4].error, null);
  assert.equal(serializeLibrary(library), saved);
  assert.equal(listDrafts(storage, library).length, 5);
  const paid = approveDrafts(library, storage, review, [drafts[4].id], "Maya");
  assert.equal(activeBudget(paid).expenses.find(entry => entry.id === bill.id).amount, 595);
  assert.equal(activeBudget(paid).expenses.find(entry => entry.status === "paid").amount, 25);
  assert.equal(stageNativeDraft(storage, paid, payloads[4]), null);
  assert.equal(listDrafts(storage, paid).length, 4);
  assert.throws(() => classifyNativeSpend(storage, library, drafts[1], "tools"), /spend draft changed/);
  assert.throws(() => classifyNativeSpend(storage, library, drafts[3], "missing"), /Choose a category/);
  classifyNativeSpend(storage, library, drafts[3], "tools");
  assert.equal(serializeLibrary(library), saved);
  assert.equal(stageNativeDraft(storage, library, payloads[3]).reviewedCategoryId, "tools");
  const classified = reviewDrafts(library, storage, [drafts[3].id]);
  const withCoffee = approveDrafts(library, storage, classified, [drafts[3].id], "Maya");
  assert.equal(activeBudget(withCoffee).expenses.find(entry => entry.description === "Coffee").categoryId, "tools");
});

test("a Siri part-payment draft cannot be approved against a changed balance", () => {
  const library = fixture(), storage = store();
  const draft = stageNativeDraft(storage, library, { version: 1, id: crypto.randomUUID(), projectId: "project", period: "2026-12",
    kind: "part-payment", entryId: bill.id, description: bill.description, openCents: 61900, cents: 2500, date });
  assert.match(reviewDrafts(library, storage, [draft.id]).visible[0].error, /open bill changed/);
  assert.deepEqual(activeBudget(library).expenses, [bill]);
});

test("widget URLs only route explicitly supported local Capture and To check links", () => {
  assert.equal(nativeIntakeRoute("fenu://capture"), "quick-add");
  assert.equal(nativeIntakeRoute("fenu://to-check"), "queue");
  for (const url of ["https://capture", "fenu://capture/path", "fenu://to-check?approve=1", "fenu://user@capture", "fenu://board/example", "fenu://capture:321", "bad", "fenu://capture?", "fenu://to-check#", " fenu://capture "])
    assert.equal(nativeIntakeRoute(url), null);
});

test("renaming a legacy period preserves its queue and date range across reload", () => {
  const library = fixture(), storage = store(), project = activeBudget(library);
  assert.equal(project.periodId, undefined);
  const draft = stageDraft(storage, library, pasted("Cable"));
  const renamed = editBudgetDetails(project, {period:"Holiday December"});
  const reopened = parseLibrary(serializeLibrary(changeLibrary(library, {type:"update", project:renamed})));
  assert.equal(activeBudget(reopened).period, "Holiday December");
  assert.equal(activeBudget(reopened).periodId, project.period);
  assert.deepEqual(listDrafts(storage, reopened).map(item => item.id), [draft.id]);
  assert.throws(() => reviewPartPayment(activeBudget(reopened), bill.id, 100, "2027-01-01"), /open budget period/);
  const approved = approveDrafts(reopened, storage, reviewDrafts(reopened, storage, [draft.id]), [draft.id], "Maya");
  assert.equal(activeBudget(approved).expenses.at(-1).description, "Cable");
});

test("date correction does not let a legacy ID consume the next calendar month", () => {
  const storage = store();
  const initial = fixture(), project = {...activeBudget(initial),period:"2027-01"};
  const library = changeLibrary(initial,{type:"update",project});
  const draft = stageDraft(storage,library,pasted("Cable"));
  const corrected = editBudgetDetails(project,{period:"December 2026",startDate:"2026-12-01",endDate:"2026-12-31"});
  const next = nextPeriodId(corrected);
  assert.notEqual(next,periodId(corrected));
  const january = openPeriod(corrected,next);
  assert.equal(january.startDate,"2027-01-01");
  assert.equal(january.period,"2027-01");
  assert.deepEqual(january.expenses,[]);
  const december = openPeriod(january,periodId(corrected));
  assert.equal(nextPeriodId(december),next);
  assert.deepEqual(listDrafts(storage,changeLibrary(library,{type:"update",project:december})).map(item=>item.id),[draft.id]);
});

test("next period and repeat generation reuse a custom range spanning the next month", () => {
  const november = {...activeBudget(fixture()),period:"2026-11",startDate:"2026-11-01",endDate:"2026-11-15",expenses:[]};
  const december = openPeriod(november,"2026-12",{startDate:"2026-11-16",endDate:"2026-12-15"});
  const current = openPeriod(december,"2026-11");
  assert.equal(nextPeriodId(current),"2026-12");
  assert.equal(openPeriod(current,nextPeriodId(current)).startDate,"2026-11-16");
  const withRepeat = saveRepeatingEntry(current,{...bill,date:"2026-11-08",status:"planned",history:["planned"]},{frequency:"weekly"});
  assert.deepEqual(withRepeat.periods.map(period=>period.periodId),["2026-12"]);
  assert.deepEqual(withRepeat.periods[0].expenses.map(entry=>entry.occurrenceDate),
    ["2026-11-22","2026-11-29","2026-12-06","2026-12-13"]);
});

test("legacy activity loads alongside validated agent attribution", () => {
  const old = { id: "old", at: date, actor: "Maya", category: "Tools", subject: "Printer", verb: "added" };
  assert.ok(validActivityEvent(old));
  const event = makeActivity("Claude", { category: "Draft", subject: "Printer", verb: "drafted",
    actorType: "agent", provider: "anthropic", model: "sonnet", proposalId: "AP1", evidence: [{ kind: "proposal", id: "AP1" }] });
  assert.ok(validActivityEvent(event));
  assert.ok(!validActivityEvent({ ...event, model: undefined }));
  assert.ok(!validActivityEvent({ ...event, evidence: [{ kind: "receipt" }] }));
  const library = fixture(), project = activeBudget(library);
  project.activity = { legacyCount: 0, events: [old, event] };
  assert.deepEqual(activeBudget(parseLibrary(serializeLibrary(library))).activity.events.slice(-2), [old, event]);
});

test("partial payments preserve exact cents, receipt ownership and the unpaid ID; chains undo in reverse", () => {
  const library = fixture(), project = activeBudget(library);
  const first = reviewPartPayment(project, bill.id, 200.01, date);
  const paid = payPart(project, first, "Maya");
  const open = paid.expenses.find(e => e.id === bill.id);
  const installment = paid.expenses.find(e => e.id !== bill.id);
  assert.equal(open.amount, 419.99);
  assert.equal(installment.amount, 200.01);
  assert.equal(installment.status, "paid");
  assert.equal(totals(paid).left, totals(project).left);
  assert.throws(() => payPart(paid, first, "Maya"), /changed|already/);
  const second = reviewPartPayment(paid, bill.id, 100, date);
  const chained = payPart(paid, second, "Leo");
  assert.throws(() => undoPayment(library, chained, first.id, "Maya"), /changed/);
  const undone = undoPayment(library, undoPayment(library, chained, second.id, "Leo"), first.id, "Maya");
  assert.deepEqual(undone.expenses, project.expenses);
  assert.throws(() => payPart(undone, first, "Maya"), /already/);
});

test("payment undo must account for statement links in other projects in the book", () => {
  const library = fixture(), project = activeBudget(library);
  const review = reviewPartPayment(project, bill.id, 200, date);
  const paid = payPart(project, review, "Maya"), installment = paid.expenses.at(-1);
  const other = changeLibrary(changeLibrary(library, {type: "update", project: paid}), {type: "project",
    bookId: library.books[0].id, project: {...project, id: "other", expenses: []}});
  const linked = applyStatement(other, {id: "batch-link", projectId: "other", period: project.period, account: {id: "bank", label: "Checking"},
    rows: [{id: "row", sourceId: "manual:link:1", date, description: bill.description, amount: installment.amount, currency: "USD",
      direction: "out", checked: true, categoryId: bill.categoryId, decision: "link", matchId: installment.id, matchProjectId: project.id, matchPeriod: project.period}]});
  const selected = changeLibrary(linked, {type: "select", id: project.id});
  assert.throws(() => undoPartPayment(selected, review.id, "Maya"), /changed/);
  const unlinked = undoStatement(selected, "other", "batch-link");
  assert.deepEqual(activeBudget(undoPartPayment(unlinked, review.id, "Maya")).expenses, project.expenses);
});

const store = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};
const pasted = (description, amount = 15) => ({ kind: "paste", entry: { description, amount, date, categoryId: "tools", status: "planned" } });

test("draft staging persists separately and approval is restricted to exactly the visible selection", () => {
  const library = fixture(), storage = store(), prior = serializeLibrary(library);
  const a = stageDraft(storage, library, pasted("Cable"));
  const b = stageDraft(storage, library, pasted("Paper"));
  assert.equal(serializeLibrary(library), prior);
  assert.deepEqual(listDrafts(storage, library).map(draft => draft.id), [a.id, b.id]);
  const review = reviewDrafts(library, storage, [b.id]);
  assert.throws(() => approveDrafts(library, storage, review, [a.id], "Maya"), /visible/);
  const approved = approveDrafts(library, storage, review, [b.id], "Maya");
  const restored = parseLibrary(serializeLibrary(approved));
  assert.deepEqual(activeBudget(restored).expenses.map(entry => entry.description), ["Printer", "Paper"]);
  assert.deepEqual(listDrafts(storage, restored).map(draft => draft.id), [a.id]);
  assert.throws(() => approveDrafts(restored, storage, review, [b.id], "Maya"), /changed|already/);
});

test("discard only removes the reviewed pending draft and cannot write to the ledger", () => {
  const library = fixture(), storage = store(), original = serializeLibrary(library);
  const a = stageDraft(storage, library, pasted("Cable")), b = stageDraft(storage, library, pasted("Paper"));
  assert.throws(() => discardDraft(storage, library, {...a, createdAt: "changed"}), /changed/);
  discardDraft(storage, library, a);
  assert.throws(() => discardDraft(storage, library, a), /changed/);
  assert.deepEqual(listDrafts(storage, library).map(draft => draft.id), [b.id]);
  assert.equal(serializeLibrary(library), original);
});

test("draft review made before reloading a newly created project approves the same saved book", () => {
  const library = fixture(), storage = store(), saved = parseLibrary(serializeLibrary(library));
  const draft = stageDraft(storage, saved, pasted("Cable"));
  const review = reviewDrafts(library, storage, [draft.id]);
  const approved = approveDrafts(saved, storage, review, [draft.id], "Maya");
  assert.ok(activeBudget(approved).expenses.some(entry => entry.description === "Cable"));
});

test("payments, pasted drafts and receipt drafts cannot book dates outside the open period", () => {
  const library = fixture(), project = activeBudget(library), storage = store();
  assert.throws(() => reviewPartPayment(project, bill.id, 100, "2026-11-30"), /open budget period/);
  assert.doesNotThrow(() => reviewPartPayment(project, bill.id, 100, "2026-12-01"));
  for (const kind of ["paste", "receipt"]) {
    const draft = stageDraft(storage, library, {kind, entry: {...pasted("Cable").entry, date: "2027-01-01"}});
    const review = reviewDrafts(library, storage, [draft.id]);
    assert.match(review.visible[0].error, /open budget period/);
    assert.throws(() => approveDrafts(library, storage, review, [draft.id], "Maya"), /open budget period/);
  }
  assert.deepEqual(project.expenses, [bill]);
});

test("batch applies independent visible drafts and rejects changed inputs without mutating either store", () => {
  const library = fixture(), storage = store(), first = stageDraft(storage, library, pasted("Cable"));
  const second = stageDraft(storage, library, pasted("Paper"));
  const review = reviewDrafts(library, storage, [first.id, second.id]);
  const changed = changeLibrary(library, { type: "update", project: editExpense(activeBudget(library), bill.id, { amount: 600 }) });
  assert.throws(() => approveDrafts(changed, storage, review, [first.id, second.id], "Maya"), /changed/);
  assert.equal(activeBudget(changed).expenses.length, 1);
  assert.equal(listDrafts(storage, changed).length, 2);
  const approved = approveDrafts(library, storage, review, [first.id, second.id], "Maya");
  assert.equal(activeBudget(approved).expenses.length, 3);
  assert.equal(listDrafts(storage, approved).length, 0);
});

test("a conflict discovered while preparing the second visible draft leaves the whole batch unapplied", () => {
  const library = fixture(), storage = store();
  const request = { id: "import1", projectId: "project", period: "2026-12", account: { id: "bank", label: "Checking" },
    rows: [{ id: "row1", sourceId: "manual:fixture:1", description: "USB cable", amount: 10, date, currency: "USD",
      direction: "out", checked: true, categoryId: "tools", decision: "new" }] };
  const first = stageDraft(storage, library, { kind: "statement", request });
  const second = stageDraft(storage, library, { kind: "statement", request: { ...request, id: "import2" } });
  const ids = [first.id, second.id], review = reviewDrafts(library, storage, ids);
  assert.deepEqual(review.visible.map(row => row.error), [null, null]);
  assert.throws(() => approveDrafts(library, storage, review, ids, "Maya"), /matches changed/);
  assert.equal(activeBudget(library).statementImports, undefined);
  assert.equal(listDrafts(storage, library).length, 2);
  const approved = approveDrafts(library, storage, review, [first.id], "Maya");
  const imported = activeBudget(approved).expenses.at(-1);
  assert.equal(imported.status, "paid");
  assert.equal(entryProvenance(approved, "project", imported.id).approval.actor, "Maya");
});

test("checked transfers, unselected credits and previously imported rows do not block new transactions", () => {
  const library = fixture(), storage = store();
  const row = {id:"first",sourceId:"manual:fixture:1",date,description:"Ink",amount:10,currency:"USD",
    direction:"out",checked:true,categoryId:"tools",decision:"new"};
  const request = {id:"import1",projectId:"project",period:"2026-12",account:{id:"bank",label:"Checking"},rows:[row]};
  const previous = applyStatement(library, request);
  const draft = stageDraft(storage, previous, {kind:"statement",request:{...request,id:"import2",rows:[row,
    {...row,id:"transfer",sourceId:"manual:fixture:2",direction:"transfer"},
    {...row,id:"credit",sourceId:"manual:fixture:3",direction:"in"},
    {...row,id:"new",sourceId:"manual:fixture:4",description:"USB cable",amount:25},
  ]}});
  const review = reviewDrafts(previous, storage, [draft.id]);
  assert.equal(review.visible[0].error, null);
  const approved = activeBudget(approveDrafts(previous, storage, review, [draft.id], "Maya"));
  assert.deepEqual(approved.expenses.map(entry => entry.description), ["Printer", "Ink", "USB cable"]);
  assert.equal(approved.incomeEntries.length, 1);
});

test("receipt and agent approvals join evidence and separate drafter from human approver", () => {
  const library = fixture(), storage = store();
  const proposal = validateAndNormalizeAgentProposal(activeBudget(library), { provider: "Anthropic", model: "Sonnet", inputHash: "fixture",
    operations: [{ type: "createPlannedExpense", description: "Scanner", amount: 120, date, categoryId: "tools" }] });
  const receipt = stageDraft(storage, library, { kind: "receipt", entry: { ...pasted("Ink").entry, status: "paid" },
    assets: [{ id: "a0eb0330-d971-45f5-92d8-db876ede5ad3", name: "Ink.jpg", size: 10, type: "image/jpeg", sha256: "a".repeat(64),
      addedAt: new Date().toISOString() }] });
  const agent = stageDraft(storage, library, { kind: "agent", proposal });
  const ids = [receipt.id, agent.id];
  const approved = approveDrafts(library, storage, reviewDrafts(library, storage, ids), ids, "Leo");
  const [, ink, scanner] = activeBudget(approved).expenses;
  assert.equal(ink.receiptIds.length, 1);
  const trail = entryProvenance(approved, "project", scanner.id);
  assert.equal(trail.approval.actor, "Leo");
  assert.deepEqual(trail.evidence, [{ kind: "proposal", id: proposal.id }]);
  assert.ok(trail.activity.some(event => event.actorType === "agent" && event.model === "Sonnet" && event.verb === "drafted"));
});

test("review rejects overpay, subcent amounts and stale terms; full Planned payment can be undone", () => {
  const library = fixture({ ...bill, status: "planned", history: ["planned"] }), project = activeBudget(library);
  assert.throws(() => reviewPartPayment(project, bill.id, 620.01, date), /amount/i);
  assert.throws(() => reviewPartPayment(project, bill.id, 0.001, date), /amount/i);
  const review = reviewPartPayment(project, bill.id, 620, date);
  assert.throws(() => payPart(editExpense(project, bill.id, { amount: 610 }), review, "Maya"), /changed/);
  const paid = payPart(project, review, "Maya");
  assert.equal(paid.expenses[0].id, bill.id);
  assert.deepEqual(paid.expenses[0].history, ["planned", "paid"]);
  assert.throws(() => undoPayment(library, editExpense(paid, bill.id, { notes: "new note" }), review.id, "Maya"), /changed/);
  assert.deepEqual(undoPayment(library, paid, review.id, "Maya").expenses, project.expenses);
});

test("editing the schedule of a partially paid repeat keeps future amounts and the current balance", () => {
  const project = saveRepeatingEntry(activeBudget(fixture()), bill, {frequency:"weekly"});
  const paid = payPart(project, reviewPartPayment(project, bill.id, 200, date), "Maya");
  const balance = paid.expenses.find(entry => entry.id === bill.id);
  const edited = saveRepeatingEntry(paid, balance, {frequency:"weekly", scope:"future", endDate:"2026-12-28"});
  assert.equal(edited.expenses.find(entry => entry.id === bill.id).amount, 420);
  assert.deepEqual(edited.expenses.filter(entry => entry.date > date).map(entry => entry.amount), [620, 620]);
  const repriced = saveRepeatingEntry(paid, {...balance, amount: 450}, {frequency:"weekly", scope:"future", endDate:"2026-12-28"});
  assert.deepEqual(repriced.expenses.filter(entry => entry.date > date).map(entry => entry.amount), [450, 450]);
});

test("this and future repeats use the amount shown after an earlier one-entry edit", () => {
  const project = saveRepeatingEntry(activeBudget(fixture()), bill, {frequency:"weekly"});
  const occurrence = project.expenses.find(entry => entry.id === bill.id);
  const corrected = saveRepeatingEntry(project, {...occurrence, amount: 550}, {frequency:"weekly", scope:"this"});
  const displayed = corrected.expenses.find(entry => entry.id === bill.id);
  const edited = saveRepeatingEntry(corrected, displayed, {frequency:"weekly", scope:"future", endDate:"2026-12-28"});
  assert.deepEqual(edited.expenses.filter(entry => entry.date > date).map(entry => entry.amount), [550, 550]);
});

test("editing the schedule after a statement partial payment keeps the recurring amount", () => {
  const library = fixture();
  const project = saveRepeatingEntry(activeBudget(library), bill, {frequency:"weekly"});
  const imported = applyStatement(changeLibrary(library, {type:"update", project}), {
    id:"partial-import", projectId:project.id, period:project.period, account:{id:"bank", label:"Checking"},
    rows:[{id:"row", sourceId:"manual:partial:1", date, description:bill.description, amount:200, currency:"USD",
      direction:"out", checked:true, decision:"match", matchId:bill.id, matchProjectId:project.id, matchPeriod:project.period}],
  });
  const paid = activeBudget(parseLibrary(serializeLibrary(imported)));
  const balance = paid.expenses.find(entry => entry.id === bill.id);
  assert.equal(balance.amount, 420);
  const options = {frequency:"weekly", scope:"future", endDate:"2026-12-28"};
  const edited = saveRepeatingEntry(paid, balance, options);
  assert.deepEqual(edited.expenses.filter(entry => entry.date > date).map(entry => entry.amount), [620, 620]);
  const corrected = saveRepeatingEntry(paid, {...balance,amount:450}, {frequency:"weekly", scope:"this"});
  const displayed = corrected.expenses.find(entry => entry.id === bill.id);
  const repriced = saveRepeatingEntry(corrected, displayed, options);
  assert.deepEqual(repriced.expenses.filter(entry => entry.date > date).map(entry => entry.amount), [450, 450]);
});

test("provenance follows period context and identifies only a recorded approval by entry ID", () => {
  const library = fixture();
  let project = activeBudget(library);
  assert.equal(entryProvenance(library, project.id, bill.id).approval, null);
  project = payPart(project, reviewPartPayment(project, bill.id, 200, date), "Leo");
  const updated = changeLibrary(library, { type: "update", project });
  const installment = project.expenses.find(e => e.id !== bill.id);
  const trail = entryProvenance(parseLibrary(serializeLibrary(updated)), project.id, installment.id);
  assert.equal(trail.income.entries[0].id, "IN0001");
  assert.equal(trail.budget.total, 1000);
  assert.equal(trail.category.id, "tools");
  assert.equal(trail.entry.id, installment.id);
  assert.equal(trail.approval.actor, "Leo");
  assert.ok(trail.evidence.some(ref => ref.kind === "payment"));
});

test("check-in bills use local calendar days and only Committed, valid records", () => {
  const base = activeBudget(fixture());
  const expense = (id, date, status = "committed") => ({ ...bill, id, date, status });
  const project = {
    ...base,
    expenses: [expense("due", "2026-12-31"), expense("today", "2026-12-29"), expense("later", "2027-01-01"), expense("past", "2026-12-27"),
      expense("planned-today", "2026-12-29", "planned"), expense("paid-today", "2026-12-29", "paid"),
      expense("paid", "2026-12-31", "paid"), expense("impossible", "2026-12-43")],
    periods: [{ period: "2027-01", expenses: [expense("next-committed", "2027-01-01"), expense("planned", "2027-01-01", "planned")] }],
  };
  const early = checkInAlerts(project, new Date(2026, 11, 28, 23, 59)).filter(alert => alert.kind === "bill");
  assert.deepEqual(early.map(alert => [alert.target.recordId, alert.daysUntilDue]), [["due", 3], ["today", 1]]);
  const late = checkInAlerts(project, new Date(2026, 11, 29)).filter(alert => alert.kind === "bill");
  assert.equal(late[0].id, early[0].id);
  assert.deepEqual(late.map(alert => [alert.target.recordId, alert.daysUntilDue]), [["due", 2], ["today", 0], ["later", 3], ["next-committed", 3]]);
  assert.deepEqual(late.at(-1).target, { projectId: base.id, period: "2027-01", kind: "entry", recordId: "next-committed" });
});

test("category check-ins use forecast and a precise 80% cutoff without division by zero", () => {
  const project = activeBudget(fixture());
  const categories = ["below", "exact", "over", "zero"].map(id => ({
    id, name: id, amount: id === "zero" ? 0 : 100, owner: "", glCode: "",
  }));
  const entry = (categoryId, status, amount, id = categoryId) => ({
    ...bill, id, categoryId, status, amount, history: status === "paid" ? ["planned", "committed", "paid"] : [status],
  });
  const expenses = [entry("below", "paid", 79.9), entry("exact", "paid", 50), entry("exact", "committed", 20, "open"),
    entry("exact", "planned", 10, "plan"), entry("over", "committed", 101), entry("zero", "paid", 100)];
  const now = new Date(2026, 11, 28);
  assert.deepEqual(checkInAlerts({ ...project, categories, expenses }, now).map(alert => [alert.target.recordId, alert.forecast]),
    [["exact", 80], ["over", 101]]);
  assert.deepEqual(checkInAlerts({ ...project, categories: [], expenses: [] }, now), []);
});

test("quiet hours hold, release once at the local end and drop no-longer-relevant alerts", () => {
  const project = { ...activeBudget(fixture()), expenses: [{ ...bill, date: "2026-12-31" }] };
  const alert = checkInAlerts(project, new Date(2026, 11, 28, 22))[0];
  const hours = { start: "22:00", end: "07:00" };
  const before = new Date(2026, 11, 28, 21, 59);
  const start = new Date(2026, 11, 28, 22);
  const end = new Date(2026, 11, 29, 7);
  assert.equal(quietHoursEnd(before, hours), null);
  assert.deepEqual(quietHoursEnd(start, hours), end);
  assert.deepEqual(quietHoursEnd(new Date(2026, 11, 29, 0), hours), end);
  assert.equal(quietHoursEnd(end, hours), null);
  assert.deepEqual(quietHoursEnd(new Date(2026, 11, 29, 12), { start: "10:00", end: "13:00" }), new Date(2026, 11, 29, 13));
  const state = { heldIds: [], deliveredIds: [] };
  const night = advanceCheckIns([alert, alert], state, start, hours);
  assert.deepEqual(night, { state: { heldIds: [alert.id], deliveredIds: [] }, delivered: [], resumeAt: end.toISOString() });
  assert.deepEqual(advanceCheckIns([], night.state, end, hours).state, state);
  const morning = advanceCheckIns([alert], night.state, end, hours);
  assert.deepEqual(morning.delivered, [{ ...alert, held: true, deliveredAt: end.toISOString() }]);
  assert.deepEqual(advanceCheckIns([alert], morning.state, end, hours).delivered, []);
  assert.deepEqual(state, { heldIds: [], deliveredIds: [] });
});

test("month close creates one queue batch and explicit approval saves only the summary", () => {
  const library = fixture(), storage = store(), project = activeBudget(library);
  const now = new Date(2026, 11, 31, 12);
  const options = { includeMonthClose: true };
  const before = serializeLibrary(library);
  assert.equal(draftMonthClose(project, new Date(2026, 11, 30, 23, 59)), null);
  assert.equal(draftMonthClose({ ...project, period: "Undated" }, now), null);
  const empty = draftMonthClose({ ...project, budgetSet: false, expenses: [], categories: [] }, now);
  assert.deepEqual(empty.summary, { startDate: "2026-12-01", endDate: "2026-12-31", approved: null,
    paid: 0, committed: 0, roomLeft: null, flaggedCategories: [] });
  const draft = draftMonthClose(project, now);
  assert.deepEqual(draft.summary, { startDate: "2026-12-01", endDate: "2026-12-31", approved: 1000,
    paid: 0, committed: 620, roomLeft: 380, flaggedCategories: [] });
  assert.deepEqual(listDrafts(storage, library, options), []);
  assert.equal(serializeLibrary(library), before);
  assert.deepEqual(stageMonthCloseDrafts(storage, library, now), [draft]);
  assert.deepEqual(stageMonthCloseDrafts(storage, library, new Date(2027, 0, 1)), []);
  assert.deepEqual(monthCloseAlert(draft).target, { projectId: project.id, period: project.period, kind: "draft", recordId: draft.id });
  assert.deepEqual(listDrafts(storage, library, options), [draft]);
  const review = reviewDrafts(library, storage, [draft.id], options);
  assert.deepEqual(review.visible[0].changes.expenses, []);
  assert.deepEqual(review.visible[0].changes.totals.before, review.visible[0].changes.totals.after);
  assert.equal(serializeLibrary(library), before);
  assert.throws(() => approveDrafts(library, storage, review, [draft.id], "", now), /confirm approval/);
  const updated = approveDrafts(library, storage, review, [draft.id], "Maya", now);
  assert.equal(serializeLibrary(library), before);
  const saved = activeBudget(parseLibrary(serializeLibrary(updated)));
  assert.deepEqual({ ...saved, events: project.events, activity: project.activity }, { ...project, activity: project.activity });
  assert.deepEqual(saved.events.at(-1).after, { action: "approved-draft", draftId: draft.id, period: project.period, approvedBy: "Maya", summary: draft.summary });
  assert.deepEqual(listDrafts(storage, updated, options), []);
  assert.deepEqual(stageMonthCloseDrafts(storage, updated, now), []);
});

test("a restored project does not draft an already approved month close under its new ID", () => {
  const library = fixture(), storage = store();
  const now = new Date(2026, 11, 31, 12), options = { includeMonthClose: true };
  const [draft] = stageMonthCloseDrafts(storage, library, now);
  const review = reviewDrafts(library, storage, [draft.id], options);
  const approved = approveDrafts(library, storage, review, [draft.id], "Maya", now);
  const restored = restoreLibrary(approved, serializeLibrary(approved));
  assert.notEqual(activeBudget(restored).id, draft.projectId);
  assert.deepEqual(activeBudget(restored).events.at(-1).after.summary, draft.summary);
  assert.deepEqual(stageMonthCloseDrafts(storage, restored, now), []);
  assert.deepEqual(listDrafts(storage, restored, options), []);
});

test("switching early keeps month-close drafts visible across periods until approved or dismissed", () => {
  const library = fixture(), storage = store(), options = { includeMonthClose: true };
  const beforeClose = new Date(2026, 11, 30, 12), decemberClose = new Date(2026, 11, 31, 12);
  const januaryClose = new Date(2027, 0, 31, 12);
  stageDraft(storage, library, pasted("December only"));
  const january = openPeriod(activeBudget(library), "2027-01");
  const switched = parseLibrary(serializeLibrary(changeLibrary(library, { type: "update", project: january })));
  const snapshot = serializeLibrary(switched);
  assert.deepEqual(stageMonthCloseDrafts(storage, switched, beforeClose), []);
  const [decemberDraft] = stageMonthCloseDrafts(storage, switched, decemberClose);
  assert.equal(decemberDraft.period, "2026-12");
  assert.equal(decemberDraft.summary.committed, 620);
  assert.equal(serializeLibrary(switched), snapshot);
  assert.deepEqual(listDrafts(storage, switched, options), [decemberDraft]);
  assert.deepEqual(listDrafts(storage, switched), []);

  const [januaryDraft] = stageMonthCloseDrafts(storage, switched, januaryClose);
  assert.deepEqual(listDrafts(storage, switched, options), [decemberDraft, januaryDraft]);
  const review = reviewDrafts(switched, storage, [decemberDraft.id, januaryDraft.id], options);
  assert.deepEqual(review.visible.map(row => row.error), [null, null]);
  const approved = approveDrafts(switched, storage, review, [decemberDraft.id], "Maya", januaryClose);
  assert.deepEqual(activeBudget(approved).events.at(-1).after.summary, decemberDraft.summary);
  assert.deepEqual(activeBudget(approved).periods, activeBudget(switched).periods);
  assert.equal(periodId(activeBudget(approved)), "2027-01");
  assert.deepEqual(listDrafts(storage, approved, options), [januaryDraft]);

  const approvedSnapshot = serializeLibrary(approved);
  discardDraft(storage, approved, januaryDraft);
  assert.equal(serializeLibrary(approved), approvedSnapshot);
  const reopened = parseLibrary(approvedSnapshot);
  assert.deepEqual(stageMonthCloseDrafts(storage, reopened, new Date(2027, 1, 1)), []);
  assert.deepEqual(listDrafts(storage, reopened, options), []);
});

test("dismissing a stale month close does not suppress its corrected summary", () => {
  const library = fixture(), storage = store(), options = { includeMonthClose: true };
  const now = new Date(2026, 11, 31, 12);
  const [draft] = stageMonthCloseDrafts(storage, library, now);
  const project = editExpense(activeBudget(library), bill.id, { amount: 600 });
  const corrected = changeLibrary(library, { type: "update", project });
  assert.deepEqual(stageMonthCloseDrafts(storage, corrected, now), []);
  assert.match(reviewDrafts(corrected, storage, [draft.id], options).visible[0].error, /figures changed/);
  discardDraft(storage, corrected, draft);

  assert.deepEqual(stageMonthCloseDrafts(storage, library, now), []);
  const [replacement] = stageMonthCloseDrafts(storage, corrected, now);
  assert.equal(replacement?.summary.committed, 600);
  assert.equal(replacement.id, draft.id);
  assert.deepEqual(listDrafts(storage, corrected, options), [replacement]);
  assert.equal(reviewDrafts(corrected, storage, [replacement.id], options).visible[0].error, null);
});
