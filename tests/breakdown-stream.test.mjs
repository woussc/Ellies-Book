import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAPSULE_MAX_HEIGHT, CAPSULE_MIN_HEIGHT, CAPSULE_WIDTH, CONNECTOR_PT, TRANSFERS_CHIP_ID, UNDO_MS,
  buildStream, capsuleHeight, deleteEntry, editEntry, emptyFilter, focusModel, isAllFilter, moveEntry,
  progressSteps, streamChips, toggleCategory, undoActivity,
} from "../app/book/breakdown-model.mjs";
import { STAGE_LABELS } from "../app/book/money-types.mjs";
import { addIncome } from "../app/book/income-model.mjs";
import { createAccount } from "../app/book/accounts-model.mjs";
import { exampleBudget, totals } from "../app/book/model.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const spend = (id, categoryId, date, amount, status, extra = {}) =>
  ({ id, categoryId, description: id, amount, status, date, history: [status], ...extra });

/** A book with a few days, three stages, two categories and one transfer. */
function book() {
  const base = exampleBudget();
  const owner = { kind: "name", name: "Ellie" };
  return {
    ...base,
    sample: false,
    accounts: [
      createAccount({ id: "bank", name: "Bank", type: "bank", balance: 900, owner }),
      createAccount({ id: "cash", name: "Cash", type: "cash", balance: 100, owner }),
    ],
    categories: [
      { ...base.categories[0], id: "food", name: "Food", amount: 100 },
      { ...base.categories[1], id: "fun", name: "Fun", amount: 500 },
    ],
    expenses: [
      spend("lunch", "food", "2026-11-03", 40, "paid", { fromAccountId: "cash" }),
      spend("dinner", "food", "2026-11-03", 70, "paid"),
      spend("cinema", "fun", "2026-11-02", 20, "committed"),
      spend("trip", "fun", "2026-11-05", 400, "planned"),
      { id: "move", entryKind: "transfer", description: "Top up cash", amount: 50, status: "paid", history: ["paid"], date: "2026-11-04", fromAccountId: "bank", toAccountId: "cash" },
    ],
    activityLog: [],
  };
}

test("capsule constants match the approved v13 stream and the contract", () => {
  assert.equal(CAPSULE_WIDTH, 56);
  assert.equal(CAPSULE_MIN_HEIGHT, 56);
  assert.equal(CAPSULE_MAX_HEIGHT, 168);
  assert.equal(CONNECTOR_PT, 1.25);
  assert.equal(UNDO_MS, 5000);
  const css = read("app/book/breakdown-stream.css");
  assert.match(css, /--tc-bd-line:\s*1\.25pt/);
  assert.match(css, /--tc-bd-width:\s*var\(--tc-capsule-width,\s*56px\)/);
});

test("capsuleHeight is linear in amount and clamps at min and max", () => {
  assert.equal(capsuleHeight(0, 100), CAPSULE_MIN_HEIGHT);
  assert.equal(capsuleHeight(-5, 100), CAPSULE_MIN_HEIGHT);
  assert.equal(capsuleHeight(100, 100), CAPSULE_MAX_HEIGHT);
  assert.equal(capsuleHeight(250, 100), CAPSULE_MAX_HEIGHT);
  assert.equal(capsuleHeight(50, 100), 112);
  assert.equal(capsuleHeight(25, 100), 84);
  assert.equal(capsuleHeight(75, 100) - capsuleHeight(50, 100), capsuleHeight(50, 100) - capsuleHeight(25, 100));
  for (const bad of [[NaN, 100], [10, 0], [10, -1], [10, NaN], [Infinity, 100], [10, Infinity]]) {
    assert.equal(capsuleHeight(...bad), CAPSULE_MIN_HEIGHT, `bad input ${bad}`);
  }
});

