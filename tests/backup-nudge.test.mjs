import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_NUDGE_KEY,
  BACKUP_NUDGE_WEEK_MS,
  backupNudgeCopy,
  dismissBackupNudge,
  emptyBackupNudgeState,
  evaluateBackupNudge,
  parseBackupNudgeState,
  readBackupNudgeState,
  recordBackupNudgeBackup,
  recordBackupNudgeSave,
  resetBackupNudgeSession,
  restoreBackupNudgeRaw,
  shouldShowBackupNudge,
  snapshotBackupNudgeRaw,
} from "../app/book/backup-nudge-model.mjs";
import {
  collectBookKeys,
  createJsonBackup,
  isDurableBookKey,
  parseJsonBackup,
} from "../app/book/book-persistence-model.mjs";
import { blankBudget } from "../app/book/model.mjs";
import { changeLibrary, emptyLibrary, serializeLibrary, LIBRARY_KEY } from "../app/book/library-model.mjs";

const NOW = "2026-12-21T12:00:00.000Z";
const WEEK_AGO = "2026-12-14T12:00:00.000Z";
const SIX_DAYS_AGO = "2026-12-15T12:00:00.000Z";

const storage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    data,
  };
};

const createdBook = { sample: false, created: true };

function saves(store, count, now = NOW) {
  for (let i = 0; i < count; i++) recordBackupNudgeSave(store, now);
  return readBackupNudgeState(store);
}

test.beforeEach(() => {
  resetBackupNudgeSession();
});

test("nudge metadata uses a non-secret ellies-book key that backups skip", () => {
  assert.equal(BACKUP_NUDGE_KEY, "ellies-book:backup-nudge:v1");
  assert.equal(isDurableBookKey(BACKUP_NUDGE_KEY), false);
  const library = changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Household",
    project: { ...blankBudget("Household"), id: "kitchen", name: "Kitchen", total: 10000, created: true },
  });
  const store = storage({
    [LIBRARY_KEY]: serializeLibrary(library),
    [BACKUP_NUDGE_KEY]: JSON.stringify({ savesSinceBackup: 20 }),
  });
  const keys = collectBookKeys(store);
  assert.equal(keys[BACKUP_NUDGE_KEY], undefined);
  const backup = createJsonBackup(store, library, NOW);
  const parsed = parseJsonBackup(backup);
  assert.equal(parsed.keys[BACKUP_NUDGE_KEY], undefined);
});

test("twenty saves since backup trigger the nudge", () => {
  const store = storage();
  recordBackupNudgeBackup(store, NOW);
  saves(store, 19);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(store), NOW, createdBook), false);
  recordBackupNudgeSave(store, NOW);
  const view = evaluateBackupNudge({ storage: store, now: NOW, ...createdBook });
  assert.equal(view.visible, true);
  assert.equal(view.reason, "saves");
  assert.equal(view.body, "You've made 20+ changes since your last backup.");
});

test("three unsaved-to-backup changes trigger the quiet first-copy nudge", () => {
  const store = storage();
  saves(store, 2);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(store), NOW, createdBook), false);
  recordBackupNudgeSave(store, NOW);
  const view = evaluateBackupNudge({ storage: store, now: NOW, ...createdBook });
  assert.equal(view.visible, true);
  assert.equal(view.reason, "unsaved");
  assert.match(view.body, /lives on this device/);
});

test("a week-old backup with at least one later save triggers the nudge", () => {
  const store = storage();
  recordBackupNudgeBackup(store, WEEK_AGO);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(store), NOW, createdBook), false);
  recordBackupNudgeSave(store, NOW);
  const view = evaluateBackupNudge({ storage: store, now: NOW, ...createdBook });
  assert.equal(view.visible, true);
  assert.equal(view.reason, "week");
  recordBackupNudgeBackup(store, SIX_DAYS_AGO);
  recordBackupNudgeSave(store, NOW);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(store), NOW, createdBook), false);
});

test("Later snoozes for seven days and another twenty saves, including across reload", () => {
  const store = storage();
  saves(store, 20);
  dismissBackupNudge(store, NOW);
  const reloaded = storage({ [BACKUP_NUDGE_KEY]: store.getItem(BACKUP_NUDGE_KEY) });
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(reloaded), NOW, createdBook), false);

  saves(reloaded, 20, NOW);
  assert.equal(
    shouldShowBackupNudge(readBackupNudgeState(reloaded), NOW, createdBook),
    false,
    "twenty more saves still wait out the seven-day snooze",
  );

  const afterWeek = new Date(Date.parse(NOW) + BACKUP_NUDGE_WEEK_MS).toISOString();
  const stale = storage({ [BACKUP_NUDGE_KEY]: store.getItem(BACKUP_NUDGE_KEY) });
  saves(stale, 19, afterWeek);
  assert.equal(
    shouldShowBackupNudge(readBackupNudgeState(stale), afterWeek, createdBook),
    false,
    "seven days later still waits for twenty more saves",
  );
  recordBackupNudgeSave(stale, afterWeek);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(stale), afterWeek, createdBook), true);
});

