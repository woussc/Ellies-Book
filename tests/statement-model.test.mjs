import test from "node:test";
import assert from "node:assert/strict";
import {
  blankBudget,
  totals,
  balanceProfile,
  serializeBook,
  parseBook,
} from "../app/book/model.mjs";
import { folioSnapshot } from "../app/book/folio-export.mjs";
import {
  emptyLibrary,
  changeLibrary,
  serializeLibrary,
  parseLibrary,
  restoreLibrary,
} from "../app/book/library-model.mjs";
import {
  applyStatement,
  reviewStatement,
  undoStatement,
} from "../app/book/statement-model.mjs";
import { saveRepeatingEntry, openPeriod } from "../app/book/repeat-model.mjs";
import { entryReceiptHistory } from "../app/book/receipt-model.mjs";
const setup = (profile = "Household") => {
  const b = {
    ...blankBudget(profile),
    id: "project",
    created: true,
    total: 1000,
    period: "2026-11",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    categories: [
      { id: "bills", name: "Bills", amount: 1000, owner: "", glCode: "" },
    ],
    expenses: [],
  };
  return changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Home",
    project: b,
  });
};
const project = (l) => l.books[0].projects[0];
const row = (patch = {}) => ({
  id: "row-1",
  sourceId: "a".repeat(64) + ":1",
  date: "2026-11-05",
  description: "CITY ENERGY",
  amount: 86,
  currency: "USD",
  direction: "out",
  checked: true,
  categoryId: "bills",
  decision: "new",
  ...patch,
});
const request = (rows = [row()], patch = {}) => ({
  id: "batch-1",
  projectId: "project",
  period: "2026-11",
  account: { id: "checking", label: "Joint checking" },
  rows,
  ...patch,
});
test("a corrected duplicate source row cannot create two payments", () => {
  const l = setup(),
    q = request([row(), row({ id: "copy", amount: 99, separate: true })]);
  assert.deepEqual(
    reviewStatement(l, q).map((r) => r.state),
    ["needs", "needs"],
  );
  assert.throws(() => applyStatement(l, q));
  assert.equal(project(l).expenses.length, 0);
});
test('money-in left out as non-income does not duplicate-block an income copy',()=>{
 const l=setup(),first=row({id:'credit-a',direction:'in',decision:'new',amount:500,description:'PAYROLL',bankId:'deposit-1'}),second=row({id:'credit-b',sourceId:'b'.repeat(64)+':2',direction:'in',decision:'income',amount:500,description:'PAYROLL',bankId:'deposit-1'});
 assert.deepEqual(reviewStatement(l,request([first,second])).map(r=>[r.state,r.reason]),[
  ['left','Money in left out. Count it as income only after checking that it is not a refund or transfer.'],
  ['ready','New Received income entry.'],
 ]);
});

test("a multi-row import allocates distinct compact entry IDs without rescanning history", () => {
  const next = applyStatement(setup(), request([
    row({ id: "row-a", sourceId: "a".repeat(64) + ":1" }),
    row({ id: "row-b", sourceId: "b".repeat(64) + ":1", amount: 87 }),
  ]));
  const ids = project(next).expenses.map((entry) => entry.id);
  assert.deepEqual(ids, ["EX0001", "EX0002"]);
});

