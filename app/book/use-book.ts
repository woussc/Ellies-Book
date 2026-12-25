"use client";

import { useSyncExternalStore, type SetStateAction } from "react";
import {
  legacyBackup,
  STORAGE_KEY,
  SAMPLE_STORAGE_KEY,
  type Budget,
} from "./model.mjs";
import {
  activeBudget,
  changeLibrary,
  emptyLibrary,
  initialProject,
  LIBRARY_KEY,
  readLibrary,
  restoreLibrary,
  serializeLibrary,
} from "./library-model.mjs";
import type { Library, LibraryAction } from "./library-model.mjs";
import {periodId} from './repeat-model.mjs';
import {clearAgentProposals} from './agent-proposal-store.mjs';
import {approveDrafts, classifyNativeSpend, discardDraft, reviewAgentCard, stageDraft, stageNativeDraft, stageMonthCloseDrafts, type Draft, type DraftInput, type DraftReview} from './draft-queue-model.mjs';
import type {MonthCloseDraft} from './check-in-model.mjs';
import type { NativeIntake } from './native-intake-model.mjs';
import {undoStatement} from './statement-model.mjs';
import {saveStatement} from './statement-storage.mjs';
import {payPart, undoPartPayment, type PartPaymentReview} from './part-payment-model.mjs';
import {saveAutoSortRules} from './auto-sort-storage.mjs';
import {commitReceiptLibrary} from './receipt-transaction.mjs';
import type {LocalReceipt} from './receipt-files.mjs';
import { bookStorage, persistDurableBook, startDurableHydration } from './book-persistence.mjs';
import { applyBookKeys, collectBookKeys, parseJsonBackup } from './book-persistence-model.mjs';
import { dismissBackupNudge as persistBackupNudgeDismiss, recordBackupNudgeBackup, recordBackupNudgeSave, restoreBackupNudgeRaw, snapshotBackupNudgeRaw } from './backup-nudge-model.mjs';

type Snapshot = {
  library: Library;
  budget: Budget;
  status: "loading" | "saved" | "error";
  error: string;
  legacy: string;
  recovery: string;
  blocked: boolean;
};

// The server never reads or writes a browser's book. React uses this same blank
// snapshot while hydrating, then subscribes to the browser-only stored snapshot.
const serverSnapshot: Snapshot = {
  // Worker modules load outside request scope: no randomness or clock reads.
  // Browser hydration replaces this inert placeholder with a real book.
  library: emptyLibrary(),
  budget: initialProject(),
  status: "loading",
  error: "",
  legacy: "",
  recovery: "",
  blocked: false,
};
let current: Snapshot | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
let nudgeRestoreUndo: string | null | undefined;

