import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { entryFieldErrors, firstInvalidEntryField } from "../app/book/entry-form.mjs";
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
  assert.equal(entryFieldErrors({ ...valid, categoryId: "" }, { hasCategory: false }).categoryId, "Add a category in your plan before logging this.");

  const repeating = { ...valid, repeatFrequency: "monthly", repeatEndDate: undefined };
  assert.equal(entryFieldErrors(repeating).repeatEnd, "Choose the last day this repeat should run.");
  assert.match(entryFieldErrors({ ...repeating, repeatEndDate: "2026-11-01" }).repeatEnd, /on or after/);
  assert.equal(entryFieldErrors({ ...valid, repeatFrequency: "monthly", repeatEndDate: "" }).repeatEnd, undefined);
  assert.equal(firstInvalidEntryField(entryFieldErrors(repeating)), "repeatEnd");
  assert.equal(firstInvalidEntryField({}), null);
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

  const open = friendlyStorageError("This browser could not open your saved book. It has not been overwritten.");
  const locked = friendlyStorageError("The saved library is protected. Download the saved copy before restoring books.");
  const write = friendlyStorageError("Changes are on this page only. Device storage is full or unavailable.");
  assert.match(open, /nothing was overwritten/i);
  assert.match(locked, /nothing was overwritten/i);
  assert.match(write, /still on this page/i);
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
  assert.match(source, /className="undo-snackbar"/);
  assert.match(source, /restoreRemovedExpense/);
  assert.match(source, /className="entry-danger-zone"/);
});