test("filter chips: All is the default, chips multi-select, deselecting the last chip returns to All", () => {
  const all = emptyFilter();
  assert.ok(isAllFilter(all));
  assert.ok(isAllFilter(undefined));
  const food = toggleCategory(all, "food");
  assert.deepEqual(food.categoryIds, ["food"]);
  assert.ok(!isAllFilter(food));
  const both = toggleCategory(food, "fun");
  assert.deepEqual(both.categoryIds, ["food", "fun"]);
  const onlyFun = toggleCategory(both, "food");
  assert.deepEqual(onlyFun.categoryIds, ["fun"]);
  const back = toggleCategory(onlyFun, "fun");
  assert.deepEqual(back.categoryIds, []);
  assert.ok(isAllFilter(back));
  assert.deepEqual(food.categoryIds, ["food"], "toggling never mutates the previous filter");
  assert.deepEqual(toggleCategory({ categoryIds: ["food", "food"] }, "fun").categoryIds, ["food", "fun"]);

  const b = book();
  const ids = (filter) => buildStream(b, filter).flatMap((group) => group.items.map((item) => item.id)).sort();
  assert.deepEqual(ids(all), ["cinema", "dinner", "lunch", "move", "trip"]);
  assert.deepEqual(ids(food), ["dinner", "lunch"]);
  assert.deepEqual(ids(both), ["cinema", "dinner", "lunch", "trip"]);
  assert.deepEqual(ids({ categoryIds: [TRANSFERS_CHIP_ID] }), ["move"]);
  assert.deepEqual(ids({ categoryIds: ["food", TRANSFERS_CHIP_ID] }), ["dinner", "lunch", "move"]);
  assert.deepEqual(ids(back), ids(all));
});

test("chips list categories with entries, then Transfers, and keep a selected chip visible", () => {
  const b = book();
  assert.deepEqual(streamChips(b, emptyFilter()).map((chip) => [chip.id, chip.label, chip.count]),
    [["food", "Food", 2], ["fun", "Fun", 2], [TRANSFERS_CHIP_ID, "Transfers", 1]]);
  const noMoves = { ...b, expenses: b.expenses.filter((entry) => entry.id !== "move" && entry.categoryId !== "fun") };
  assert.deepEqual(streamChips(noMoves, emptyFilter()).map((chip) => chip.id), ["food"]);
  assert.deepEqual(streamChips(noMoves, { categoryIds: ["fun"] }).map((chip) => chip.id), ["food", "fun"], "a selected chip never disappears under the user");
});

test("entries group by date, newest first, and only paid and committed spends count toward a day", () => {
  const groups = buildStream(book(), emptyFilter());
  assert.deepEqual(groups.map((group) => group.date), ["2026-11-05", "2026-11-04", "2026-11-03", "2026-11-02"]);
  assert.deepEqual(groups.map((group) => group.items.length), [1, 1, 2, 1]);
  assert.deepEqual(groups.map((group) => group.spent), [0, 0, 110, 20], "planned and transfers are not spend");
  const third = groups[2].items;
  assert.deepEqual(third.map((item) => item.stageLabel), ["Paid", "Paid"]);
  assert.equal(groups[3].items[0].stageLabel, STAGE_LABELS.committed);
  assert.equal(groups[3].items[0].stageLabel, "Still to pay");
  assert.equal(groups[1].items[0].categoryName, "Transfer");
  assert.deepEqual(buildStream({ ...book(), expenses: [] }, emptyFilter()), []);
});

test("capsule heights come from the whole book, so a chip tap never resizes a capsule", () => {
  const b = book();
  const height = (filter, id) => buildStream(b, filter).flatMap((group) => group.items).find((item) => item.id === id).height;
  assert.equal(height(emptyFilter(), "trip"), CAPSULE_MAX_HEIGHT);
  assert.equal(height({ categoryIds: ["food"] }, "lunch"), height(emptyFilter(), "lunch"));
  assert.equal(height(emptyFilter(), "lunch"), capsuleHeight(40, 400));
  assert.ok(height(emptyFilter(), "cinema") >= CAPSULE_MIN_HEIGHT);
});

test("an entry that pushes its category past its allocation is marked over budget", () => {
  const items = buildStream(book(), emptyFilter()).flatMap((group) => group.items);
  const byId = Object.fromEntries(items.map((item) => [item.id, item]));
  assert.equal(byId.lunch.overBy, 0, "40 of 100");
  assert.equal(byId.dinner.overBy, 10, "110 of 100");
  assert.equal(byId.trip.overBy, 0, "planned never counts");
  const model = focusModel(book(), "dinner");
  assert.equal(model.overBy, 10);
  assert.equal(model.overText, "Over Food by $10.00");
  assert.equal(focusModel(book(), "lunch").overText, "");
});

