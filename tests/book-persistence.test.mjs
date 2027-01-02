import test from "node:test";
import assert from "node:assert/strict";
import { blankBudget, serializeBook } from "../app/book/model.mjs";
import { changeLibrary, emptyLibrary, parseLibrary, readLibrary, serializeLibrary, LIBRARY_KEY } from "../app/book/library-model.mjs";
import { parseBook as parseBookOnly } from "../app/book/model.mjs";
import {
  applyBookKeys,
  backupFileName,
  collectBookKeys,
  createJsonBackup,
  encodeDeviceStore,
  parseDeviceStore,
  parseJsonBackup,
} from "../app/book/book-persistence-model.mjs";

const storage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    get length() { return data.size; },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    data,
  };
};

const library = () => changeLibrary(emptyLibrary(), {
  type: "book",
  name: "Household",
  project: { ...blankBudget("Team"), id: "kitchen", name: "Kitchen", total: 10000, created: true },
});

test("JSON backup filenames are dated and use the fenu.json suffix", () => {
  assert.equal(backupFileName(new Date(2026, 11, 19)), "fenu-2026-12-19.fenu.json");
});

test("collectBookKeys copies library data and skips provider secrets", () => {
  const markdown = serializeLibrary(library());
  const store = storage({
    [LIBRARY_KEY]: markdown,
    "ellies-book:draft-queue:v1:kitchen": "[]",
    "ellies-book:ai-provider-key:secret": "do-not-copy",
    "unrelated": "nope",
  });
  const keys = collectBookKeys(store);
  assert.equal(keys[LIBRARY_KEY], markdown);
  assert.equal(keys["ellies-book:draft-queue:v1:kitchen"], "[]");
  assert.equal(keys["ellies-book:ai-provider-key:secret"], undefined);
  assert.equal(keys.unrelated, undefined);
});

test("device-store migration round-trips every collected book key", () => {
  const markdown = serializeLibrary(library());
  const original = storage({
    [LIBRARY_KEY]: markdown,
    "ellies-book:check-in-quiet-hours:v1": "{\"start\":\"22:00\"}",
  });
  const encoded = encodeDeviceStore(collectBookKeys(original), "2026-12-19T00:00:00.000Z");
  const restored = storage();
  applyBookKeys(restored, parseDeviceStore(encoded));
  assert.equal(restored.getItem(LIBRARY_KEY), markdown);
  assert.equal(restored.getItem("ellies-book:check-in-quiet-hours:v1"), "{\"start\":\"22:00\"}");
});

test("JSON backup restore validates schema before any replacement", () => {
  const current = library();
  const store = storage({ [LIBRARY_KEY]: serializeLibrary(current) });
  const backup = createJsonBackup(store, current, "2026-12-19T08:00:00.000Z");
  const parsed = parseJsonBackup(backup);
  assert.equal(parsed.library.books[0].name, "Household");
  assert.equal(parsed.keys[LIBRARY_KEY], serializeLibrary(current));

  const before = store.getItem(LIBRARY_KEY);
  assert.throws(() => parseJsonBackup("{broken"), /have not been replaced/);
  assert.throws(() => parseJsonBackup(JSON.stringify({ schema: "nope", library: before, savedAt: "now" })), /have not been replaced/);
  assert.throws(() => parseJsonBackup(JSON.stringify({
    schema: "fenu/json-backup-v1",
    savedAt: "2026-12-19T08:00:00.000Z",
    library: "not a library",
  })), /have not been replaced/);
  assert.equal(store.getItem(LIBRARY_KEY), before);
});

test("corrupt or empty device-store payloads are rejected", () => {
  assert.throws(() => parseDeviceStore(""), /empty/);
  assert.throws(() => parseDeviceStore("{nope"), /could not be read/);
  assert.throws(() => parseDeviceStore(JSON.stringify({ schema: "other", keys: {} })), /not a supported/);
});

