import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { entryFieldErrors, firstInvalidEntryField } from "../app/book/entry-form.mjs";
import { pushRemoval, tickMessages, UNDO_STACK_LIMIT, UNDO_WINDOW_MS } from "../app/book/message-stack.mjs";
import {
  activityCopy,
  booksCopy,
  entryCopy,
  friendlyStorageError,
  profileCopy,
} from "../app/book/page-states.mjs";

const valid = {
  description: "Weekly grocery shop",
  amount: "12.50",
  categoryId: "food",
  date: "2026-11-16",
  repeatFrequency: "none",
  repeatEndDate: "",
};

test("entry validation uses warm inline copy and focuses the first invalid field", () => {
  assert.deepEqual(entryFieldErrors(valid), {});

  const blank = entryFieldErrors({ ...valid, description: "   ", amount: "", categoryId: "", date: "" });
  assert.equal(blank.description, "Add a few words for what this is for.");
  assert.equal(blank.amount, "Enter an amount, even a small one.");
  assert.equal(blank.categoryId, "Choose a category for this entry.");
  assert.equal(blank.date, "Choose the day this entry belongs to.");
  assert.equal(firstInvalidEntryField(blank), "description");

  assert.match(entryFieldErrors({ ...valid, description: "x".repeat(101) }).description, /100 characters/);
  assert.match(entryFieldErrors({ ...valid, amount: 0 }).amount, /\$0\.01/);
  assert.match(entryFieldErrors({ ...valid, amount: 1_000_000_001 }).amount, /\$0\.01/);
  assert.equal(entryFieldErrors({ ...valid, amount: "12-" }).amount, "That doesn’t look like an amount.");
  assert.equal(entryFieldErrors({ ...valid, amount: "12.345" }).amount, "Use at most two decimal places.");
  assert.equal(entryFieldErrors({ ...valid, amount: 12.345 }).amount, "Use at most two decimal places.");
  assert.equal(entryFieldErrors({ ...valid, amount: "12.35" }).amount, undefined);
  assert.equal(entryFieldErrors({ ...valid, categoryId: "" }, { hasCategory: false }).categoryId, "Add a category in your plan before logging this.");

  const repeating = { ...valid, repeatFrequency: "monthly", repeatEndDate: undefined };
  assert.equal(entryFieldErrors(repeating).repeatEnd, "Choose the last day this repeat should run.");
  assert.match(entryFieldErrors({ ...repeating, repeatEndDate: "2026-11-01" }).repeatEnd, /on or after/);
  assert.equal(entryFieldErrors({ ...valid, repeatFrequency: "monthly", repeatEndDate: "" }).repeatEnd, undefined);
  const pastEnd = { ...valid, date: "2026-12-20", repeatFrequency: "monthly", repeatEndDate: "2026-12-01" };
  assert.match(entryFieldErrors(pastEnd).repeatEnd, /on or after/);
  assert.equal(entryFieldErrors(pastEnd, { repeatEndVisible: false }).repeatEnd, undefined);
  assert.equal(firstInvalidEntryField(entryFieldErrors(repeating)), "repeatEnd");
  assert.equal(firstInvalidEntryField(entryFieldErrors(pastEnd, { repeatEndVisible: false })), null);
  assert.equal(firstInvalidEntryField({}), null);
});

test("a short undo stack says when an earlier removal expired", () => {
  assert.equal(UNDO_WINDOW_MS, 10_000);
  let stack = { undos: [], notes: [] };
  for (let i = 1; i <= UNDO_STACK_LIMIT; i += 1) {
    stack = pushRemoval(stack, { id: `u${i}`, label: `Entry ${i}`, remaining: UNDO_WINDOW_MS });
  }
  assert.deepEqual(stack.undos.map((item) => item.label), ["Entry 1", "Entry 2", "Entry 3"]);
  assert.equal(stack.notes.length, 0);
  stack = pushRemoval(stack, { id: "u4", label: "Entry 4", remaining: UNDO_WINDOW_MS });
  assert.deepEqual(stack.undos.map((item) => item.label), ["Entry 2", "Entry 3", "Entry 4"]);
  assert.equal(stack.notes.at(-1).text, "Entry 1’s Undo expired.");
  const later = tickMessages(stack, UNDO_WINDOW_MS);
  assert.equal(later.undos.length, 0);
  assert.equal(later.notes.length, 0);
  const paused = tickMessages(stack, 0);
  assert.equal(paused.undos.length, UNDO_STACK_LIMIT);
});