test("renaming a legacy period after import does not orphan undo references", () => {
  const original = setup(),
    imported = applyStatement(original, request());
  project(imported).period = "November, renamed";
  const restored = parseLibrary(serializeLibrary(imported));
  assert.deepEqual(
    project(undoStatement(restored, "project", "batch-1")).expenses,
    project(original).expenses,
  );
});
test("review is inert; an import adds Paid exactly once and survives Markdown restore", () => {
  const l = setup(),
    before = serializeLibrary(l);
  assert.equal(reviewStatement(l, request())[0].state, "ready");
  assert.equal(serializeLibrary(l), before);
  const next = applyStatement(l, request());
  assert.equal(project(next).expenses.length, 1);
  assert.equal(totals(project(next)).spent, 86);
  assert.equal(totals(project(next)).left, 914);
  assert.deepEqual(applyStatement(next, request()), next);
  const restored = parseLibrary(serializeLibrary(next));
  assert.equal(
    reviewStatement(restored, request([row()], { id: "second" }))[0].state,
    "already",
  );
  assert.deepEqual(parseBook(serializeBook(project(next))), project(next));
});
test("restoring a book rejects a statement batch with an unknown account", () => {
  const budget = project(applyStatement(setup(), request()));
  const invalid = {
    ...budget,
    statementImports: { ...budget.statementImports, accounts: [] },
  };
  assert.throws(
    () => parseBook(serializeBook(invalid)),
    /Could not read the statement-import history/,
  );
});
for (const mode of ["Household", "Just me", "Team"])
  test(`${mode}: matching open bills pays only those entries; undo restores notes and money`, () => {
    let l = setup(mode),
      b = project(l);
    b.expenses = [
      {
        id: "electric",
        categoryId: "bills",
        description: "Electric bill",
        amount: 86,
        status: "committed",
        history: ["planned", "committed"],
        date: "2026-11-04",
        notes: "Keep [[receipt]]",
      },
      {
        id: "internet",
        categoryId: "bills",
        description: "Internet",
        amount: 45,
        status: "planned",
        history: ["planned"],
        date: "2026-11-06",
        notes: "Future bill",
      },
    ];
    const before = totals(b),
      req = request([
        row({
          decision: "match",
          matchId: "electric",
          matchProjectId: b.id,
          matchPeriod: b.period,
        }),
        row({
          id: "2",
          sourceId: "b".repeat(64) + ":2",
          description: "INTERNET",
          amount: 45,
          date: "2026-11-06",
          decision: "match",
          matchId: "internet",
          matchProjectId: b.id,
          matchPeriod: b.period,
        }),
      ]);
    const next = applyStatement(l, req),
      paid = project(next);
    assert.equal(paid.expenses.length, 2);
    assert.equal(paid.expenses[0].notes, "Keep [[receipt]]");
    assert.deepEqual(paid.expenses[0].history, [
      "planned",
      "committed",
      "paid",
    ]);
    assert.equal(totals(paid).left, before.left - 45);
    assert.equal(totals(paid).forecast, before.forecast);
    assert.equal(paid.total, 1000);
    const undone = undoStatement(
      parseLibrary(serializeLibrary(next)),
      b.id,
      req.id,
    );
    assert.deepEqual(project(undone).expenses, b.expenses);
    assert.deepEqual(totals(project(undone)), before);
    assert.equal(
      project(applyStatement(undone, { ...req, id: "again" })).expenses.length,
      2,
    );
  });
test("a matched statement payment appears in the existing bill's Entry history", () => {
  const library = setup("Team");
  const bill = {
    id: "printing",
    categoryId: "bills",
    description: "Printing",
    amount: 1200.1,
    status: "committed",
    history: ["committed"],
    date: "2026-11-04",
    notes: "",
  };
  const saved = saveRepeatingEntry(project(library), bill);
  saved.events[0].at = "2026-11-04T12:00:00.000Z";
  const committed = changeLibrary(library, { type: "update", project: saved });
  const req = request([
    row({
      description: "Printing",
      amount: 1200.1,
      decision: "match",
      matchId: bill.id,
      matchProjectId: saved.id,
      matchPeriod: saved.period,
    }),
  ]);
  const restored = parseLibrary(serializeLibrary(applyStatement(committed, req)));
  const paid = project(restored);
  const [paidStep, committedStep, ...otherSteps] = entryReceiptHistory(paid, paid.expenses[0]);
  assert.deepEqual(paidStep, {
    label: "Entry saved as Paid",
    at: paid.statementImports.batches[0].at,
    kind: "entry",
  });
  assert.equal(committedStep.label, "Entry saved as Committed");
  assert.deepEqual(otherSteps, []);
  const undone = project(undoStatement(restored, saved.id, req.id));
  assert.deepEqual(entryReceiptHistory(undone, undone.expenses[0]), [committedStep]);
});
test("a mixed statement import records the Paid link alongside the new entry", () => {
  const first = applyStatement(setup(), request());
  const existing = project(first).expenses[0];
  const next = applyStatement(first, request([
    row({ id: "link", sourceId: "f".repeat(64) + ":1", decision: "link", matchId: existing.id,
      matchProjectId: "project", matchPeriod: "2026-11" }),
    row({ id: "new", sourceId: "f".repeat(64) + ":2", description: "Water", amount: 34 }),
  ], { id: "mixed" }));
  const saved = project(next);
  assert.ok(saved.activity.events.some(e => e.verb === "added" && e.subject === "Water"));
  assert.ok(saved.activity.events.some(e => e.detail === "Statement import: 1 expenses added, 0 income entries added, 0 marked Paid, 1 linked to Paid."));
  assert.ok(!saved.activity.events.some(e => e.verb === "recorded"));
});