function getSnapshot(): Snapshot {
  if (current) return current;
  try {
    const library = readLibrary(bookStorage);
    current = {
      library,
      budget: activeBudget(library) ?? initialProject(),
      status: "saved",
      error: "",
      legacy: legacyBackup(bookStorage),
      recovery: "",
      blocked: false,
    };
  } catch {
    let recovery = "";
    try {
      recovery = JSON.stringify(
        Object.fromEntries(
          [
            LIBRARY_KEY,
            STORAGE_KEY,
            SAMPLE_STORAGE_KEY,
            "ellies-book:look-a:v1",
            "ellies-book:look-a:example:v1",
          ].map((key) => [key, bookStorage.getItem(key)]),
        ),
        null,
        2,
      );
    } catch {
      /* Storage may be disabled altogether. */
    }
    current = {
      ...serverSnapshot,
      status: "error",
      blocked: true,
      recovery,
      error:
        "This browser could not open your saved book. It has not been overwritten. Download the saved copy before restoring a book.",
    };
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  startDurableHydration(() => {
    if (current?.status === "error") return;
    current = undefined;
    emit();
  });
  const onStorage = (event: StorageEvent) => {
    if (event.key && !event.key.startsWith("ellies-book:")) return;
    if (event.key?.startsWith("ellies-book:agent-proposals:v1:") || event.key?.startsWith("ellies-book:agent-proposals:v2:") || event.key?.startsWith("ellies-book:ai-provider") || event.key === "ellies-book:ai-profiles:v1" || event.key?.startsWith("ellies-book:ai-service") || event.key === "ellies-book:ai-services:v1") return;
    // Do not replace unsaved edits when the browser cannot persist them.
    if (current?.status === "error") return;
    current = undefined;
    emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function saveLibrary(library: Library, recover = false) {
  const prev = getSnapshot();
  if (prev.blocked && !recover) {
    current = {
      ...prev,
      error:
        "The saved library is protected. Download the saved copy before restoring books.",
    };
    emit();
    return false;
  }
  const budget = activeBudget(library) ?? initialProject();
  try {
    const markdown = serializeLibrary(library);
    if (prev.blocked && recover) {
      const raw = bookStorage.getItem(LIBRARY_KEY);
      if (raw !== null)
        bookStorage.setItem(`${LIBRARY_KEY}:recovery:${Date.now()}`, raw);
    }
    bookStorage.setItem(LIBRARY_KEY, markdown);
    current = {
      ...prev,
      library,
      budget,
      status: "saved",
      error: "",
      blocked: false,
      recovery: "",
    };
  } catch (error) {
    current = {
      ...prev,
      ...(!prev.blocked ? { library, budget } : {}),
      status: "error",
      error:
        error instanceof Error && prev.blocked
          ? error.message
          : "Changes are on this page only. Device storage is full or unavailable. Download all books before leaving.",
    };
  }
  if (current.status === "saved") noteBookSave();
  emit();
  return current.status === "saved";
}

function noteBookSave() {
  try {
    const budget = current?.budget;
    if (!budget || budget.sample || !budget.created) return;
    recordBackupNudgeSave(bookStorage, new Date().toISOString());
  } catch {
    /* Nudge metadata must never block a book save. */
  }
}

function noteBookBackup() {
  try {
    recordBackupNudgeBackup(bookStorage, new Date().toISOString());
  } catch {
    /* Nudge metadata must never block a backup or restore. */
  }
}

function publishNudgeChange() {
  if (current) current = { ...current };
  emit();
}

function libraryAction(action: LibraryAction) {
  const prev = getSnapshot();
  if (
    prev.status === "error" &&
    !prev.budget.sample &&
    action.type === "example"
  )
    return false;
  return saveLibrary(changeLibrary(prev.library, action));
}

function setBudget(next: SetStateAction<Budget>, projectId?: string, expectedPeriod?: string) {
  const prev = getSnapshot();
  if (projectId && prev.budget.id !== projectId) return false;
  if(expectedPeriod&&periodId(prev.budget)!==expectedPeriod)return false;
  const budget = typeof next === "function" ? next(prev.budget) : next;
  if (budget.sample && (!prev.budget.sample || budget.id !== prev.budget.id))
    return libraryAction({ type: "example" });
  if (!activeBudget(prev.library))
    return libraryAction({
      type: "book",
      name: budget.name || "My book",
      project: budget,
    });
  return libraryAction({ type: "update", project: budget });
}

function removeExample() {
  libraryAction({ type: "remove-example" });
  try { clearAgentProposals(bookStorage, "example"); } catch { /* proposal cleanup must not block removing the example */ }
  return getSnapshot().budget;
}

// Preference writes publish only after durable storage succeeds. A failed rule
// save must never roll back the entry that was already saved before the offer.
async function saveAutoSort(change: (budget: Budget) => Budget) {
  const projectId=getSnapshot().budget.id;
  if(!navigator.locks)throw new Error('Safe rule editing is unavailable in this browser. Use a current browser; your entry is still saved.');
  // A preference write must serialize with imports: a cross-tab import may
  // otherwise commit between the compare and setItem in the storage adapter.
  await navigator.locks.request('ellies-book:statement-import',()=>{
    const previous=getSnapshot();
    if(previous.budget.id!==projectId)throw new Error('The open project changed. Reopen it before changing rules.');
    if(previous.blocked||previous.status==='error')throw new Error('Save or download your book before changing rules. Your entry is still here.');
    const next=saveAutoSortRules(bookStorage,projectId,change);
    current={...previous,library:next,budget:activeBudget(next)!,status:'saved',error:''};
    noteBookSave();
    emit();
  });
}

// Import writes get a fresh library under a same-origin Web Lock. A failed
// setItem never publishes a half-import or a success/undo message in memory.
async function statementTransaction(change:(library:Library)=>Library) {
  if(!navigator.locks)throw new Error('Safe import is unavailable in this browser. Use a current browser, or add entries by hand.');
  return navigator.locks.request('ellies-book:statement-import',()=>{
    const previous=getSnapshot();
    if(previous.blocked||previous.status==='error')throw new Error('Save or download your book before importing. Nothing changed.');
    const next=saveStatement(bookStorage,change);
    current={...previous,library:next,budget:activeBudget(next)??initialProject(),status:'saved',error:''};noteBookSave();emit();return next;
  });
}

async function receiptTransaction(assets: LocalReceipt[], change: (library: Library) => Library, restore = false) {
  if (!navigator.locks) throw new Error('Safe photo saving is unavailable in this browser. Use a current browser. Nothing changed.');
  const previous = getSnapshot();
  const assertWritable = () => {
    const latest = getSnapshot();
    if (latest.blocked ? !restore : latest.status === 'error') throw new Error('Your unsaved changes are still on this page. Save them or download all books before reloading and restoring. Nothing changed.');
  };
  assertWritable();
  const {writeReceipts} = await import('./receipt-storage');
  const next = await commitReceiptLibrary(bookStorage, writeReceipts, assets, library => {assertWritable(); return change(library);},
    async work => await navigator.locks.request('ellies-book:statement-import', work), previous.blocked && restore ? previous.library : undefined);
  current = {...previous, library: next, budget: activeBudget(next) ?? initialProject(), status: 'saved', error: '', blocked: false, recovery: ''};
  // `restore` only unlocks a write while storage is blocked. It is not a user backup restore.
  noteBookSave();
  emit();
  return true;
}

async function captureDraft(input: DraftInput, assets: LocalReceipt[], projectId: string, period: string) {
  if (!navigator.locks) throw new Error('Safe capture is unavailable in this browser.');
  return navigator.locks.request('ellies-book:statement-import', async () => {
    if (assets.length) {
      const {writeReceipts} = await import('./receipt-storage');
      await writeReceipts(assets);
    }
    const before = getSnapshot(), fresh = readLibrary(bookStorage), project = activeBudget(fresh);
    if (before.blocked || before.status === 'error' || project?.id !== projectId || periodId(project) !== period)
      throw new Error('The destination changed or your book has unsaved changes. Nothing was added to To check.');
    return stageDraft(bookStorage, fresh, input);
  });
}

async function stageMonthClose(projectId: string, period: string, now: Date) {
  if (!navigator.locks) return [];
  return navigator.locks.request('ellies-book:statement-import', () => {
    const before = getSnapshot(), fresh = readLibrary(bookStorage), project = activeBudget(fresh);
    if (before.blocked || before.status !== 'saved' || project?.id !== projectId || periodId(project) !== period) return [];
    return stageMonthCloseDrafts(bookStorage, fresh, now);
  });
}

async function captureNativeDraft(input: NativeIntake) {
  if (!navigator.locks) throw new Error('Safe capture is unavailable in this browser.');
  return navigator.locks.request('ellies-book:statement-import', () => {
    const before = getSnapshot();
    if (before.blocked || before.status !== 'saved') throw new Error('The project is not ready to import drafts.');
    return stageNativeDraft(bookStorage, readLibrary(bookStorage), input);
  });
}

export function useBook() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => serverSnapshot,
  );
  return {
    ...snapshot,
    setBudget,
    saveAutoSort,
    captureDraft,
    stageMonthClose,
    captureNativeDraft,
    classifyCapture: async (draft: Draft, categoryId: string) => {
      if (!navigator.locks) throw new Error('Safe editing is unavailable in this browser.');
      return navigator.locks.request('ellies-book:statement-import', () => classifyNativeSpend(bookStorage, readLibrary(bookStorage), draft, categoryId));
    },
    reviewCaptureCard: async (draft: Draft, review: { categoryId?: string; date?: string }) => {
      if (!navigator.locks) throw new Error('Safe editing is unavailable in this browser.');
      return navigator.locks.request('ellies-book:statement-import', () => reviewAgentCard(bookStorage, readLibrary(bookStorage), draft, review));
    },
    discardCapture: async (draft: Draft | MonthCloseDraft) => {
      if (!navigator.locks) throw new Error('Safe discard is unavailable in this browser.');
      return navigator.locks.request('ellies-book:statement-import', () => discardDraft(bookStorage, readLibrary(bookStorage), draft));
    },
    approveCapture: async (review: DraftReview<Draft | MonthCloseDraft>, ids: string[]) => {
      const change = (library: Library) => approveDrafts(library, bookStorage, review, ids, library.profile.name || 'Local owner');
      const items = review.visible.flatMap(({draft}) => draft.kind === 'receipt' && ids.includes(draft.id) ? draft.assets ?? [] : []);
      if (!items.length) return statementTransaction(change);
      const {readReceipt} = await import('./receipt-storage');
      const assets = await Promise.all(items.map(async meta => ({meta: {...meta, entryId: ''}, blob: await readReceipt(meta.id)})));
      return receiptTransaction(assets, change);
    },
    saveReceiptEntry: (change: (budget: Budget) => Budget, assets: LocalReceipt[], projectId: string, expectedPeriod: string) => receiptTransaction(assets, library => {
      const budget = activeBudget(library);
      if (!budget || budget.id !== projectId || periodId(budget) !== expectedPeriod) throw new Error('The open project or month changed. Reopen the entry before saving.');
      return changeLibrary(library, {type: 'update', project: change(budget)});
    }),
    restoreReceiptBooks: async (markdown: string, assets: LocalReceipt[]) => {
      const saved = await receiptTransaction(assets, library => restoreLibrary(library, markdown), true);
      if (saved) {
        noteBookBackup();
        publishNudgeChange();
      }
      return saved;
    },
    saveExpenseEdit: (change: (budget: Budget) => Budget, projectId: string, expectedPeriod: string) => statementTransaction(library => {
      const budget = activeBudget(library);
      if (!budget || budget.id !== projectId || periodId(budget) !== expectedPeriod) throw new Error('The open project or month changed. Reopen the entry before saving.');
      return changeLibrary(library, {type: 'update', project: change(budget)});
    }),
    removeExample,
    libraryAction,
    savePartPayment:(review:PartPaymentReview)=>statementTransaction(library=>{
      const project=activeBudget(library);
      if(!project)throw new Error('Open the project that recorded this payment.');
      return changeLibrary(library,{type:'update',project:payPart(project,review,library.profile.name||'Local owner')});
    }),
    undoPartPayment:(projectId:string,id:string)=>statementTransaction(library=>{
      if(activeBudget(library)?.id!==projectId)throw new Error('Open the project that recorded this payment.');
      return undoPartPayment(library,id,library.profile.name||'Local owner');
    }),
    undoStatement:(projectId:string,batchId:string)=>statementTransaction(library=>undoStatement(library,projectId,batchId)),
    restoreBooks: (markdown: string) => {
      const prev = getSnapshot();
      const saved = saveLibrary(restoreLibrary(prev.library, markdown), prev.blocked);
      if (saved) {
        noteBookBackup();
        publishNudgeChange();
      }
      return saved;
    },
    replaceBooksFromJson: (text: string) => {
      const parsed = parseJsonBackup(text);
      const undo = collectBookKeys(bookStorage);
      nudgeRestoreUndo = snapshotBackupNudgeRaw(bookStorage);
      applyBookKeys(bookStorage, parsed.keys);
      const saved = saveLibrary(parsed.library, getSnapshot().blocked);
      if (saved) {
        noteBookBackup();
        publishNudgeChange();
        void persistDurableBook();
      }
      return { saved, undo, savedAt: parsed.savedAt };
    },
    noteJsonBackup: () => {
      noteBookBackup();
      publishNudgeChange();
    },
    dismissBackupNudge: () => {
      try { persistBackupNudgeDismiss(bookStorage, new Date().toISOString()); } catch { /* keep the board usable */ }
      publishNudgeChange();
    },
    undoJsonRestore: (undo: Record<string, string>) => {
      applyBookKeys(bookStorage, undo);
      if (nudgeRestoreUndo !== undefined) {
        restoreBackupNudgeRaw(bookStorage, nudgeRestoreUndo);
        nudgeRestoreUndo = undefined;
      }
      current = undefined;
      emit();
      void persistDurableBook();
      return getSnapshot().status === "saved";
    },
  };
}
