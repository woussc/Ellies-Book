"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  advanceExpense,
  csvText,
  editCategory,
  editBudgetDetails,
  exampleBudget,
  localDate,
  money,
  reportText,
  removeExpense,
  restoreRemovedExpense,
  round,
  totals,
} from "./model.mjs";
import QuickAddSheet, { type QuickAddInput } from "./quick-add-sheet";
import { SpendPulseProvider, type SpendPulse } from "./quick-add-feedback";
import { applyQuickAdd, leftToSpendDelta, quickAddDate, undoQuickAdd } from "./quick-add-model.mjs";
import "./quick-add.css";
import { readBookSnapshot, useBook } from "./use-book";
import { printReport, saveFile, shareReport, watchNativeKeyboard } from "./platform";
import { buildAiReadyPack } from "./ai-portal.mjs";
import { reportCustomization } from "./customization-model.mjs";
import AskAiSheet from "./ask-ai-sheet";
import { registerNativeShare } from "./ai-share";
import ProjectGarden, {Stage} from "./project-garden";
import PeriodSwitcher from './period-switcher';
import BudgetStartReview from './budget-start-review';
import StatementImport,{StatementImportHistory} from './statement-import';
import AutoSort,{type LearnPayee} from './auto-sort';
import {normalizePayee,shouldOfferRule,suggestCategory} from './auto-sort-model.mjs';
import {dismissPayeeOffer,isPayeeOfferDismissed} from './auto-sort-offers.mjs';
import {budgetMonth,carryoverStatus,confirmBudgetStart,previousBudgetPeriod} from './carryover-model.mjs';
import {displayDate,RepeatEditor,RepeatTiming} from './repeat-entry';
import {openPeriod,periodId,repeatTiming,saveRepeatingEntry,skipOccurrence,stopRepeating,type RepeatOptions} from './repeat-model.mjs';
import {SignalIcon} from "./signal-display";
import { BookSetup, BooksPage } from "./library-pages";
import { ActivityPage, ProfilePage, initials } from "./account-pages";
import { serializeLibrary, type LibraryAction, type LocalBook } from "./library-model.mjs";
import { folioMarkdown, folioSnapshot, folioTables, folioWorkbook } from "./folio-export.mjs";
import ReceiptEditor, {ReceiptCount, emptyReceiptDraft, type ReceiptDraft} from './receipt-photos';
import {setEntryReceipts} from './receipt-model.mjs';
import {createReceiptBackup, parseReceiptBackup} from './receipt-files.mjs';
import {readReceipt, receiptAssetsForSave} from './receipt-storage';
import "./workspace.css";
import "./signal-objects.css";
import { renderMarkdownDocument } from "../markdown-render";
import type { Budget, Category, Expense } from "./model.mjs";
import { entryFieldErrors, firstInvalidEntryField } from "./entry-form.mjs";
import { entryCopy, friendlyStorageError } from "./page-states.mjs";
import { pushRemoval, tickMessages, UNDO_WINDOW_MS, type TimedMessage } from "./message-stack.mjs";
import { BottomMessages, type BottomMessage } from "./bottom-message";
import "./wide-layout.css";
type Page = "start" | "settings" | "plan" | "spend" | "home" | "report" | "books" | "activity" | "profile" | "carryover" | "statement";
type ToastKind = "success" | "error" | "info";
type UndoItem = TimedMessage & { expense: Expense; index: number };
const pages: { id: Page; label: string; short: string; icon: string }[] = [
  { id: "home", label: "Your board", short: "Board", icon: "flow" },
  { id: "spend", label: "Entries", short: "Entries", icon: "plan" },
  { id: "books", label: "Your books", short: "Books", icon: "book" },
  { id: "activity", label: "Activity", short: "Activity", icon: "activity" },
];
function BrandMark({ size = 28 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V9a5 5 0 0 1 10 0v1M5 13h12M11 21V8a4 4 0 0 1 8 0"/></svg>;
}
function Icon({ name, size = 22 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    book: <path d="M3 4h6a3 3 0 0 1 3 3v14a5 5 0 0 0-5-2H3ZM12 7a3 3 0 0 1 3-3h6v15h-4a5 5 0 0 0-5 2" />,
    home: (
      <>
        <path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7" />
      </>
    ),
    plan: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6" />,
    plus: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8m-4-4h8" />
      </>
    ),
    share: (
      <>
        <path d="M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      </>
    ),
    arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
    check: <path d="m5 12 4 4L19 6" />,
    error: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6m0 3h.01" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7h.01M12 11v6" />
      </>
    ),
    leaf: (
      <>
        <path d="M19 3C8 2 2 9 6 16s15 3 13-13Z" />
        <path d="M4 21 15 8" />
      </>
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" />
      </>
    ),
    person: (
      <>
        <circle cx="12" cy="7" r="4" />
        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
      </>
    ),
    close: <path d="m6 6 12 12M6 18 18 6" />,
    flow: <path d="M3 3h8v10H3ZM15 3h6v6h-6ZM3 17h8v4H3ZM15 13h6v8h-6Z" />,
    download: (
      <>
        <path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.plan}
    </svg>
  );
}
function CategoryInput({
  defaultValue = "",
  onCommit,
  ...props
}: Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "onKeyDown"
> & { onCommit: (value: string) => void }) {
  // Keep drafts local. Reset on commit even if normalization leaves the saved
  // value unchanged and the caller's saved-value key does not remount the input.
  const [draft, setDraft] = useState(defaultValue);
  return (
    <input
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={(event) => {
        onCommit(event.currentTarget.value);
        setDraft(defaultValue);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
export default function BudgetApp() {
  useEffect(() => watchNativeKeyboard(registerNativeShare), []);
  const book = useBook();
  const [activePage, setPage] = useState<Page | null>(null);
  const [toast, setToast] = useState<{text: string; kind: ToastKind} | null>(null);
  return <ProjectWorkspace key={`${book.budget.id}:${periodId(book.budget)}:${book.budget.startDate}:${book.budget.endDate}`} book={book} activePage={activePage} setPage={setPage} toast={toast} setToast={setToast} />;
}
function ProjectWorkspace({book, activePage, setPage, toast, setToast}: {
  book: ReturnType<typeof useBook>;
  activePage: Page | null;
  setPage: (page: Page | null) => void;
  toast: {text: string; kind: ToastKind} | null;
  setToast: (toast: {text: string; kind: ToastKind} | null) => void;
}) {
  const { budget, library, libraryAction, restoreBooks, setBudget: saveBudget, removeExample, status, legacy, recovery } = book;
  function setBudget(next: SetStateAction<Budget>) {
    return saveBudget(next, budget.id,periodId(budget));
  }
  const [setupBookId, setSetupBookId] = useState<string | null>(null);
  const [membersBookId, setMembersBookId] = useState<string | null>(null);
  const [addingEntry, setAddingEntry] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ key: number; categoryId: string | null } | null>(null);
  const [spendPulse, setSpendPulse] = useState<SpendPulse>(null);
  const [spendUndo, setSpendUndo] = useState<{ id: string; left: number; budgetSet: boolean } | null>(null);
  const boardScroll = useRef(0);
  const page = activePage ?? (budget.created ? "home" : "start");
  const navigationPage=page==='carryover'?'home':page==='statement'?'spend':page==='report'?'books':page;
  async function download(content: string, name: string, type = "text/markdown") {
    try {
      await saveFile(content, name, type);
      return true;
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        notify("Could not export this file. Please try again.", "error");
      }
      return false;
    }
  }
  const [aiPack, setAiPack] = useState<string | null>(null);
  const storageError = status === "error";
  const [newCategory, setNewCategory] = useState("");
  const [draft, setDraft] = useState({
    payee: "",
    description: "",
    amount: "",
    categoryId: "",
    status: "paid",
    date: budget.startDate && localDate()<budget.startDate?budget.startDate:budget.endDate && localDate()>budget.endDate?budget.endDate:localDate(),
    notes: "",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft>(emptyReceiptDraft);
  const newReceiptDraft = useRef<ReceiptDraft>(emptyReceiptDraft());
  const receiptBaseline = useRef('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [receiptSaveError, setReceiptSaveError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [categoryManual,setCategoryManual]=useState(false);
  const newCategoryManual=useRef(false);
  const [learnPayee,setLearnPayee]=useState<LearnPayee|null>(null);
  const quietPayees=useRef(new Set<string>());
  const suggestion=!categoryManual&&!editingId?suggestCategory(budget,draft.payee):null;
  const draftCategory=suggestion?.categoryId||draft.categoryId||budget.categories[0]?.id||'';
  const bookName=library.books.find(b=>b.projects.some(p=>p.id===budget.id))?.name??'Example book';
  const [entryFilter, setEntryFilter] = useState("all");
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formAlert, setFormAlert] = useState("");
  const [removal, setRemoval] = useState<{ undos: UndoItem[]; notes: TimedMessage[] }>({ undos: [], notes: [] });
  const [messagesHeld, setMessagesHeld] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const slotStamp = useRef({ spend: 0, removal: 0, toast: 0 });
  const spendRemaining = useRef(8000);
  const messageStamp = useRef(0);
  const messageBank = useRef(0);
  const toastRemaining = useRef(4500);
  const toastTicket = useRef(0);
  const [repeatDraft,setRepeatDraft]=useState<RepeatOptions>({frequency:'none',endDate:'',scope:'this'});
  const [confirmStop,setConfirmStop]=useState(false);
  const newRepeatDraft=useRef(repeatDraft);
  const editingExpense=budget.expenses.find(e=>e.id===editingId);
  const editingRule=budget.repeatRules?.find(r=>r.id===editingExpense?.repeatId);
  const stopHeading=useRef<HTMLHeadingElement>(null);
  const stopTrigger=useRef<HTMLButtonElement>(null);
  const newEntryDraft = useRef(draft);
  const spendingForm = useRef<HTMLFormElement>(null);
  const entryNotice = useRef<HTMLDivElement>(null);
  const editingTrigger = useRef<HTMLButtonElement | null>(null);
  const entriesHeading = useRef<HTMLHeadingElement>(null);
  const removalHeading = useRef<HTMLHeadingElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const visibleEntries = [...budget.expenses].reverse().filter((e) => entryFilter === "all" || e.status === entryFilter);
  const t = totals(budget);
  function clearField(name: string) {
    setFormAlert("");
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }
  function bankMessageTime() {
    if (!messageStamp.current) return;
    messageBank.current += Date.now() - messageStamp.current;
    messageStamp.current = 0;
  }
  function placeFocus(target: HTMLElement | null) {
    target?.focus({ preventScroll: true });
  }
  function focusAfterMessage() {
    placeFocus(entriesHeading.current ?? titleRef.current);
  }
  useEffect(() => {
    if (messagesHeld) return;
    if (messageBank.current > 0) {
      const elapsed = messageBank.current;
      messageBank.current = 0;
      setRemoval((current) => tickMessages(current, elapsed));
      return;
    }
    const pending = [...removal.undos, ...removal.notes];
    if (!pending.length) return;
    const wait = Math.min(...pending.map((item) => item.remaining));
    messageStamp.current = Date.now();
    const id = window.setTimeout(() => {
      const elapsed = Date.now() - messageStamp.current;
      messageStamp.current = 0;
      const inside = messagesRef.current?.contains(document.activeElement) ?? false;
      setRemoval((current) => tickMessages(current, elapsed));
      if (inside) (entriesHeading.current ?? titleRef.current)?.focus({ preventScroll: true });
    }, wait);
    return () => {
      window.clearTimeout(id);
      bankMessageTime();
    };
  }, [messagesHeld, removal]);
  const origin=carryoverStatus(budget),sourcePeriod=previousBudgetPeriod(budget);
  const allocated = budget.categories.reduce((s, c) => s + c.amount, 0);
  const unassigned = round(budget.total - allocated);
  const notify = (text: string, kind: ToastKind = "success") => {
    toastTicket.current += 1;
    toastRemaining.current = 4500;
    slotStamp.current.toast = Date.now();
    setToast({ text, kind });
  };
  function announceSaved(saved: boolean, success: string, unsaved: string) {
    if (saved) notify(success);
    else if (!readBookSnapshot().errorKind) notify(unsaved, "error");
  }
  useEffect(() => {
    if (!toast || toast.kind === "error") return;
    const ticket = toastTicket.current;
    const stacked = page !== "spend" && page !== "start";
    if (messagesHeld && stacked) return;
    const delay = stacked ? toastRemaining.current : 4500;
    const started = Date.now();
    const id = setTimeout(() => setToast(null), delay);
    return () => {
      clearTimeout(id);
      if (stacked && ticket === toastTicket.current) toastRemaining.current = Math.max(0, delay - (Date.now() - started));
    };
  }, [toast, setToast, messagesHeld, page]);
  useEffect(()=>{
    if(page==='spend'&&toast?.kind==='error'){
      entryNotice.current?.focus({preventScroll:true});
      entryNotice.current?.scrollIntoView({block:'center'});
    }
  },[page,toast]);
  const spendShown = spendUndo !== null && slotStamp.current.spend >= slotStamp.current.removal && slotStamp.current.spend >= slotStamp.current.toast;
  useEffect(() => {
    if (!spendUndo || messagesHeld) return;
    const started = performance.now();
    const id = window.setTimeout(() => {
      const inside = spendShown && (messagesRef.current?.contains(document.activeElement) ?? false);
      setSpendUndo(null);
      if (inside) (entriesHeading.current ?? titleRef.current)?.focus({ preventScroll: true });
    }, spendRemaining.current);
    return () => {
      spendRemaining.current = Math.max(0, spendRemaining.current - (performance.now() - started));
      window.clearTimeout(id);
    };
  }, [spendUndo, messagesHeld, spendShown]);
  useEffect(() => {
    if (!spendPulse) return;
    const id = setTimeout(() => setSpendPulse(null), 4500);
    return () => clearTimeout(id);
  }, [spendPulse]);
  function change(next: Budget, action: string) {
    return setBudget({
      ...next,
      events: [...next.events, { text: action, at: new Date().toISOString() }],
    });
  }
  function go(next: Page, showMembers: string | null = null) {
    if (next !== "spend" && editingId) closeExpense(false);
    if (next !== "spend" && next !== "statement") setAddingEntry(false);
    if (page === "home") boardScroll.current = window.scrollY;
    if (next === "books") setMembersBookId(showMembers);
    setPage(next);
    window.scrollTo({ top: 0 });
    setTimeout(() => {
      const heading = titleRef.current ?? document.querySelector<HTMLElement>("#main h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({preventScroll:true});
      if (next === "home") window.scrollTo({top: boardScroll.current});
    }, 0);
  }
  function openExpense(expense: Expense, trigger?: HTMLButtonElement) {
    if (editingId === expense.id) {
      spendingForm.current?.scrollIntoView({ block: "start" });
      spendingForm.current?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (editingId && !window.confirm("Switch entries and discard these unsaved edits?")) return;
    // Opening an entry is not consent to the pending learn offer.
    setLearnPayee(null);
    setAddingEntry(false);
    if (!editingId) {newEntryDraft.current = draft;newRepeatDraft.current=repeatDraft;newCategoryManual.current=categoryManual;newReceiptDraft.current=receiptDraft;}
    receiptBaseline.current = JSON.stringify(expense);
    setReceiptDraft({ids: [...(expense.receiptIds ?? [])], assets: []});
    setReceiptSaveError('');setPhotoBusy(false);
    editingTrigger.current = trigger ?? null;
    setEditingId(expense.id);
    setConfirmRemoval(false);
    setConfirmStop(false);
    setFieldErrors({});
    setFormAlert("");
    const rule=budget.repeatRules?.find(r=>r.id===expense.repeatId);
    setRepeatDraft({frequency:rule?.frequency??'none',endDate:repeatTiming(budget,expense)?.endDate??'',scope:'this'});
    setDraft({ ...expense, payee:expense.payee??'', amount: String(expense.amount), notes: expense.notes ?? "" });
    setCategoryManual(false);
    requestAnimationFrame(() => {
      spendingForm.current?.scrollIntoView({ block: "start" });
      spendingForm.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  function closeExpense(returnFocus = true) {
    setEditingId(null);
    setConfirmRemoval(false);
    setConfirmStop(false);
    setFieldErrors({});
    setFormAlert("");
    setRepeatDraft(newRepeatDraft.current);
    setDraft(newEntryDraft.current);
    setCategoryManual(newCategoryManual.current);
    setReceiptDraft(newReceiptDraft.current);setReceiptSaveError('');setPhotoBusy(false);
    if (returnFocus) requestAnimationFrame(() => {
      const target = editingTrigger.current?.isConnected ? editingTrigger.current : entriesHeading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    });
  }
  function openQuickAdd(categoryId?: string) {
    if (!budget.created) return;
    setQuickAdd((current) => ({ key: (current?.key ?? 0) + 1, categoryId: categoryId || null }));
  }
  function commitQuickAdd(input: QuickAddInput) {
    let next: Budget;
    const id = crypto.randomUUID();
    try {
      next = applyQuickAdd(budget, { ...input, id, date: quickAddDate(budget) });
    } catch (error) {
      return error instanceof Error ? error.message : "Could not save this spend.";
    }
    const delta = leftToSpendDelta(budget, next);
    const saved = setBudget(next);
    setQuickAdd(null);
    setSpendPulse({ delta, left: totals(next).left, token: Date.now() });
    slotStamp.current.spend = Date.now();
    spendRemaining.current = 8000;
    setSpendUndo({ id, left: totals(next).left, budgetSet: next.budgetSet !== false });
    if (!saved) notify("Saved on this page only. Download a book backup before leaving.", "error");
    return null;
  }
  function undoSpend() {
    if (!spendUndo) return;
    const next = undoQuickAdd(budget, spendUndo.id);
    setBudget(next);
    setSpendPulse({ delta: leftToSpendDelta(budget, next), left: totals(next).left, token: Date.now() });
    setSpendUndo(null);
  }
  function openNewEntry() {
    if (editingId && !window.confirm("Add a new entry and discard these unsaved edits?")) return;
    if (editingId) closeExpense(false);
    setLearnPayee(null);
    setFieldErrors({});
    setFormAlert("");
    setAddingEntry(true);
    requestAnimationFrame(() => {
      spendingForm.current?.scrollIntoView({ block: "start" });
      spendingForm.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  function pushUndo(expense: Expense, index: number) {
    bankMessageTime();
    const elapsed = messageBank.current;
    messageBank.current = 0;
    const item: UndoItem = {
      id: crypto.randomUUID(),
      label: expense.description,
      remaining: UNDO_WINDOW_MS,
      expense,
      index,
    };
    slotStamp.current.removal = Date.now();
    setRemoval((current) => pushRemoval(elapsed ? tickMessages(current, elapsed) : current, item));
  }
  function dismissRemoval(id: string) {
    const inside = messagesRef.current?.contains(document.activeElement) ?? false;
    if (inside) focusAfterMessage();
    setRemoval((current) => ({
      undos: current.undos.filter((item) => item.id !== id),
      notes: current.notes.filter((item) => item.id !== id),
    }));
  }
  function deleteExpense() {
    if (!editingId) return;
    if (book.blocked) return;
    const index = budget.expenses.findIndex((entry) => entry.id === editingId);
    const expense = budget.expenses[index];
    if (!expense) return;
    const snapshot = structuredClone(expense);
    setBudget((b) => removeExpense(b, editingId));
    placeFocus(entriesHeading.current);
    closeExpense(false);
    pushUndo(snapshot, Math.max(0, index));
  }
  function undoRemove(id: string) {
    const item = removal.undos.find((entry) => entry.id === id);
    if (!item) return;
    try {
      setBudget((b) => restoreRemovedExpense(b, item.expense, item.index));
      setRemoval((current) => ({
        undos: current.undos.filter((entry) => entry.id !== id),
        notes: [...current.notes, {
          id: `${id}:back`,
          text: `${item.expense.description} is back in the book.`,
          remaining: 4000,
        }].slice(-2),
      }));
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const button = document.querySelector<HTMLButtonElement>(`[data-entry-id="${CSS.escape(item.expense.id)}"]`);
          placeFocus(button ?? entriesHeading.current ?? titleRef.current);
        });
      });
    } catch (error) {
      if (!readBookSnapshot().errorKind) notify(error instanceof Error ? error.message : "Couldn’t bring that entry back.", "error");
    }
  }
  function updateCategory(id: string, patch: Partial<Category>) {
    setBudget((b) => editCategory(b, id, patch));
  }
  function create(
    details: Pick<Budget, "name" | "total" | "profile" | "period" | "startDate" | "endDate">,
  ) {
    const saved = setBudget(editBudgetDetails(budget, details));
    announceSaved(Boolean(saved), "Budget details saved. Your board is ready.", "Budget details are not saved. Download a book backup before leaving.");
    go("home");
  }
  async function restore(file: File | undefined) {
    if (!file) return;
    try {
      const full = !file.name.toLowerCase().endsWith('.md');
      if (file.size > (full ? 250_000_000 : 5_000_000))
        throw new Error(full ? 'Choose a full backup smaller than 250 MB.' : 'Choose a Markdown backup smaller than 5 MB.');
      if (recovery && !window.confirm("Add these books to a recovered library? Download the saved copy first. The unreadable original will also be retained on this device.")) return;
      const text = await file.text();
      const archive = full ? await parseReceiptBackup(text) : null;
      const saved = archive ? await book.restoreReceiptBooks(archive.markdown, archive.assets) : restoreBooks(text);
      go("books");
      announceSaved(
        Boolean(saved),
        `Backup added as new books. Your other projects are unchanged.${!full ? ' Markdown does not include photo files.' : ''}`,
        "Backup is not saved. Keep this page open and download all books.",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not open this backup.",
        "error",
      );
    }
  }
  const markdownBackupAll = () => download(serializeLibrary(library), 'fenu-library.md');
  async function fullBackup(all = false, project = budget, scope?: LocalBook) {
    if (backupBusy) return;
    setBackupBusy(true);setBackupError('');
    try {
      const selected = all ? library : {
        profile: library.profile,
        activeProjectId: project.sample ? "example-backup" : project.id,
        books: [{ ...(scope ?? currentBook ?? { id: "example-book", name: bookName }),
          projects: [{ ...project, sample: false, ...(project.sample ? { id: "example-backup" } : {}) }] }],
      };
      const content = await createReceiptBackup(selected, readReceipt);
      await download(content, all ? 'fenu-all-books.fenu' : 'fenu-project.fenu', 'application/json');
    } catch (error) {setBackupError(error instanceof Error ? error.message : 'Could not prepare this backup. Try again.');}
    finally {setBackupBusy(false);}
  }
  const backup = () => {void fullBackup();};
  const backupAll = () => {void fullBackup(true);};
  function newBook(bookId: string | null = null) {
    setSetupBookId(bookId);
    go("start");
  }
  function selectProject(projectId: string, nextPage: Page = "home") {
    const saved = libraryAction({ type: "select", id: projectId });
    setEditingId(null);
    setDraft({payee:"",description: "", amount: "", categoryId: "", status: "paid", date: localDate(), notes: ""});
    setCategoryManual(false);setLearnPayee(null);
    go(nextPage);
    if (!saved && !readBookSnapshot().errorKind) notify("Project is open on this page only. Download all books before leaving.", "error");
  }
  async function addExpense(e: FormEvent) {
    e.preventDefault();
    if (savingReceipt || photoBusy) return;
    const repeatEndVisible = !(editingRule && repeatDraft.scope !== "future");
    const errors = entryFieldErrors({
      description: draft.description,
      amount: draft.amount,
      categoryId: draftCategory,
      date: draft.date,
      repeatFrequency: repeatDraft.frequency,
      repeatEndDate: repeatDraft.endDate,
    }, { hasCategory: budget.categories.length > 0, repeatEndVisible });
    setFieldErrors(errors);
    const firstInvalid = firstInvalidEntryField(errors);
    if (firstInvalid) {
      const summary = ["description", "amount", "categoryId", "date", "repeatEnd"]
        .map((key) => errors[key]).filter(Boolean).join(" ");
      setFormAlert((current) => current.endsWith("\u2060") ? summary : `${summary}\u2060`);
      spendingForm.current?.querySelector<HTMLElement>(`[data-field="${firstInvalid}"]`)?.focus();
      return;
    }
    setFormAlert("");
    setReceiptSaveError('');
    const amount = round(draft.amount);
    if (!(amount > 0)) return;
    if (!draft.description.trim()) {
      notify("Give this entry a description.");
      return;
    }
    const categoryId = budget.categories.some((c) => c.id === draftCategory)
      ? draftCategory
      : budget.categories[0]?.id;
    if (!categoryId) return;
    if(editingId&&!editingExpense){closeExpense();notify('This entry is no longer available. Choose another entry.','error');return;}
    const expense: Expense = {
      ...editingExpense,
      ...draft,
      categoryId,
      payee:draft.payee.trim(),
      status: draft.status as Expense["status"],
      amount,
      id: editingId??crypto.randomUUID(),
      history: editingExpense?.history??[draft.status],
    };
    let saved;
    const photoChanges = receiptDraft.assets.length > 0 || JSON.stringify(receiptDraft.ids) !== JSON.stringify(editingExpense?.receiptIds ?? []);
    try {
      if (photoChanges) {
        setSavingReceipt(true);
        const assets = await receiptAssetsForSave(budget, expense.id, receiptDraft.ids, receiptDraft.assets.map(a => ({...a, meta: {...a.meta, entryId: expense.id}})));
        const baseline = receiptBaseline.current;
        saved = await book.saveReceiptEntry(b => {
          if (editingId && JSON.stringify(b.expenses.find(e => e.id === editingId)) !== baseline) throw new Error('This entry changed while you were editing. Cancel and reopen it before attaching photos. Your draft is still here.');
          return setEntryReceipts(saveRepeatingEntry(b, expense, {...repeatDraft, startDate: draft.date}), expense.id, receiptDraft.ids, assets.map(a => a.meta));
        }, assets, budget.id, periodId(budget));
      } else saved=setBudget(b=>saveRepeatingEntry(b,expense,{...repeatDraft,startDate:draft.date}));
    }
    catch(error){const message=error instanceof Error?error.message:'Could not save this entry. Your draft is still here.';setReceiptSaveError(message);notify(message,'error');return;}
    finally {setSavingReceipt(false);}
    let dismissed=quietPayees.current.has(normalizePayee(expense.payee));
    try {dismissed ||= isPayeeOfferDismissed(sessionStorage,budget,expense.payee??'');} catch {/* Keep the in-page dismissal if session storage is unavailable. */}
    setLearnPayee(saved&&!dismissed&&shouldOfferRule(budget,expense,categoryManual)?{payee:expense.payee!,categoryId,description:expense.description,amount,date:expense.date,status:expense.status}:null);
    if(editingId)closeExpense();
    else {setDraft({...draft,payee:'',description:'',amount:'',notes:'',categoryId:''});setRepeatDraft({frequency:'none',endDate:'',scope:'this'});setReceiptDraft(emptyReceiptDraft());}
    setCategoryManual(editingId?newCategoryManual.current:false);
    announceSaved(
      Boolean(saved),
      `${expense.description} saved as ${expense.status}.${repeatDraft.frequency!=='none'?' Future repeats start Planned.':''}`,
      `${expense.description} added on this page only. Download a book backup before leaving.`,
    );
  }
  async function share() {
    const text = reportText(budget, library.profile.plan);
    try {
      if (await shareReport(budget.name, text)) {
        notify("Report shared.");
      } else if (navigator.share) {
        await navigator.share({ title: budget.name, text });
        notify("Report shared.");
      } else {
        await navigator.clipboard.writeText(text);
        notify("Report copied. Paste it into a message or email.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        if (await download(text, "budget-report.md")) {
          notify("Your report export is ready instead.");
        }
      }
    }
  }
  const periodControls = (budget.created&&['home','spend','plan','settings','report'].includes(page)&&<PeriodSwitcher budget={budget} onSettings={()=>go('settings')} onStart={()=>go('carryover')} onOpen={(id,dates)=>{
      if((editingId||draft.description.trim()||draft.amount||draft.notes.trim()||receiptDraft.ids.length||receiptDraft.assets.length||photoBusy||savingReceipt)&&!window.confirm('Switch periods and discard these unsaved edits?'))return false;
      try {const saved=setBudget(b=>openPeriod(b,id,dates));if(!saved&&!readBookSnapshot().errorKind)notify('This period is open on this page only. Download all books before leaving.','error');return true;}
      catch(error){notify(error instanceof Error?error.message:'Could not open this period.','error');return false;}
    }}/>);
  const header = (title: string, subtitle: string, action?: ReactNode) => (
    <><header className="page-heading">
      <div>
        <h1 tabIndex={-1} ref={titleRef}>
          {title}
        </h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </header>{periodControls}</>
  );
  const needsBudget = !budget.created && !["start", "books", "activity", "profile"].includes(page);
  const currentBook = library.books.find(book => book.projects.some(project => project.id === budget.id));
  const plan = library.profile.plan ?? "Free";
  const reportCustom = page === "report" ? reportCustomization(budget, plan) : [];
  const setupNotice = toast && page === "start" && (
    <div
      className={`toast toast-${toast.kind} setup-toast`}
      role={toast.kind === "error" ? "alert" : "status"}
    >
      {toast.kind==="info"?<Icon name="info" size={18}/>:<SignalIcon kind={toast.kind==="success"?"confirmed":"error"} size={18}/>}
      {toast.text}
      <button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast(null)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
  function dismissToast() {
    const inside = messagesRef.current?.contains(document.activeElement) ?? false;
    if (inside) focusAfterMessage();
    setToast(null);
  }
  const bottomMessages: BottomMessage[] = [];
  const slot = slotStamp.current;
  const candidates: { at: number; rank: number; message: BottomMessage }[] = [];
  if (toast && page !== "spend" && page !== "start") {
    candidates.push({
      at: slot.toast,
      rank: 0,
      message: {
        id: "app-toast",
        text: toast.text,
        tone: toast.kind,
        icon: toast.kind === "info" ? <Icon name="info" size={18} /> : <SignalIcon kind={toast.kind === "success" ? "confirmed" : "error"} size={18} />,
        dismissLabel: "Dismiss notification",
        onDismiss: dismissToast,
      },
    });
  }
  const note = removal.notes.at(-1);
  if (note) {
    candidates.push({
      at: slot.removal,
      rank: 1,
      message: { id: note.id, text: note.text ?? "", onDismiss: () => dismissRemoval(note.id) },
    });
  }
  const undo = removal.undos.at(-1);
  if (undo) {
    candidates.push({
      at: slot.removal,
      rank: 2,
      message: {
        id: undo.id,
        text: `${undo.expense.description} is out of the book. Totals are up to date.`,
        action: { label: "Undo", onClick: () => undoRemove(undo.id) },
        onDismiss: () => dismissRemoval(undo.id),
      },
    });
  }
  if (spendUndo) {
    const over = spendUndo.budgetSet && spendUndo.left < 0;
    candidates.push({
      at: slot.spend,
      rank: 3,
      message: {
        id: `spend-${spendUndo.id}`,
        text: !spendUndo.budgetSet ? "Saved as paid" : `${over ? "Over by" : "Left to spend"} ${money(Math.abs(spendUndo.left))}`,
        tone: "success",
        icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>,
        action: { label: "Undo", onClick: undoSpend },
      },
    });
  }
  candidates.sort((a, b) => b.at - a.at || b.rank - a.rank);
  if (candidates[0]) bottomMessages.push(candidates[0].message);
  function saveAccount(action: LibraryAction, success: string) {
    try {
      if (!libraryAction(action)) return readBookSnapshot().errorKind ? "" : "Could not save this change to this device.";
      notify(success);
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "Could not save this change.";
    }
  }
  function showAccountResult(message: string) {
    if (message) notify(message, "error");
  }
  async function exportProject(project: Budget, scope: Pick<LocalBook, "id" | "name">, format: "md" | "zip" | "xlsx") {
    const snapshot = folioSnapshot(project, scope, plan);
    if (format === "md") {
      if (await download(folioMarkdown(snapshot), `Fenu-${project.id}.md`)) notify("Export ready.");
      return;
    }
    try {
      await saveFile(format === "zip" ? folioTables(snapshot) : folioWorkbook(snapshot),
        `Fenu-${project.id}.${format}`, format === "zip" ? "application/zip" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      notify("Export ready.");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) notify("Could not export this project. Please try again.", "error");
    }
  }
  const launchSpend = () => budget.created ? <button type="button" className="quick-add-launch" onClick={() => openQuickAdd()}><Icon name="plus" size={26} /><span className="sr-only">Add a spend</span></button> : null;
  const desktopNav = (p: (typeof pages)[number]) => (
    <button key={p.id} className={navigationPage === p.id ? "nav-item active" : "nav-item"} aria-current={navigationPage === p.id ? "page" : undefined} onClick={() => go(p.id)}>
      <Icon name={p.icon} /><span>{p.short}</span>
    </button>
  );
  const phoneNav = (p: (typeof pages)[number]) => (
    <button key={p.id} aria-current={navigationPage === p.id ? "page" : undefined} className={navigationPage === p.id ? "active" : ""} onClick={() => go(p.id)}>
      <Icon name={p.icon} /><span>{p.short}</span>
    </button>
  );
  return (
    <SpendPulseProvider pulse={spendPulse}>
    <div className={`app-shell project-app-shell${page === "home" ? " board-page" : ""}`} inert={status === "loading" ? true : undefined}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="product-topbar">
        <button
          className="brand"
          onClick={() => go(budget.created ? "home" : "start")}
        >
          <BrandMark size={28} />
          <span>fenu</span>
        </button>
        <nav aria-label="Main navigation">
          {pages.slice(0, 2).map(desktopNav)}
          {launchSpend()}
          {pages.slice(2).map(desktopNav)}
        </nav>
        <div className="account-control">
          <span>{plan}</span>
          <button className="account-avatar" aria-label="Open your profile" aria-current={page === "profile" ? "page" : undefined}
            onClick={() => go("profile")}>{initials(library.profile.name)}</button>
        </div>
      </header>
      <div className="main-column">
        {status === "loading" && <p role="status" className="opening-book">Opening book…</p>}
        <main id="main" tabIndex={-1}>
          {budget.sample && (
            <div className="sample-banner">
              <span>
                Example data, not your budget.
              </span>
              <button
                aria-label="Remove example"
                onClick={() => {
                  try {
                    const personal = removeExample();
                    go(personal.created ? "home" : "start");
                    notify(
                      "Example removed. Your own budget is right where you left it.",
                    );
                  } catch {
                    notify(
                      "Could not open your own book. Keep the saved copy before restoring a backup.",
                      "error",
                    );
                  }
                }}
              >
                Remove <span className="example-remove-full">example</span> <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {(storageError || backupError) && (
            <div className="error page-alert" role="alert">
              {storageError && <p>{friendlyStorageError(book.errorKind)}</p>}
              {backupError && <p>{backupError}</p>}
              <button className="text-button" onClick={backup}>
                Download current book
              </button>
              <button className="text-button" onClick={backupAll}>Download all books</button>
              {recovery && (
                <button
                  className="text-button"
                  onClick={() =>
                    download(
                      recovery,
                      "fenu-saved-copy.json",
                      "application/json",
                    )
                  }
                >
                  Download saved copy
                </button>
              )}
            </div>
          )}
          {legacy && ["start", "books", "profile"].includes(page) && <div className="legacy-notice"><p>Your earlier Function Budget Studio data stays unchanged on this device.</p><button className="secondary" onClick={() => download(legacy,"fenu-legacy-copy.json","application/json")}>Download earlier data</button></div>}
          {page === "start" && setupNotice}
          {needsBudget ? (
            <>
              {header(
                "A fresh start, just for you.",
                "Create your budget first. Everything else follows from there.",
              )}
              <button className="primary" onClick={() => go("start")}>
                Start my budget <Icon name="arrow" />
              </button>
            </>
          ) : (
            <>
              {page === "start" && <BookSetup key={setupBookId || "new-book"} book={library.books.find(book => book.id === setupBookId)} actor={library.profile.name} onCancel={() => go("books")} onExample={() => { setBudget(exampleBudget()); go("home"); }} onCreate={(name, project) => {
                const saved = libraryAction(setupBookId ? {type:"project",bookId:setupBookId,project} : {type:"book",name,project});
                setDraft({payee:"",description:"",amount:"",categoryId:"",status:"paid",date:localDate(),notes:""});
                setCategoryManual(false);setLearnPayee(null);
                go("home");
                announceSaved(Boolean(saved), "Your project is ready. Welcome to your board.", "Project created on this page only. Download all books before leaving.");
              }} />}
              {page === "books" && <BooksPage loading={status === "loading"} library={library} currentBookId={membersBookId} onNewBook={() => newBook()} onNewProject={id => newBook(id)} onOpen={selectProject}
                onRestore={restore} onBackup={backupAll} onMarkdown={markdownBackupAll} backupBusy={backupBusy}
                onAddMember={(bookId, name, role) => saveAccount({ type: "member", bookId, name, role }, "Member added.")}
                onExport={exportProject} onReport={id => selectProject(id, "report")} onProjectBackup={(project, scope) => void fullBackup(false, project, scope)} />}
              {page === "activity" && <ActivityPage loading={status === "loading"} library={library} currentBook={currentBook} />}
              {page === "profile" && <ProfilePage loading={status === "loading"} library={library} currentBook={currentBook}
                onName={name => showAccountResult(saveAccount({ type: "profile", name }, "Local profile saved."))}
                onPlan={plan => showAccountResult(saveAccount({ type: "plan", plan }, `${plan} plan selected.`))}
                onCustomize={(projectId, values) => saveAccount({ type: "customize", projectId, values }, "Codes and colors saved.")}
                onMembers={bookId => go("books", bookId)} />}
              {page === 'carryover' && <>{header(budget.budgetSet===false?`Start from ${sourcePeriod?budgetMonth(sourcePeriod).replace(/ \d{4}$/,''):'previous month'}`:'Review carryover',`${budget.name} · ${budgetMonth(budget)} · USD`,<button className="outline-button" onClick={()=>go('home')}>Back to board</button>)}<BudgetStartReview budget={budget} onCancel={()=>go('home')} onConfirm={proposal=>{
                try {const saved=setBudget(b=>confirmBudgetStart(b,proposal));go('home');announceSaved(Boolean(saved),'Budget approved. Your board is ready.','Approved on this page only. Download all books before leaving.');return null;}
                catch(error){return error instanceof Error?error.message:'Could not approve this budget.';}
              }}/></>}
              {page === "settings" && (
                <>
                  {header(
                    "Budget settings",
                    `${budget.name} · Approved limit and budget dates`,
                  )}
                  {legacy && (
                    <div className="legacy-notice">
                      <p>
                        Your earlier Function Budget Studio data is still on
                        this device. It stays unchanged while you start your new
                        book.
                      </p>
                      <button
                        className="text-button"
                        onClick={() =>
                          download(
                            legacy,
                            "fenu-earlier-data.json",
                            "application/json",
                          )
                        }
                      >
                        Download earlier data <Icon name="download" size={16} />
                      </button>
                    </div>
                  )}
                  <div className="start-grid">
                    <BudgetForm
                      key={budget.id}
                      initialBudget={budget}
                      onSave={create}
                    />
                    <aside className="start-aside">
                      <h2>Category allocations</h2>
                      <p>Allocate this project’s approved limit without creating a second budget.</p>
                      <button className="secondary" onClick={()=>go("plan")}>Edit category allocations</button>
                      {sourcePeriod&&<div className="carryover-actions"><button className="outline-button" onClick={()=>go('carryover')}>{budget.budgetSet===false?'Start from previous month':'Review carryover'}</button></div>}
                      {origin&&<p className="carryover-origin">{origin.changed?`${budgetMonth(origin.source)} changed — review carryover. Approved amounts stay unchanged.`:`Includes ${money(origin.amount)} carryover from ${budgetMonth(origin.source)}. This is a budget adjustment, not income or spending.`}</p>}
                      {budget.notes && <details className="book-backup"><summary>Earlier project notes</summary><p>Preserved from your existing book. Copy relevant details into an entry’s note; nothing has been assigned or removed automatically.</p><div className="markdown-preview">{renderMarkdownDocument(budget.notes)}</div></details>}
                    </aside>
                  </div>
                </>
              )}
              {page === "plan" && (
                <>
                  {header(
                    "Category allocations",
                    "Divide the approved budget across categories. Planned spending is entered in Entries.",
                  )}
                  <div className="content-grid">
                    <section className="paper plan-paper">
                      <div className="section-heading">
                        <h2>Your categories</h2>
                        <span>{budget.period}</span>
                      </div>
                      <div className="plan-col-head">
                        <span>What’s it for?</span>
                        <span>Allocation</span>
                      </div>
                      {budget.categories.map((c, i) => (
                        <div className="category-editor" key={c.id}>
                          <div className="category-main">
                            <span className="category-symbol">
                              <Icon
                                name={
                                  i === 0 ? "home" : i === 3 ? "leaf" : "plan"
                                }
                                size={22}
                              />
                            </span>
                            <label
                              className="category-name"
                              htmlFor={`category-name-${c.id}`}
                            >
                              <span className="sr-only">
                                Category name {i + 1}
                              </span>
                              <CategoryInput
                                id={`category-name-${c.id}`}
                                key={c.name}
                                required
                                maxLength={50}
                                aria-label={`Category name ${i + 1}`}
                                defaultValue={c.name}
                                onCommit={(name) =>
                                  updateCategory(c.id, { name })
                                }
                              />
                            </label>
                            <label
                              className="amount-field"
                              htmlFor={`category-amount-${c.id}`}
                            >
                              <span>$</span>
                              <CategoryInput
                                id={`category-amount-${c.id}`}
                                key={c.amount}
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max="1000000000"
                                step="0.01"
                                aria-label={`${c.name} allocation`}
                                defaultValue={c.amount || ""}
                                placeholder="0"
                                onCommit={(value) =>
                                  updateCategory(c.id, {
                                    amount: Math.max(0, round(value)),
                                  })
                                }
                              />
                            </label>
                            <button
                              className="icon-button"
                              aria-label={`Remove ${c.name}`}
                              disabled={budget.expenses.some(
                                (e) => e.categoryId === c.id,
                              )}
                              title={
                                budget.expenses.some(
                                  (e) => e.categoryId === c.id,
                                )
                                  ? "This category has spending and cannot be removed."
                                  : "Remove category"
                              }
                              onClick={() =>
                                change({
                                  ...budget,
                                  categories: budget.categories.filter(
                                    (item) => item.id !== c.id,
                                  ),
                                }, `Removed category ${c.name} · ${money(c.amount)} planned`)
                              }
                            >
                              <Icon name="close" size={17} />
                            </button>
                          </div>
                          <details className="advanced">
                            <summary>Advanced</summary>
                            <div className="form-pair">
                              <label
                                className="field"
                                htmlFor={`category-owner-${c.id}`}
                              >
                                Owner / vendor
                                <CategoryInput
                                  id={`category-owner-${c.id}`}
                                  key={c.owner}
                                  defaultValue={c.owner}
                                  onCommit={(owner) =>
                                    updateCategory(c.id, {
                                      owner,
                                    })
                                  }
                                  placeholder="Optional"
                                />
                              </label>
                              <label
                                className="field"
                                htmlFor={`category-code-${c.id}`}
                              >
                                Finance code
                                <CategoryInput
                                  id={`category-code-${c.id}`}
                                  key={c.glCode}
                                  defaultValue={c.glCode}
                                  onCommit={(glCode) =>
                                    updateCategory(c.id, {
                                      glCode,
                                    })
                                  }
                                  placeholder="e.g. 001230"
                                />
                              </label>
                            </div>
                            <p className="hint">
                              Use these optional details to make the category
                              easier to trace. Finance codes keep leading zeros.
                            </p>
                          </details>
                        </div>
                      ))}
                      <form
                        className="add-category"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newCategory.trim()) return;
                          change({
                            ...budget,
                            categories: [
                              ...budget.categories,
                              {
                                id: crypto.randomUUID(),
                                name: newCategory.trim(),
                                amount: 0,
                                owner: "",
                                glCode: "",
                              },
                            ],
                          }, `Added category ${newCategory.trim()}`);
                          setNewCategory("");
                        }}
                      >
                        <input
                          aria-label="New category name"
                          maxLength={50}
                          placeholder="A new category…"
                          value={newCategory}
                          onChange={(e) => setNewCategory(e.target.value)}
                        />
                        <button type="submit" className="text-button">
                          <Icon name="plus" size={19} />
                          Add category
                        </button>
                      </form>
                      <div className="plan-total">
                        <span>Total allocated</span>
                        <strong>{money(allocated)}</strong>
                      </div>
                      <button
                        className="primary"
                        onClick={() => {
                          const saved = change(budget, "Confirmed category plan");
                          announceSaved(Boolean(saved), "Your category plan is saved.", "Your plan is not saved. Download a book backup before leaving.");
                          go("home");
                        }}
                      >
                        Save allocations
                        <Icon name="check" size={19} />
                      </button>
                    </section>
                    <aside className="summary-aside">
                      <h2>Allocation summary</h2>
                      <p>Approved Budget</p>
                      <strong className="aside-total">
                        {budget.budgetSet===false?'Not set yet':money(budget.total)}
                      </strong>
                      <div className="budget-track">
                        <span
                          style={{
                            width: `${Math.min(100, (allocated / (budget.total || 1)) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="split-line">
                        <span>Allocated so far</span>
                        <strong>{money(allocated)}</strong>
                      </div>
                      <div
                        className={`split-line ${unassigned < 0 ? "negative" : ""}`}
                      >
                        <span>
                          {unassigned < 0
                            ? "Over your budget"
                            : "Still to give a home"}
                        </span>
                        <strong>{money(Math.abs(unassigned))}</strong>
                      </div>
                      <p className="aside-tip">
                        {unassigned < 0
                          ? "Your plan is higher than your total. Trim a category or update your budget before you spend."
                          : "You don’t have to plan it all. A little unassigned is a good cushion."}
                      </p>
                      <button
                        className="text-button"
                        onClick={() => go("settings")}
                      >
                        Edit total budget <Icon name="arrow" size={17} />
                      </button>
                    </aside>
                  </div>
                </>
              )}
              {page === 'statement' && <StatementImport key={budget.id+periodId(budget)} book={book} onClose={()=>go('spend')}/>}
              {page === "spend" && (
                <div className="entries-workspace">
                  {header(
                    "Entries",
                    `${budget.name} · Add, correct or change the stage of one entry.`,
                  )}
                  {toast&&<div ref={entryNotice} tabIndex={-1} className={`entries-notice entries-notice-${toast.kind}`} role={toast.kind==='error'?'alert':'status'}>{toast.kind==="info"?<Icon name="info" size={18}/>:<SignalIcon kind={toast.kind==="success"?"confirmed":"error"} size={18}/>}<span>{toast.text}</span><button className="icon-button" aria-label="Dismiss notification" onClick={()=>setToast(null)}><Icon name="close" size={16}/></button></div>}
                  <StatementImportHistory book={book}/>
                  <AutoSort budget={budget} bookName={bookName} offer={learnPayee} onDismiss={quiet=>{if(quiet&&learnPayee){quietPayees.current.add(normalizePayee(learnPayee.payee));try{dismissPayeeOffer(sessionStorage,budget,learnPayee.payee);}catch{/* Optional session-only preference. */}}setLearnPayee(null);requestAnimationFrame(()=>spendingForm.current?.querySelector('input')?.focus({preventScroll:true}));}} save={book.saveAutoSort} disabled={storageError} actions={<><button className="primary" onClick={openNewEntry}>Add entry</button><button className="secondary auto-sort-import" onClick={()=>go('statement')} disabled={storageError}>Import statement</button></>}>{offerContent=>(
                  <div className={`content-grid spend-grid${addingEntry || editingId || offerContent ? "" : " entries-list-only"}`}>
                    {offerContent || (addingEntry || editingId) && <form ref={spendingForm} className="paper spending-form" noValidate onSubmit={addExpense}>
                      <p id="entry-form-alert" className="sr-only" role="alert">{formAlert}</p>
                      <fieldset className="entry-edit-fields" disabled={savingReceipt}>
                      <div className="spending-form-heading">
                        <h2>{editingId ? "Edit entry" : "Add entry"}</h2>
                        <button type="button" className="text-button" onClick={() => {
                          if (editingId) closeExpense();
                          else { setAddingEntry(false); requestAnimationFrame(() => entriesHeading.current?.focus()); }
                        }}>Cancel</button>
                      </div>
                      {editingId && <p className="hint editing-hint">Correct this entry below. Your totals update when you save.</p>}
                      <label className="field">Payee (optional)<input maxLength={100} placeholder="e.g. Netflix" value={draft.payee} onChange={e=>setDraft({...draft,payee:e.target.value})}/></label>
                      <div className="field">
                        <label htmlFor="entry-description">What’s it for?</label>
                        <input
                          id="entry-description"
                          data-field="description"
                          maxLength={100}
                          placeholder="e.g. Weekly grocery shop"
                          aria-invalid={fieldErrors.description ? true : undefined}
                          aria-describedby="entry-description-error"
                          value={draft.description}
                          onChange={(e) => {
                            setDraft({ ...draft, description: e.target.value });
                            clearField("description");
                          }}
                        />
                        <span id="entry-description-error" className="field-error">{fieldErrors.description ?? ""}</span>
                      </div>
                      <div className="form-pair">
                        <div className="field">
                          <label htmlFor="entry-amount">Amount</label>
                          <span className="input-wrap">
                            <span aria-hidden="true">$</span>
                            <input
                              id="entry-amount"
                              data-field="amount"
                              aria-label="Spending amount"
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="0.00"
                              aria-invalid={fieldErrors.amount ? true : undefined}
                              aria-describedby="entry-amount-error"
                              value={draft.amount}
                              onChange={(e) => {
                                setDraft({ ...draft, amount: e.target.value });
                                clearField("amount");
                              }}
                            />
                            <small>USD</small>
                          </span>
                          <span id="entry-amount-error" className="field-error">{fieldErrors.amount ?? ""}</span>
                        </div>
                        <div className="field">
                          <label htmlFor="entry-category">Category</label>
                          <select
                            id="entry-category"
                            data-field="categoryId"
                            aria-invalid={fieldErrors.categoryId ? true : undefined}
                            aria-describedby="entry-category-error"
                            value={
                              draftCategory
                            }
                            onChange={(e) =>
                              {setDraft({ ...draft, categoryId: e.target.value });setCategoryManual(true);clearField("categoryId");}
                            }
                          >
                            {budget.categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <span id="entry-category-error" className="field-error">{fieldErrors.categoryId ?? ""}</span>
                        </div>
                      </div>
                      {suggestion&&<p className="auto-sort-suggestion" role="status">Suggested by your {suggestion.payee} rule. You can choose another category for this entry.</p>}
                      <fieldset className="status-field">
                        <legend>Where is it at?</legend>
                        {[
                          {
                            id: "planned",
                            title: "Planned",
                            desc: "Just an idea. No money committed.",
                          },
                          {
                            id: "committed",
                            title: "Committed",
                            desc: "Agreed or billed, but not paid yet.",
                          },
                          {
                            id: "paid",
                            title: "Paid",
                            desc: "Money has left your account.",
                          },
                        ].map((s) => (
                          <label
                            key={s.id}
                            className={
                              draft.status === s.id
                                ? "status-option selected"
                                : "status-option"
                            }
                          >
                            <input
                              type="radio"
                              name="status"
                              value={s.id}
                              checked={draft.status === s.id}
                              onChange={() =>
                                setDraft({ ...draft, status: s.id })
                              }
                            />
                            <span>
                              <strong>{s.title}</strong>
                              <small>{s.desc}</small>
                            </span>
                            {draft.status === s.id && (
                              <Icon name="check" size={19} />
                            )}
                          </label>
                        ))}
                      </fieldset>
                      <div className="field date-field">
                        <label htmlFor="entry-date">Date</label>
                        <input
                          id="entry-date"
                          data-field="date"
                          type="date"
                          aria-invalid={fieldErrors.date ? true : undefined}
                          aria-describedby="entry-date-error"
                          value={draft.date}
                          onChange={(e) => {
                            setDraft({ ...draft, date: e.target.value });
                            clearField("date");
                          }}
                        />
                        <span id="entry-date-error" className="field-error">{fieldErrors.date ?? ""}</span>
                      </div>
                      <label className="field">Entry note (Markdown)
                        <textarea maxLength={50000} rows={5} value={draft.notes} onChange={e=>setDraft({...draft, notes:e.target.value})} placeholder="Details, receipt reference or [[related entry]]" />
                      </label>
                      <ReceiptEditor key={editingId ?? 'new'} budget={budget} entryId={editingId ?? undefined} value={receiptDraft} onChange={value => {setReceiptDraft(value);setReceiptSaveError('');}} onBusy={setPhotoBusy}/>
                      <RepeatEditor value={repeatDraft} onChange={(next) => { setRepeatDraft(next); clearField("repeatEnd"); }} date={draft.date} rule={editingRule} endError={fieldErrors.repeatEnd}/>
                      {editingRule&&<>
                        <div className="repeat-actions">
                          {editingExpense?.status==='planned'&&<button type="button" className="outline-button" onClick={()=>{
                            try {const saved=setBudget(b=>skipOccurrence(b,editingId!));closeExpense();announceSaved(Boolean(saved),'Occurrence skipped. Other repeats stay scheduled.','Skipped on this page only. Download all books before leaving.');}catch(error){notify(error instanceof Error?error.message:'Could not skip this occurrence.','error');}
                          }}>Skip this occurrence</button>}
                          <button ref={stopTrigger} type="button" className="outline-button" onClick={()=>{setConfirmStop(true);requestAnimationFrame(()=>stopHeading.current?.focus());}}>Stop repeating</button>
                        </div>
                        {confirmStop&&<section className="repeat-stop-confirmation" aria-labelledby="stop-repeat-title"><h3 id="stop-repeat-title" tabIndex={-1} ref={stopHeading}>Stop after this occurrence?</h3><p>Later Planned repeats will be removed. This entry, past history and any Committed or Paid entries stay unchanged. Unsaved edits above will not be applied.</p><div className="repeat-actions"><button type="button" className="outline-button" onClick={()=>{setConfirmStop(false);requestAnimationFrame(()=>stopTrigger.current?.focus());}}>Keep repeating</button><button type="button" className="outline-button danger-button" onClick={()=>{
                          try {const saved=setBudget(b=>stopRepeating(b,editingId!));closeExpense();announceSaved(Boolean(saved),'Repeat stopped. Previous entries and history kept.','Stopped on this page only. Download all books before leaving.');}catch(error){notify(error instanceof Error?error.message:'Could not stop this repeat.','error');}
                        }}>Yes, stop repeating</button></div></section>}
                      </>}
                      {!budget.categories.length && (
                        <p className="error">
                          Add a category in your plan before logging spending.
                        </p>
                      )}
                      <button
                        className="primary full"
                        disabled={!budget.categories.length || photoBusy || savingReceipt}
                        type="submit"
                      >
                        {savingReceipt ? 'Saving entry and photos…' : editingId ? "Save changes" : "Save entry"} <Icon name="check" size={19} />
                      </button>
                      {receiptSaveError && <p className="error receipt-save-error" role="alert">{receiptSaveError}</p>}
                      </fieldset>
                      {editingId && (
                        <section className="entry-danger-zone" aria-label="Remove this entry">
                          <p>Taking an entry out is separate from saving. You can bring it back for about ten seconds.</p>
                          {confirmRemoval ? (
                            <div className="remove-entry-confirmation" role="group" aria-labelledby="remove-entry-heading">
                              <h3 id="remove-entry-heading" ref={removalHeading} tabIndex={-1}>Remove “{budget.expenses.find((e) => e.id === editingId)?.description}”?</h3>
                              <p>It will no longer count in your totals or report. The original entry stays in your audit trail.</p>
                              <div className="remove-entry-actions">
                                <button type="button" className="secondary" onClick={() => {
                                  setConfirmRemoval(false);
                                  requestAnimationFrame(() => removeTrigger.current?.focus());
                                }}>Keep entry</button>
                                <button type="button" className="secondary danger-button" disabled={savingReceipt} onClick={deleteExpense}>Yes, remove entry</button>
                              </div>
                            </div>
                          ) : (
                            <button ref={removeTrigger} type="button" className="text-button remove-entry" disabled={savingReceipt} onClick={() => {
                              setConfirmRemoval(true);
                              requestAnimationFrame(() => removalHeading.current?.focus());
                            }}>Remove entry</button>
                          )}
                        </section>
                      )}
                    </form>}
                    <section className="recent-spending">
                      <div className="entry-filters" role="group" aria-label="Filter entries">{["all","planned","committed","paid"].map(s=><button key={s} className="outline-button" aria-pressed={entryFilter===s} onClick={()=>setEntryFilter(s)}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div>
                      <div className="section-heading">
                        <h2 ref={entriesHeading} tabIndex={-1}>In your book</h2>
                        <span>
                          {entryFilter === "all"
                            ? `${budget.expenses.length} ${budget.expenses.length === 1 ? "entry" : "entries"}`
                            : `${visibleEntries.length} ${entryFilter}`}
                        </span>
                      </div>
                      {!budget.expenses.length ? (
                        <div className="empty-state">
                          <Icon name="book" size={40} />
                          <h3>{entryCopy.emptyTitle}</h3>
                          <p>{entryCopy.emptyBody}</p>
                        </div>
                      ) : !visibleEntries.length ? (
                        <div className="empty-state" role="status">
                          <h3>{entryCopy.filteredTitle}</h3>
                          <p>{entryCopy.filteredBody}</p>
                          <button type="button" className="outline-button" onClick={() => setEntryFilter("all")}>Show all</button>
                        </div>
                      ) : (
                        visibleEntries.map((e) => (
                          <article className="expense-row" key={e.id}>
                            <button
                              type="button"
                              className={`expense-edit${editingId === e.id ? " is-editing" : ""}`}
                              data-entry-id={e.id}
                              aria-pressed={editingId === e.id}
                              onClick={(event) => openExpense(e, event.currentTarget)}
                            >
                            <span className="expense-top">
                              <strong>{e.description}</strong>
                              <strong>{money(e.amount)}</strong>
                            </span>
                            <span className="expense-meta">
                              <span>
                                {
                                  budget.categories.find(
                                    (c) => c.id === e.categoryId,
                                  )?.name
                                }{" "}
                                · <time dateTime={e.date}>{displayDate(e.date)}</time>
                              </span>
                              <Stage value={e.status}/>
                            </span>
                            <RepeatTiming budget={budget} entry={e}/>
                            <ReceiptCount entry={e}/>
                            <span className="expense-edit-label">{editingId === e.id ? "Editing entry" : "Edit entry"}<Icon name="arrow" size={15} /></span>
                            </button>
                            {e.status !== "paid" && (
                              <button
                                className="text-button"
                                disabled={editingId === e.id}
                                onClick={() => {
                                  const saved = change(
                                    advanceExpense(budget, e.id),
                                    `${e.description} marked ${e.status === "planned" ? "committed" : "paid"}`,
                                  );
                                  announceSaved(Boolean(saved), "Updated. Your totals now reflect the new status.", "Updated on this page only. Download a book backup before leaving.");
                                }}
                              >
                                {e.status === "planned"
                                  ? "Mark as committed"
                                  : "Mark as paid"}
                                <Icon name="arrow" size={15} />
                              </button>
                            )}
                          </article>
                        ))
                      )}
                      <p className="hint recent-hint">
                        Only paid entries count as spent. A bill stays “still to
                        pay” until you mark it paid.
                      </p>
                    </section>
                  </div>)}</AutoSort>
                </div>
              )}
              {budget.created && (
                <section hidden={page !== "home"}>
                  <ProjectGarden
                    periodControls={page==='home'?periodControls:null}
                    book={currentBook??{id:'example-book',name:'Example book'}}
                    plan={plan}
                    onBooks={()=>go('books')}
                    onEntries={()=>go('spend')}
                    key={`${budget.id}:${periodId(budget)}`}
                    budget={budget}
                    setBudget={setBudget}
                    onPlan={() => go("plan")}
                    onSettings={() => go("settings")}
                    onCarryover={() => go('carryover')}
                    onSpend={(categoryId) => openQuickAdd(categoryId)}
                    onExpense={(expense) => { go("spend"); openExpense(expense); }}
                  />
                </section>
              )}
              {page === "report" && (
                <>
                  {header(
                    "A story worth sharing.",
                    "The big picture, in words everyone can understand.",
                    <button className="primary heading-action" onClick={share}>
                      <Icon name="share" size={19} />
                      Share report
                    </button>,
                  )}
                  <div className="report-layout">
                    <article className="paper report-paper">
                      <div className="report-brand">
                        <BrandMark size={24} />
                        fenu<span>Budget check-in</span>
                      </div>
                      <h2>{budget.name}</h2>
                      <p className="report-period">
                        {budget.period}{budget.startDate && <> · {budget.startDate} — {budget.endDate}</>}
                      </p>
                      <p className="report-story">
                        {budget.budgetSet===false?<>This period’s budget is not set yet. So far, we’ve </>:<>We’re working with <strong>{money(budget.total)}</strong>. So far, we’ve </>}
                        paid <strong>{money(t.spent)}</strong>, with{" "}
                        <strong>{money(t.committed)}</strong> still to pay.
                      </p>
                      <div className="report-left">
                        <span>
                          {budget.budgetSet===false?'Room left needs':t.left < 0
                            ? "That puts us over by"
                            : "That leaves us"}
                        </span>
                        <strong>{budget.budgetSet===false?'a budget first':money(Math.abs(t.left))}</strong>
                        <span>
                          {budget.budgetSet===false?'Set this period’s approved limit in Budget settings.':t.left < 0
                            ? "after existing commitments."
                            : "after existing commitments."}
                        </span>
                      </div>
                      <h3>Here’s how it breaks down</h3>
                      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard access to the scrollable table. */}
                      <div className="report-table-wrap" role="region" aria-label="Category budget breakdown" tabIndex={0}>
                        <table>
                          <thead>
                            <tr>
                              <th>Category</th>
                              <th>Allocation</th>
                              <th>Spent</th>
                              <th>Left</th>
                            </tr>
                          </thead>
                          <tbody>
                            {budget.categories.map((c) => {
                              const s = totals(budget, c.id);
                              return (
                                <tr key={c.id}>
                                  <th scope="row">{c.name}</th>
                                  <td>{budget.budgetSet===false?'Not set':money(c.amount)}</td>
                                  <td>{money(s.spent)}</td>
                                  <td className={budget.budgetSet!==false&&s.left < 0 ? "negative" : ""}>
                                    {budget.budgetSet===false?'Not set':money(s.left)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <p className="report-footnote">
                        Spent means paid. Left includes bills still to pay.{" "}
                        {budget.budgetSet===false?'Budget and allocations have not been set.':<>{money(Math.abs(unassigned))}{" "}
                        {unassigned < 0
                          ? "is allocated above the approved budget."
                          : "of the total budget is not assigned to categories."}</>}
                      </p>
                      {reportCustom.length > 0 && <>
                        <h3>Custom IDs and colors</h3>
                        <ul>{reportCustom.map(({ id, label, code, color }) => <li key={id}>
                          {label}: {[code && `Custom ID: ${code}`, color && `Color: ${color}`].filter(Boolean).join(" · ")}
                        </li>)}</ul>
                      </>}
                      <h3>Entry notes</h3>
                      {origin&&<p className="carryover-origin">Approved Budget includes {money(origin.amount)} carryover from {budgetMonth(origin.source)}. This is a budget adjustment, not income or spending.{origin.changed?' The previous month changed; review carryover before relying on it.':''}</p>}
                      <div className="report-entry-notes">
                        {budget.expenses.some(e=>e.notes) ? budget.expenses.filter(e=>e.notes).map(e=><section key={e.id} className="report-notes"><h4>{e.description}</h4>{renderMarkdownDocument(e.notes!)}</section>) : <p>No entry notes yet.</p>}
                      </div>
                      <h3>What we want to remember</h3>
                      <div className="report-notes">
                        {budget.notes
                          ? renderMarkdownDocument(budget.notes)
                          : <p>No notes added yet.</p>}
                      </div>
                      <footer>
                        Left = budget − paid − still to pay.
                        <br />
                        Prepared with Fenu · Saved locally, shared by
                        you.
                      </footer>
                    </article>
                    <aside className="report-actions">
                      <h2>Keep everyone in the loop.</h2>
                      <p>
                        Send this check-in to your partner, your team, or your
                        future self.
                      </p>
                      <button className="secondary full" onClick={() => setAiPack(buildAiReadyPack(budget))}>
                        Ask AI <Icon name="share" size={18} />
                      </button>
                      <button
                        className="secondary full"
                        onClick={async () => {
                          try {
                            await printReport();
                          } catch {
                            notify("Could not open printing. Please try again.", "error");
                          }
                        }}
                      >
                        Print / save as PDF
                        <Icon name="download" size={18} />
                      </button>
                      <button
                        className="secondary full"
                        onClick={async () => {
                          if (await download(reportText(budget, plan), "budget-report.md")) {
                            notify("Report export ready.");
                          }
                        }}
                      >
                        Download report
                        <Icon name="download" size={18} />
                      </button>
                      <div className="finance-export">
                        <h3>Need the numbers?</h3>
                        <p>
                          A category summary with paid amounts and open
                          commitments.
                        </p>
                        <button
                          className="outline-button"
                          onClick={async () => {
                            if (await download(
                              csvText(budget, plan),
                              "budget-finance.csv",
                              "text/csv;charset=utf-8",
                            )) notify("Finance CSV exported.");
                          }}
                        >
                          Export for finance <Icon name="download" size={17} />
                        </button>
                      </div>
                      <div className="finance-export">
                        <h3>Your whole book, safely kept.</h3>
                        <p>
                          A full backup includes every entry, notes and current
                          and historical receipt photos. Reports and CSV do not
                          embed photos.
                        </p>
                        <button className="secondary" onClick={backup} disabled={backupBusy}>
                          {backupBusy ? 'Preparing backup…' : 'Full book backup (with photos)'}{" "}
                          <Icon name="download" size={17} />
                        </button>
                      </div>
                      <p className="hint">
                        This shares a snapshot, not a live link. Your private
                        notes are included.
                      </p>
                    </aside>
                  </div>
                </>
              )}
            </>
          )}
        </main>
      </div>
      <BottomMessages messages={bottomMessages} onHoldChange={setMessagesHeld} rootRef={messagesRef} />
      <nav className={`mobile-nav${budget.created ? " has-quick-add" : ""}`} aria-label="Mobile navigation">
        {pages.slice(0, 2).map(phoneNav)}
        {launchSpend()}
        {pages.slice(2).map(phoneNav)}
      </nav>
      {quickAdd && (
        <QuickAddSheet
          key={quickAdd.key}
          budget={budget}
          presetCategoryId={quickAdd.categoryId}
          onSave={commitQuickAdd}
          onClose={() => setQuickAdd(null)}
          onPlan={() => { setQuickAdd(null); go("plan"); }}
        />
      )}
      {aiPack !== null && <AskAiSheet pack={aiPack} book={budget} onClose={() => setAiPack(null)} />}
    </div>
    </SpendPulseProvider>
  );
}
function BudgetForm({
  initialBudget,
  onSave,
}: {
  initialBudget: Budget;
  onSave: (
    details: Pick<Budget, "name" | "total" | "period" | "profile" | "startDate" | "endDate">,
  ) => void;
}) {
  // Editing details is a draft: only the explicit Save confirms the baseline.
  const [budget, setBudget] = useState(initialBudget);
  function create(event: FormEvent) {
    event.preventDefault();
    onSave({
      name: budget.name.trim(),
      total: budget.total,
      period: budget.period.trim(),
      profile: budget.profile,
      startDate: budget.startDate,
      endDate: budget.endDate,
    });
  }
  return (
    <form className="paper start-form" onSubmit={create}>
      <h2>
        {budget.created ? "Your budget details" : "Let’s start your budget"}
      </h2>
      <label className="field">
        Give your budget a name
        <input
          required
          pattern=".*\S.*"
          maxLength={70}
          placeholder="e.g. Our November"
          value={budget.name}
          onChange={(e) => setBudget({ ...budget, name: e.target.value })}
        />
      </label>
      <div className="form-pair">
        <label className="field">
          Total budget{" "}
          <span className="input-wrap">
            <span>$</span>
            <input
              aria-label="Total budget"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="1000000000"
              step="0.01"
              required
              placeholder="5,000"
              value={budget.total || ""}
              onChange={(e) =>
                setBudget({
                  ...budget,
                  total: round(e.target.value),
                })
              }
            />
            <small>USD</small>
          </span>
        </label>
        <label className="field">
          Budget period
          <input
            required
            pattern=".*\S.*"
            maxLength={60}
            placeholder="e.g. November 2026"
            value={budget.period}
            onChange={(e) => setBudget({ ...budget, period: e.target.value })}
          />
        </label>
      </div>
      <div className="form-pair budget-dates">
        <label className="field">Start date<input required type="date" value={budget.startDate ?? ""} onChange={e=>setBudget({...budget,startDate:e.target.value})} /></label>
        <label className="field">End date<input required type="date" min={budget.startDate} value={budget.endDate ?? ""} onChange={e=>setBudget({...budget,endDate:e.target.value})} /></label>
      </div>
      <p className="hint">
        This is the amount you’re happy to work within. You’re in charge.
      </p>
      <button className="primary full" type="submit">
        {budget.created ? "Save budget details" : "Create my budget"}
        <Icon name="arrow" size={19} />
      </button>
    </form>
  );
}