test("focus card shows four tiles and the stage bar with STAGE_LABELS only", () => {
  const b = book();
  const lunch = focusModel(b, "lunch");
  assert.deepEqual(lunch.tiles.map((tile) => tile.key), ["amount", "date", "category", "account"]);
  assert.deepEqual(lunch.tiles.map((tile) => tile.value), ["$40.00", "Nov 3, 2026", "Food", "Cash"]);
  assert.equal(focusModel(b, "dinner").tiles[3].value, "No account");
  assert.deepEqual(lunch.steps.map((step) => [step.label, step.state]), [["Planned", "done"], ["Still to pay", "done"], ["Paid", "current"]]);
  assert.deepEqual(focusModel(b, "cinema").steps.map((step) => [step.label, step.state]), [["Planned", "done"], ["Still to pay", "current"], ["Paid", "todo"]]);
  assert.deepEqual(focusModel(b, "trip").steps.map((step) => step.state), ["current", "todo", "todo"]);
  const move = focusModel(b, "move");
  assert.equal(move.tiles[3].value, "Bank → Cash");
  assert.deepEqual(move.steps.map((step) => step.label), ["Paid"]);
  assert.equal(move.canEdit, false);
  assert.equal(move.canMove, false);
  assert.equal(focusModel(b, "nope"), null);
});

test("income entries use the Expected → Received bar", () => {
  const withIncome = addIncome(book(), { description: "Salary", amount: 3000, date: "2026-11-03", status: "expected", source: "Acme" });
  const income = withIncome.incomeEntries[0];
  const model = focusModel(withIncome, income.id);
  assert.deepEqual(model.steps.map((step) => [step.label, step.state]), [["Expected", "current"], ["Received", "todo"]]);
  assert.equal(model.tiles[3].label, "Source");
  assert.equal(model.tiles[3].value, "Acme");
  assert.equal(model.canMove, false);
  assert.deepEqual(progressSteps({ entryKind: "income", status: "received" }).map((step) => step.state), ["done", "current"]);
  assert.ok(!buildStream(withIncome, emptyFilter()).flatMap((group) => group.items).some((item) => item.id === income.id), "income is not part of Left to spend");
});

test("Delete removes the entry, writes an ActivityEntry with undoPayload, and Undo restores it", () => {
  const b = book();
  const before = totals(b);
  const now = new Date("2026-11-05T10:00:00Z");
  const result = deleteEntry(b, "dinner", { now, id: "act-1" });
  assert.equal(result.book.expenses.some((entry) => entry.id === "dinner"), false);
  assert.notDeepEqual(totals(result.book), before);
  const { activity } = result;
  assert.equal(activity.id, "act-1");
  assert.equal(activity.at, "2026-11-05T10:00:00.000Z");
  assert.deepEqual(activity.actor, { type: "human", label: "You" });
  assert.equal(activity.tier, "human");
  assert.equal(activity.action, "entry.delete");
  assert.deepEqual(activity.target, { kind: "entry", id: "dinner" });
  assert.equal(activity.before.id, "dinner");
  assert.equal(activity.after, null);
  assert.equal(activity.amountChanged, true);
  assert.equal(activity.budgetChanged, false);
  assert.equal(activity.undoneAt, null);
  assert.equal(activity.undoPayload.op, "restore_entry");
  assert.equal(activity.undoPayload.targetId, "dinner");
  assert.equal(activity.undoPayload.snapshot.entry.amount, 70);
  assert.equal(activity.undoPayload.snapshot.index, 1);
  assert.deepEqual(result.book.activityLog, [activity]);
  assert.equal(b.activityLog.length, 0, "the book passed in is never mutated");

  const undone = undoActivity(result.book, activity, { now: new Date(now.getTime() + UNDO_MS - 1) });
  assert.equal(undone.status, "undone");
  assert.deepEqual(undone.book.expenses.map((entry) => entry.id), b.expenses.map((entry) => entry.id), "back at the same position");
  assert.deepEqual(undone.book.expenses.find((entry) => entry.id === "dinner"), b.expenses.find((entry) => entry.id === "dinner"));
  assert.deepEqual(totals(undone.book), before);
  assert.equal(undone.activity.undoneAt, "2026-11-05T10:00:04.999Z");
  assert.equal(undone.book.activityLog[0].undoneAt, undone.activity.undoneAt);
  assert.equal(undoActivity(undone.book, undone.activity).status, "already");
  assert.equal(deleteEntry(b, "missing"), null);
});