test("empty and storage states stay friendly and keep the opening line", () => {
  assert.equal(entryCopy.emptyTitle, "Your first entry starts here.");
  assert.match(entryCopy.emptyBody, /Big purchases/);
  assert.equal(entryCopy.filteredTitle, "Nothing in this view yet.");
  assert.equal(activityCopy.emptyTitle, "No activity yet");
  assert.equal(activityCopy.filteredTitle, "No activity for these filters");
  assert.match(activityCopy.filteredBody, /Try everyone/);
  assert.equal(activityCopy.quietTitle, "No changes recorded yet.");
  assert.equal(booksCopy.emptyTitle, "A place for your next chapter.");
  assert.equal(profileCopy.noBook, "Create a book to see its members.");
  for (const copy of [entryCopy, activityCopy, booksCopy, profileCopy]) {
    assert.equal(copy.loadingTitle, "Opening book…");
    assert.doesNotMatch(`${copy.loadingBody} ${copy.emptyBody ?? ""} ${copy.filteredBody ?? ""}`, /localStorage/i);
  }

  const open = friendlyStorageError("open");
  const locked = friendlyStorageError("protected");
  const write = friendlyStorageError("write");
  assert.match(open, /nothing was overwritten/i);
  assert.match(locked, /nothing was overwritten/i);
  assert.match(write, /still on this page/i);
  assert.equal(friendlyStorageError("This browser could not open your saved book."), write);
  assert.doesNotMatch(write, /localStorage/i);
});

test("the entry screen wires inline errors and a real undo snackbar", () => {
  const root = path.join(import.meta.dirname, "../app/book");
  const source = fs.readFileSync(path.join(root, "budget-app.tsx"), "utf8");
  const form = source.slice(source.indexOf('className="paper spending-form"'), source.indexOf('className="entry-danger-zone"'));
  const repeat = fs.readFileSync(path.join(root, "repeat-entry.tsx"), "utf8");
  assert.match(form, /noValidate/);
  assert.match(form, /aria-describedby/);
  assert.match(form, /data-field="description"/);
  assert.doesNotMatch(form, /\brequired\b/);
  assert.match(repeat, /data-field="repeatEnd"/);
  assert.doesNotMatch(repeat, /\brequired\b/);
  assert.doesNotMatch(repeat, /role="alert"/);
  assert.match(form, /id="entry-form-alert"/);
  assert.doesNotMatch(form, /field-error"[^>]*role="alert"/);
  assert.match(source, /repeatEndVisible/);
  assert.match(source, /Show all/);
  assert.match(source, /<BottomMessages/);
  assert.doesNotMatch(source, /QuickAddSnackbar/);
  const slot = fs.readFileSync(path.join(root, "bottom-message.tsx"), "utf8");
  const slotCss = fs.readFileSync(path.join(root, "bottom-message.css"), "utf8");
  assert.match(slot, /aria-live="polite"/);
  assert.match(slot, /messages\.at\(-1\)/);
  assert.match(slotCss, /min\(420px, calc\(100% - 32px\)\)/);
  const chips = fs.readFileSync(path.join(root, "quick-add.css"), "utf8");
  assert.match(chips, /linear-gradient\(to right, transparent, var\(--surface\)\)/);
  assert.doesNotMatch(chips, /\.quick-add-chips-wrap::after \{[^}]*background: var\(--surface\)/);
  assert.match(source, /data-entry-id/);
  assert.match(source, /UNDO_WINDOW_MS/);
  assert.match(source, /restoreRemovedExpense/);
  assert.match(source, /className="entry-danger-zone"/);
  assert.doesNotMatch(source, /undo-snackbar/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "project-garden.tsx"), "utf8"), /Changes are not saved/);
});