test("cross-format likely matches require an explicit Paid link; duplicates never create another expense", () => {
  const first = applyStatement(setup(), request()),
    existing = project(first).expenses[0];
  const other = row({ sourceId: "f".repeat(64) + ":9" }),
    req = request([other], { id: "pdf" });
  assert.equal(reviewStatement(first, req)[0].state, "needs");
  assert.throws(() => applyStatement(first, req), /look/);
  const linked = applyStatement(
    first,
    request(
      [
        {
          ...other,
          decision: "link",
          matchId: existing.id,
          matchProjectId: "project",
          matchPeriod: "2026-11",
        },
      ],
      { id: "pdf" },
    ),
  );
  assert.equal(project(linked).expenses.length, 1);
  assert.throws(
    () => undoStatement(linked, "project", "batch-1"),
    /later import/,
  );
  assert.equal(
    reviewStatement(
      parseLibrary(serializeLibrary(linked)),
      request([other], { id: "again" }),
    )[0].state,
    "already",
  );
});

test("a latest cross-format Paid-link batch can undo, then the original import can undo", () => {
  const initial = setup(),
    first = applyStatement(initial, request()),
    entry = project(first).expenses[0];
  const linked = applyStatement(
    first,
    request(
      [
        row({
          sourceId: "f".repeat(64) + ":9",
          decision: "link",
          matchId: entry.id,
          matchProjectId: "project",
          matchPeriod: "2026-11",
        }),
      ],
      { id: "pdf" },
    ),
  );
  const unlink = undoStatement(
    parseLibrary(serializeLibrary(linked)),
    "project",
    "pdf",
  );
  assert.deepEqual(project(unlink).expenses, project(first).expenses);
  assert.equal(
    reviewStatement(
      unlink,
      request([row({ sourceId: "f".repeat(64) + ":9" })], { id: "again" }),
    )[0].state,
    "needs",
  );
  assert.deepEqual(
    project(undoStatement(unlink, "project", "batch-1")).expenses,
    project(initial).expenses,
  );
});