test("Undo does not overwrite an entry that changed after the log row", () => {
  const b = book();
  const edited = editEntry(b, "lunch", { amount: 45 });
  const again = editEntry(edited.book, "lunch", { amount: 46 });
  const refused = undoActivity(again.book, edited.activity);
  assert.equal(refused.status, "changed");
  assert.equal(refused.book, again.book);
  assert.equal(undoActivity(again.book, again.activity).status, "undone");
  const blank = { ...edited.activity, undoPayload: null };
  assert.equal(undoActivity(edited.book, blank).status, "unavailable");
  const budgetOp = { ...edited.activity, undoPayload: { op: "restore_budget", targetId: "x", snapshot: {} } };
  assert.equal(undoActivity(edited.book, budgetOp).status, "unavailable");
});

test("Edit and Move use the same log, flag amount changes, and undo", () => {
  const b = book();
  const edit = editEntry(b, "lunch", { description: "Team lunch", amount: 45, status: "committed" });
  assert.equal(edit.activity.action, "entry.edit");
  assert.equal(edit.activity.amountChanged, true);
  assert.equal(edit.activity.before.amount, 40);
  assert.equal(edit.activity.after.amount, 45);
  assert.equal(edit.book.expenses[0].status, "committed");
  assert.equal(editEntry(b, "lunch", { description: "lunch" }), null, "no change writes no log row");
  assert.throws(() => editEntry(b, "lunch", { amount: 0 }), /amount/i);

  const noAmount = editEntry(b, "lunch", { description: "Lunch out" });
  assert.equal(noAmount.activity.amountChanged, false);

  const move = moveEntry(b, "lunch", "fun");
  assert.equal(move.activity.action, "entry.move");
  assert.equal(move.book.expenses[0].categoryId, "fun");
  assert.equal(moveEntry(b, "move", "fun"), null, "transfers have no category");
  assert.throws(() => moveEntry(b, "lunch", "nope"), /category/i);
  const back = undoActivity(move.book, move.activity);
  assert.equal(back.status, "undone");
  assert.equal(back.book.expenses[0].categoryId, "food");
  assert.equal(back.book.activityLog.length, 1);
});

test("income entries delete and undo through the same log", () => {
  const withIncome = addIncome(book(), { description: "Salary", amount: 3000, date: "2026-11-03", status: "expected", source: "Acme" });
  const id = withIncome.incomeEntries[0].id;
  const removed = deleteEntry(withIncome, id);
  assert.deepEqual(removed.activity.target, { kind: "income", id });
  assert.equal(removed.activity.undoPayload.op, "restore_income");
  assert.equal(removed.book.incomeEntries.length, 0);
  const back = undoActivity(removed.book, removed.activity);
  assert.equal(back.status, "undone");
  assert.deepEqual(back.book.incomeEntries[0], withIncome.incomeEntries[0]);
});

test("the undo toast lasts UNDO_MS and Undo is a real button", () => {
  const card = read("app/book/entry-focus-card.tsx");
  assert.match(card, /window\.setTimeout\(\(\) => expire\.current\(\), UNDO_MS\)/);
  assert.match(card, /window\.clearTimeout/);
  assert.match(card, /<button type="button" onClick=\{onUndo\}>Undo<\/button>/);
  assert.match(card, /undoActivity\(latest\.current, toast\.activity\)/);
  assert.match(card, />Edit<\/button>/);
  assert.match(card, />Delete<\/button>/);
  assert.match(card, /moveEntry\(book, entryId, categoryId\)/);
});

