import test from "node:test";
import assert from "node:assert/strict";
import { blankBudget } from "../app/book/model.mjs";
import { changeLibrary, emptyLibrary, serializeLibrary, LIBRARY_KEY } from "../app/book/library-model.mjs";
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