const EARLIER = "This book was made by an earlier TabCheck build and can't be opened in Build 3.";
// Library files nest each book as escaped text, so the quotes may carry backslashes.
const buildTwo = (markdown) => markdown.replace(/(?:\\)*"schemaVersion(?:\\)*":3,/g, "");

test("a Build 2 library, JSON backup and saved device store are refused with the exact message", () => {
  const markdown = serializeLibrary(library());
  const old = buildTwo(markdown);
  assert.notEqual(old, markdown);
  const exact = (error) => error.message === EARLIER;
  assert.throws(() => parseLibrary(old), exact);
  assert.throws(() => readLibrary(storage({ [LIBRARY_KEY]: old })), exact);
  const backup = JSON.stringify({ schema: "fenu/json-backup-v1", savedAt: "2026-12-01T00:00:00.000Z", library: old });
  assert.throws(() => parseJsonBackup(backup), exact);
  assert.throws(() => parseDeviceStore(encodeDeviceStore({ [LIBRARY_KEY]: old })), exact);
  assert.throws(() => parseBookOnly(buildTwo(serializeBook(library().books[0].projects[0]))), exact);
});

test("nothing from Build 2 is rewritten or migrated on a failed open", () => {
  const old = buildTwo(serializeLibrary(library()));
  const store = storage({ [LIBRARY_KEY]: old });
  assert.throws(() => readLibrary(store));
  assert.equal(store.data.get(LIBRARY_KEY), old, "the file is left exactly as it was");
});

test("the surprise mark survives the library, a JSON backup and a device store", () => {
  const base = { ...blankBudget("Just me"), id: "sp", name: "Spending", total: 500, budgetSet: true, created: true };
  const row = (id, surprise, status, history) => ({
    id, entryKind: "spend", categoryId: base.categories[0].id, description: id, amount: 10, status, history,
    date: "2027-01-05", isSurprise: !history.includes("planned"), surprise, isNew: true,
  });
  const project = { ...base, expenses: [row("direct", true, "paid", ["paid"]), row("planned-paid", false, "paid", ["planned", "paid"]), row("committed-paid", false, "paid", ["committed", "paid"])] };
  const lib = changeLibrary(emptyLibrary(), { type: "book", name: "Household", project });
  const marks = (l) => l.books[0].projects[0].expenses.map((e) => e.surprise);
  assert.deepEqual(marks(parseLibrary(serializeLibrary(lib))), [true, false, false]);
  const backup = parseJsonBackup(createJsonBackup(storage(), lib));
  assert.deepEqual(marks(backup.library), [true, false, false]);
  const keys = parseDeviceStore(encodeDeviceStore({ [LIBRARY_KEY]: backup.markdown }));
  assert.deepEqual(marks(parseLibrary(keys[LIBRARY_KEY])), [true, false, false]);
  assert.throws(() => parseBookOnly(serializeBook(project).replace('"surprise":true', '"surprise":"yes"')), /spending history/);
});

test("a book saved as SGD stays SGD through the library, a JSON backup and a device store", () => {
  const sgd = changeLibrary(emptyLibrary(), {
    type: "book", name: "Singapore",
    project: { ...blankBudget("Just me", { bookCurrency: "SGD" }), id: "sg", name: "SG", total: 500, created: true },
  });
  const currencies = (lib) => lib.books.flatMap((b) => b.projects.map((p) => p.bookCurrency));
  assert.deepEqual(currencies(parseLibrary(serializeLibrary(sgd))), ["SGD"]);
  const backup = parseJsonBackup(createJsonBackup(storage(), sgd));
  assert.deepEqual(currencies(backup.library), ["SGD"]);
  const keys = parseDeviceStore(encodeDeviceStore({ [LIBRARY_KEY]: backup.markdown }));
  assert.deepEqual(currencies(parseLibrary(keys[LIBRARY_KEY])), ["SGD"]);
  assert.deepEqual(currencies(library()), ["USD"], "a book made with no choice is USD");
});