test("export or restore resets the save count, stamps lastBackupAt, and hides the nudge", () => {
  const store = storage();
  saves(store, 20);
  dismissBackupNudge(store, NOW);
  const afterExport = recordBackupNudgeBackup(store, NOW);
  assert.equal(afterExport.savesSinceBackup, 0);
  assert.equal(afterExport.lastBackupAt, NOW);
  assert.equal(afterExport.dismissedAt, null);
  assert.equal(shouldShowBackupNudge(afterExport, NOW, createdBook), false);

  saves(store, 8);
  const afterRestore = recordBackupNudgeBackup(store, "2026-12-22T08:00:00.000Z");
  assert.equal(afterRestore.savesSinceBackup, 0);
  assert.equal(afterRestore.lastBackupAt, "2026-12-22T08:00:00.000Z");
  assert.equal(shouldShowBackupNudge(afterRestore, "2026-12-22T08:00:00.000Z", createdBook), false);
});

test("sample and uncreated books never show the nudge", () => {
  const store = storage();
  saves(store, 20);
  const state = readBackupNudgeState(store);
  assert.equal(shouldShowBackupNudge(state, NOW, { sample: true, created: true }), false);
  assert.equal(shouldShowBackupNudge(state, NOW, { sample: false, created: false }), false);
  assert.equal(evaluateBackupNudge({ storage: store, now: NOW, sample: true, created: true }).visible, false);
  assert.equal(evaluateBackupNudge({ storage: store, now: NOW, sample: false, created: false }).visible, false);
});

test("undoing a JSON restore puts the prior nudge snapshot back", () => {
  const store = storage();
  saves(store, 20);
  const before = snapshotBackupNudgeRaw(store);
  recordBackupNudgeBackup(store, NOW);
  assert.equal(shouldShowBackupNudge(readBackupNudgeState(store), NOW, createdBook), false);
  restoreBackupNudgeRaw(store, before);
  const restored = readBackupNudgeState(store);
  assert.equal(restored.savesSinceBackup, 20);
  assert.equal(restored.lastBackupAt, null);
  assert.equal(shouldShowBackupNudge(restored, NOW, createdBook), true);
});

test("Later hides the nudge for the session even when storage writes fail", () => {
  const data = new Map([[BACKUP_NUDGE_KEY, JSON.stringify({ savesSinceBackup: 20 })]]);
  const store = {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: (key) => data.delete(key),
  };
  assert.equal(evaluateBackupNudge({ storage: store, now: NOW, ...createdBook }).visible, true);
  dismissBackupNudge(store, NOW);
  assert.equal(evaluateBackupNudge({ storage: store, now: NOW, ...createdBook }).visible, false);
  assert.equal(JSON.parse(store.getItem(BACKUP_NUDGE_KEY)).dismissedAt, undefined);
});

test("missing or corrupt storage stays quiet and never throws", () => {
  assert.deepEqual(parseBackupNudgeState(null), emptyBackupNudgeState());
  assert.deepEqual(parseBackupNudgeState("{nope"), emptyBackupNudgeState());
  assert.deepEqual(parseBackupNudgeState("[]"), emptyBackupNudgeState());
  assert.deepEqual(parseBackupNudgeState(JSON.stringify({ savesSinceBackup: "many", lastBackupAt: "yesterday" })), emptyBackupNudgeState());

  const broken = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  assert.deepEqual(readBackupNudgeState(broken), emptyBackupNudgeState());
  assert.equal(evaluateBackupNudge({ storage: broken, now: NOW, ...createdBook }).visible, false);
  assert.doesNotThrow(() => recordBackupNudgeSave(broken, NOW));
  assert.doesNotThrow(() => recordBackupNudgeBackup(broken, NOW));
  assert.doesNotThrow(() => dismissBackupNudge(broken, NOW));
  assert.doesNotThrow(() => recordBackupNudgeSave(null, NOW));
  assert.equal(backupNudgeCopy(emptyBackupNudgeState(), NOW).title, "Keep a copy of your book");
});