test("restoring an imported backup alongside its original remaps references to the restored project", () => {
  const original = applyStatement(setup(), request()),
    restored = restoreLibrary(original, serializeLibrary(original));
  const id = restored.activeProjectId;
  assert.notEqual(id, "project");
  const undone = undoStatement(restored, id, "batch-1");
  assert.equal(undone.books.at(-1).projects[0].expenses.length, 0);
  assert.equal(undone.books[0].projects[0].expenses.length, 1);
});
test("overlapping images and identical real purchases need a same-payment/separate choice", () => {
  const l = setup(),
    a = row(),
    b = row({ id: "two", sourceId: "b".repeat(64) + ":1" }),
    req = request([a, b]);
  assert.ok(reviewStatement(l, req).every((r) => r.state === "needs"));
  assert.throws(() => applyStatement(l, req));
  const next = applyStatement(
    l,
    request([
      { ...a, separate: true },
      { ...b, separate: true },
    ]),
  );
  assert.equal(totals(project(next)).spent, 172);
  const same = reviewStatement(l, request([a, { ...a, id: "second" }]));
  assert.ok(same.every((r) => r.state === "needs"));
});
test("recheck rejects a newly matching payment, bad amounts, missing categories and unreviewed rows atomically", () => {
  const l = setup(),
    raw = serializeLibrary(l);
  for (const patch of [
    { checked: false },
    { amount: 0 },
    { amount: 12.345 },
    { currency: "EUR" },
    { date: "2026-12-01" },
    { date: "2026-02-30" },
    { categoryId: "missing" },
    { direction: "unknown" },
  ])
    assert.throws(() =>
      applyStatement(
        l,
        request([
          row(),
          row({ id: "other", sourceId: "b".repeat(64) + ":2", ...patch }),
        ]),
      ),
    );
  assert.equal(serializeLibrary(l), raw);
  const changed = applyStatement(l, request());
  assert.throws(
    () =>
      applyStatement(
        changed,
        request([row({ sourceId: "c".repeat(64) + ":1" })], { id: "stale" }),
      ),
    /look/,
  );
});
test("undo blocks later changes without overwriting edits or partial undo", () => {
  const next = applyStatement(setup(), request());
  project(next).expenses[0].notes = "Added later";
  const before = serializeLibrary(next);
  assert.throws(() => undoStatement(next, "project", "batch-1"), /edited/);
  assert.equal(serializeLibrary(next), before);
});
test("income, transfers and excluded rows stay out; undo restores duplicate protection for a re-import", () => {
  const req = request([
    row(),
    row({ id: "income", direction: "in", sourceId: "b".repeat(64) + ":2" }),
    row({
      id: "transfer",
      direction: "transfer",
      sourceId: "b".repeat(64) + ":3",
    }),
    row({ id: "skip", decision: "skip", checked: false }),
  ]);
  const next = applyStatement(setup(), req);
  assert.equal(project(next).expenses.length, 1);
  const undone = undoStatement(next, "project", "batch-1");
  assert.equal(totals(project(undone)).spent, 0);
  assert.equal(reviewStatement(undone, request())[0].state, "ready");
});
test("a repeating match changes the imported occurrence only, including after period navigation and undo", () => {
  let l = setup(),
    b = project(l);
  b = saveRepeatingEntry(
    b,
    {
      id: "bill",
      categoryId: "bills",
      description: "City energy",
      amount: 86,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "Keep this",
    },
    { frequency: "monthly" },
  );
  l.books[0].projects[0] = b;
  const next = applyStatement(
    l,
    request([
      row({
        decision: "match",
        matchId: "bill",
        matchProjectId: "project",
        matchPeriod: "2026-11",
      }),
    ]),
  );
  assert.equal(project(next).expenses.length, 1);
  assert.equal(project(next).expenses[0].status, "paid");
  const december = openPeriod(project(next), "2026-12");
  assert.equal(december.expenses[0].status, "planned");
  next.books[0].projects[0] = december;
  const undone = undoStatement(next, "project", "batch-1");
  assert.equal(
    openPeriod(project(undone), "2026-11").expenses[0].status,
    "committed",
  );
  assert.equal(project(undone).expenses[0].status, "planned");
});
test("partial payment matches a Committed bill, keeps the remainder open, and supports chained settlement and undo", () => {
  const l = setup("Household"),
    b = project(l);
  b.expenses = [
    {
      id: "electric",
      categoryId: "bills",
      description: "Electric bill",
      amount: 30,
      status: "committed",
      history: ["planned", "committed"],
      date: "2026-11-05",
      notes: "Keep [[meter]]",
    },
  ];
  const before = totals(b);
  const partialRow = row({
    description: "Electric bill",
    amount: 10,
    date: "2026-11-05",
    categoryId: "",
    decision: "match",
    matchId: "electric",
    matchProjectId: b.id,
    matchPeriod: b.period,
  });
  const req1 = request([partialRow], { id: "partial-1" });
  const rev1 = reviewStatement(l, req1)[0];
  assert.equal(rev1.state, "ready");
  assert.equal(rev1.candidates[0].exactAmount, false);
  assert.equal(rev1.candidates[0].partialAmount, true);
  assert.match(rev1.reason, /\$10\.00 Paid.*\$20\.00 stays Committed/);

  const after1 = parseLibrary(serializeLibrary(applyStatement(l, req1)));
  const p1 = project(after1);
  assert.equal(p1.expenses.length, 2);
  const openBill = p1.expenses.find((e) => e.id === "electric");
  const paidPart = p1.expenses.find((e) => e.id !== "electric");
  assert.equal(openBill.amount, 20);
  assert.equal(openBill.status, "committed");
  assert.equal(openBill.notes, "Keep [[meter]]");
  assert.equal(paidPart.amount, 10);
  assert.equal(paidPart.status, "paid");
  assert.equal(paidPart.categoryId, "bills");
  assert.deepEqual(paidPart.history, ["planned", "committed", "paid"]);
  assert.equal(totals(p1).spent, 10);
  assert.equal(totals(p1).committed, 20);
  assert.equal(totals(p1).left, before.left);
  assert.equal(totals(p1).forecast, before.forecast);
  assert.deepEqual(parseBook(serializeBook(p1)), p1);

  // Editing the remaining open bill protects against partial undo.
  const edited = parseLibrary(serializeLibrary(after1));
  project(edited).expenses.find((e) => e.id === "electric").notes = "Changed";
  assert.throws(
    () => undoStatement(edited, b.id, "partial-1"),
    /edited/,
  );

  // Second batch settles the remaining $20 balance.
  const req2 = request(
    [
      row({
        id: "row-2",
        sourceId: "b".repeat(64) + ":2",
        description: "Electric bill",
        amount: 20,
        date: "2026-11-06",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
    ],
    { id: "partial-2" },
  );
  const after2 = parseLibrary(serializeLibrary(applyStatement(after1, req2)));
  const p2 = project(after2);
  assert.equal(p2.expenses.length, 2);
  assert.equal(totals(p2).spent, 30);
  assert.equal(totals(p2).committed, 0);
  assert.equal(totals(p2).left, before.left);
  assert.equal(totals(p2).forecast, before.forecast);

  // Batch 1 cannot undo while batch 2 depends on the same bill.
  assert.throws(
    () => undoStatement(after2, b.id, "partial-1"),
    /later import/,
  );
  const undone2 = undoStatement(after2, b.id, "partial-2");
  assert.equal(
    project(undone2).expenses.find((e) => e.id === "electric").amount,
    20,
  );
  const undone1 = undoStatement(undone2, b.id, "partial-1");
  assert.deepEqual(project(undone1).expenses, b.expenses);
  assert.deepEqual(totals(project(undone1)), before);
});

test("overpayment and partial Paid-link are still rejected", () => {
  const l = setup("Household"),
    b = project(l);
  b.expenses = [
    {
      id: "open-bill",
      categoryId: "bills",
      description: "Electric bill",
      amount: 30,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "",
    },
    {
      id: "paid-bill",
      categoryId: "bills",
      description: "Water bill",
      amount: 30,
      status: "paid",
      history: ["paid"],
      date: "2026-11-05",
      notes: "",
    },
  ];
  const overReq = request([
    row({
      description: "Electric bill",
      amount: 40,
      decision: "match",
      matchId: "open-bill",
      matchProjectId: b.id,
      matchPeriod: b.period,
    }),
  ]);
  const overRev = reviewStatement(l, overReq)[0];
  assert.equal(overRev.state, "needs");
  assert.equal(overRev.candidates[0].partialAmount, false);
  assert.throws(() => applyStatement(l, overReq));

  const partialLinkReq = request([
    row({
      description: "Water bill",
      amount: 10,
      decision: "link",
      matchId: "paid-bill",
      matchProjectId: b.id,
      matchPeriod: b.period,
    }),
  ]);
  const linkRev = reviewStatement(l, partialLinkReq)[0];
  assert.equal(linkRev.state, "needs");
  assert.equal(linkRev.candidates[0].partialAmount, false);
  assert.throws(() => applyStatement(l, partialLinkReq));
});

test("multiple installments in one statement can settle or partially pay one bill, reject excess, and undo cleanly", () => {
  const l = setup("Household"),
    b = project(l);
  b.expenses = [
    {
      id: "electric",
      categoryId: "bills",
      description: "Electric bill",
      amount: 30,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "Installment bill",
    },
  ];
  const before = totals(b);

  // Two installments summing to $30 settle the bill in one batch.
  const settleReq = request(
    [
      row({
        id: "r1",
        sourceId: "a".repeat(64) + ":1",
        description: "Electric bill",
        amount: 10,
        date: "2026-11-05",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
      row({
        id: "r2",
        sourceId: "a".repeat(64) + ":2",
        description: "Electric bill",
        amount: 20,
        date: "2026-11-08",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
    ],
    { id: "settle-batch" },
  );
  assert.deepEqual(
    reviewStatement(l, settleReq).map((r) => r.state),
    ["ready", "ready"],
  );
  const settled = parseLibrary(serializeLibrary(applyStatement(l, settleReq)));
  assert.equal(project(settled).expenses.length, 2);
  assert.equal(totals(project(settled)).spent, 30);
  assert.equal(totals(project(settled)).committed, 0);
  assert.equal(totals(project(settled)).left, before.left);
  const undoneSettled = undoStatement(settled, b.id, "settle-batch");
  assert.deepEqual(project(undoneSettled).expenses, b.expenses);
  assert.deepEqual(totals(project(undoneSettled)), before);

  // Two installments exceeding $30 are rejected.
  const excessReq = request(
    [
      row({
        id: "e1",
        sourceId: "c".repeat(64) + ":1",
        description: "Electric bill",
        amount: 20,
        date: "2026-11-05",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
      row({
        id: "e2",
        sourceId: "c".repeat(64) + ":2",
        description: "Electric bill",
        amount: 20,
        date: "2026-11-06",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
    ],
    { id: "excess-batch" },
  );
  assert.deepEqual(
    reviewStatement(l, excessReq).map((r) => r.state),
    ["needs", "needs"],
  );
  assert.throws(() => applyStatement(l, excessReq));

  // Identical rows from overlapping screenshots targeting the same bill need separate confirmation.
  const dupCopyReq = request(
    [
      row({
        id: "d1",
        sourceId: "d".repeat(64) + ":1",
        description: "Electric bill",
        amount: 10,
        date: "2026-11-05",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
      row({
        id: "d2",
        sourceId: "e".repeat(64) + ":1",
        description: "Electric bill",
        amount: 10,
        date: "2026-11-05",
        decision: "match",
        matchId: "electric",
        matchProjectId: b.id,
        matchPeriod: b.period,
      }),
    ],
    { id: "dup-copy-batch" },
  );
  assert.deepEqual(
    reviewStatement(l, dupCopyReq).map((r) => r.state),
    ["needs", "needs"],
  );
  assert.throws(() => applyStatement(l, dupCopyReq));
});

test('reviewed money-in rows import as received income and undo removes only that income', () => {
  const incomeRow = row({
    id: "income-row",
    direction: "in",
    decision: "income",
    description: "ACME PAYROLL",
    payee: "Acme",
    amount: 1200,
    categoryId: "",
    sourceId: "d".repeat(64) + ":1",
  });
  const req = request([incomeRow]);
  const l = setup();
  const review = reviewStatement(l, req)[0];
  assert.equal(review.state, "ready");
  assert.equal(review.reason, "New Received income entry.");
  const next = applyStatement(l, req);
  assert.equal(project(next).expenses.length, 0);
  assert.equal(project(next).incomeEntries.length, 1);
  assert.equal(project(next).incomeEntries[0].status, "received");
  assert.equal(project(next).incomeEntries[0].amount, 1200);
  assert.equal(project(next).incomeEntries[0].source, "Acme");
  assert.equal(project(next).statementImports.batches[0].items[0].kind, "income");
  assert.deepEqual(parseBook(serializeBook(project(next))), project(next));
  const undone = undoStatement(next, "project", "batch-1");
  assert.equal(project(undone).incomeEntries.length, 0);
  assert.equal(reviewStatement(undone, request([incomeRow], { id: "again" }))[0].state, "ready");
});
test('money-in rows require an explicit income choice and duplicate-looking income requires confirmation', () => {
  const base = row({ direction: "in", sourceId: "e".repeat(64) + ":1", categoryId: "" });
  assert.equal(reviewStatement(setup(), request([base]))[0].state, "left");
  let imported = applyStatement(setup(), request([{ ...base, decision: "income" }]));
  const duplicate = { ...base, id: "duplicate", sourceId: "e".repeat(64) + ":2", decision: "income" };
  assert.equal(reviewStatement(imported, request([duplicate], { id: "second" }))[0].state, "needs");
  assert.equal(reviewStatement(imported, request([{ ...duplicate, separate: true }], { id: "second" }))[0].state, "ready");
});

test("partial payment money check preserves cent-exact totals, balance profile, audit export, compact IDs, and undo", () => {
  // 1. Committed bill cent-exact partial ($10.01 on $30.00) with income entries + audit snapshot
  const l1 = setup("Household"),
    b1 = project(l1);
  b1.incomeEntries = [
    {
      id: "IN0001",
      description: "Salary",
      source: "Acme",
      amount: 2000,
      status: "received",
      history: ["received"],
      date: "2026-11-01",
      notes: "",
    },
    {
      id: "IN0002",
      description: "Bonus",
      source: "Acme",
      amount: 500,
      status: "expected",
      history: ["expected"],
      date: "2026-11-20",
      notes: "",
    },
  ];
  b1.expenses = [
    {
      id: "EX0001",
      categoryId: "bills",
      description: "Electric bill",
      amount: 30,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "",
    },
  ];
  const t0 = totals(b1),
    bal0 = balanceProfile(b1);
  const req1 = request(
    [
      row({
        description: "Electric bill",
        amount: 10.01,
        date: "2026-11-05",
        categoryId: "",
        decision: "match",
        matchId: "EX0001",
        matchProjectId: b1.id,
        matchPeriod: b1.period,
      }),
    ],
    { id: "mc-1" },
  );
  const after1 = parseLibrary(serializeLibrary(applyStatement(l1, req1)));
  const p1 = project(after1),
    t1 = totals(p1),
    bal1 = balanceProfile(p1);
  assert.equal(t1.spent, 10.01);
  assert.equal(t1.committed, 19.99);
  assert.equal(bal1.plannedSpend, 0);
  assert.equal(t1.forecast, t0.forecast);
  assert.equal(t1.left, t0.left);
  assert.equal(bal1.paidSpend, 10.01);
  assert.equal(bal1.committedSpend, 19.99);
  assert.equal(bal1.budgetRoom, bal0.budgetRoom);
  assert.equal(bal1.cashPosition, 1989.99);
  assert.equal(bal1.projectedPosition, bal0.projectedPosition);
  assert.equal(p1.expenses.find((e) => e.id !== "EX0001").id, "EX0002");
  const snap = folioSnapshot(p1, after1.books[0]);
  const balMap = Object.fromEntries(
    snap.Balance.map((entry) => [entry.metric, entry.valueCents]),
  );
  assert.equal(balMap["Paid expenditure"], 1001);
  assert.equal(balMap["Committed expenditure"], 1999);
  assert.equal(balMap["Budget room"], 97000);
  assert.equal(balMap["Cash position"], 198999);
  assert.equal(balMap["Projected position"], 247000);
  assert.equal(snap.Reconciliation.length, 1);
  assert.equal(snap.Reconciliation[0].amountCents, 1001);
  assert.equal(snap.Reconciliation[0].beforeStage, "committed");
  assert.equal(snap.Reconciliation[0].afterStage, "paid");
  const undone1 = undoStatement(after1, b1.id, "mc-1");
  assert.deepEqual(totals(project(undone1)), t0);
  assert.deepEqual(balanceProfile(project(undone1)), bal0);

  // 2. Planned bill partial ($10.00 on $30.00 Planned)
  const l2 = setup("Household"),
    b2 = project(l2);
  b2.expenses = [
    {
      id: "EX0001",
      categoryId: "bills",
      description: "Electric bill",
      amount: 30,
      status: "planned",
      history: ["planned"],
      date: "2026-11-05",
      notes: "",
    },
  ];
  const pt0 = totals(b2),
    pbal0 = balanceProfile(b2);
  const after2 = applyStatement(
    l2,
    request(
      [
        row({
          description: "Electric bill",
          amount: 10,
          date: "2026-11-05",
          categoryId: "",
          decision: "match",
          matchId: "EX0001",
          matchProjectId: b2.id,
          matchPeriod: b2.period,
        }),
      ],
      { id: "mc-2" },
    ),
  );
  assert.equal(totals(project(after2)).spent, 10);
  assert.equal(balanceProfile(project(after2)).plannedSpend, 20);
  assert.equal(totals(project(after2)).forecast, pt0.forecast);
  assert.equal(totals(project(after2)).left, pt0.left - 10);
  assert.equal(balanceProfile(project(after2)).budgetRoom, pbal0.budgetRoom - 10);
  assert.equal(
    balanceProfile(project(after2)).projectedPosition,
    pbal0.projectedPosition,
  );
  assert.deepEqual(totals(project(undoStatement(after2, b2.id, "mc-2"))), pt0);

  // 3. 3-way cent-exact installment settlement ($33.33 + $33.33 + $33.34 = $100.00)
  const l3 = setup("Household"),
    b3 = project(l3);
  b3.expenses = [
    {
      id: "EX0001",
      categoryId: "bills",
      description: "Electric bill",
      amount: 100,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "",
    },
  ];
  const st0 = totals(b3);
  const req3 = request(
    [
      row({
        id: "i1",
        sourceId: "a".repeat(64) + ":1",
        description: "Electric bill",
        amount: 33.33,
        date: "2026-11-05",
        decision: "match",
        matchId: "EX0001",
        matchProjectId: b3.id,
        matchPeriod: b3.period,
      }),
      row({
        id: "i2",
        sourceId: "a".repeat(64) + ":2",
        description: "Electric bill",
        amount: 33.33,
        date: "2026-11-06",
        decision: "match",
        matchId: "EX0001",
        matchProjectId: b3.id,
        matchPeriod: b3.period,
      }),
      row({
        id: "i3",
        sourceId: "a".repeat(64) + ":3",
        description: "Electric bill",
        amount: 33.34,
        date: "2026-11-07",
        decision: "match",
        matchId: "EX0001",
        matchProjectId: b3.id,
        matchPeriod: b3.period,
      }),
    ],
    { id: "mc-3" },
  );
  const after3 = parseLibrary(serializeLibrary(applyStatement(l3, req3)));
  assert.equal(project(after3).expenses.length, 3);
  assert.deepEqual(
    project(after3)
      .expenses.map((e) => e.id)
      .sort(),
    ["EX0001", "EX0002", "EX0003"],
  );
  assert.equal(totals(project(after3)).spent, 100);
  assert.equal(totals(project(after3)).committed, 0);
  assert.equal(totals(project(after3)).left, st0.left);
  const undone3 = undoStatement(after3, b3.id, "mc-3");
  assert.equal(project(undone3).expenses.length, 1);
  assert.equal(project(undone3).expenses[0].amount, 100);
  assert.deepEqual(totals(project(undone3)), st0);

  // 4. Over-budget partial preserves Over-by shortfall
  const l4 = setup("Household"),
    b4 = project(l4);
  b4.expenses = [
    {
      id: "EX0001",
      categoryId: "bills",
      description: "Electric bill",
      amount: 1500,
      status: "committed",
      history: ["committed"],
      date: "2026-11-05",
      notes: "",
    },
  ];
  assert.equal(totals(b4).left, -500);
  const after4 = applyStatement(
    l4,
    request(
      [
        row({
          description: "Electric bill",
          amount: 10,
          date: "2026-11-05",
          categoryId: "",
          decision: "match",
          matchId: "EX0001",
          matchProjectId: b4.id,
          matchPeriod: b4.period,
        }),
      ],
      { id: "mc-4" },
    ),
  );
  assert.equal(totals(project(after4)).spent, 10);
  assert.equal(totals(project(after4)).committed, 1490);
  assert.equal(totals(project(after4)).left, -500);
  assert.equal(totals(project(after4)).forecast, 1500);
});