test("the stream opens the focus card from a capsule and shows the chips", () => {
  const stream = read("app/book/breakdown-stream.tsx");
  assert.match(stream, /onClick=\{\(\) => onOpen\(item\.id\)\}/);
  assert.match(stream, /<EntryFocusCard entryId=\{openId\}/);
  assert.match(stream, /aria-pressed=\{all\}[^\n]*>All<\/button>/);
  assert.match(stream, /toggleCategory\(active, chip\.id\)/);
  assert.doesNotMatch(stream, /budget-app/);
  assert.doesNotMatch(read("app/book/entry-focus-card.tsx"), /budget-app/);
});

test("stream rows show the surprise badge when surprise is true", () => {
  const b = book();
  const withSurprise = { ...b, expenses: [{ ...b.expenses[0], surprise: true }] };
  const items = buildStream(withSurprise, emptyFilter()).flatMap((group) => group.items);
  const lunchItem = items.find((item) => item.id === "lunch");
  assert.ok(lunchItem, "lunch entry exists");
  const stream = read("app/book/breakdown-stream.tsx");
  assert.match(stream, /item\.entry\.surprise && <span className="tc-bd-surprise">Surprise<\/span>/);
  const css = read("app/book/breakdown-stream.css");
  assert.match(css, /\.tc-bd-surprise/);
});

test("focus card shows undo hint below the action buttons", () => {
  const card = read("app/book/entry-focus-card.tsx");
  assert.match(card, /tc-ef-undo-hint/);
  assert.match(card, /Delete can be undone for 5 seconds/);
  const css = read("app/book/entry-focus-card.css");
  assert.match(css, /\.tc-ef-undo-hint/);
});

test("focus card slides up with animation, stream blurs when focus card is open", () => {
  const cardCss = read("app/book/entry-focus-card.css");
  const stream = read("app/book/breakdown-stream.tsx");
  const streamCss = read("app/book/breakdown-stream.css");
  assert.match(cardCss, /animation: tc-ef-slide-up/);
  assert.match(cardCss, /cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
  assert.match(cardCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(stream, /data-focus-open=\{openId \? "" : undefined\}/);
  assert.match(streamCss, /\.tc-bd\[data-focus-open\]/);
  assert.match(streamCss, /filter: blur\(4px\)/);
});

test("no L4 .tsx file shows the word Committed, and stage text comes from STAGE_LABELS", () => {
  const files = ["breakdown-stream", "entry-focus-card", "spending-timeline", "pay-part-sheet", "repeat-entry"];
  for (const name of files) assert.doesNotMatch(read(`app/book/${name}.tsx`), /Committed/, `${name}.tsx`);
  assert.match(read("app/book/entry-focus-card.tsx"), /STAGE_LABELS\[step\.stage\]/);
  assert.match(read("app/book/spending-timeline.tsx"), /STAGE_LABELS/);
  assert.match(read("app/book/pay-part-sheet.tsx"), /STAGE_LABELS\.committed/);
});

test("colour and font rules: over-budget token, no crimson, no hard-coded red, font variables only", () => {
  for (const name of ["breakdown-stream", "entry-focus-card"]) {
    const css = read(`app/book/${name}.css`);
    assert.doesNotMatch(css, /#C81E32/i, `${name}.css hard-codes the over-budget red`);
    assert.doesNotMatch(css, /--tc-crimson/, `${name}.css uses brand crimson`);
    assert.doesNotMatch(css, /font-family:(?!\s*var\(--font-)/, `${name}.css sets a font outside the font variables`);
    assert.match(css, /var\(--tc-status-over-fg\)/);
    assert.match(css, /var\(--font-base, var\(--tc-font-base\)\)/);
    // Remove @keyframes and animation declarations to allow animations (but no transitions)
    const noKeyframes = css.replace(/@keyframes[\s\S]*?\}/g, "").replace(/animation:[^;]*;/g, "");
    assert.doesNotMatch(noKeyframes.replace(/\/\*[\s\S]*?\*\//g, ""), /transition/, "no transitions, instant only");
  }
});
