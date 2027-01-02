"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SetStateAction,
} from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  advanceExpense,
  balanceProfile,
  csvText,
  editCategory,
  editBudgetDetails,
  editIdAlignment,
  exampleBudget,
  incomeTotals,
  localDate,
  money,
  reportText,
  removalUndoText,
  removeExpense,
  restoreRemovedExpense,
  round,
  totals,
} from "./model.mjs";
import QuickAddSheet, { QuickAddSnackbar, type QuickAddInput } from "./quick-add-sheet";
import { SpendPulseProvider, type SpendPulse } from "./quick-add-feedback";
import { applyQuickAdd, leftToSpendDelta, quickAddDate, undoQuickAdd } from "./quick-add-model.mjs";
import { parseQuickAddUrl, planQuickAddUrlHandoff, readQuickAddUrlHold, rematchQuickAddUrlLaunch, stripQuickAddUrl, writeQuickAddUrlHold } from "./quick-add-url.mjs";
import { nextLedgerId, observedLedgerIds } from "./finance-id-model.mjs";
import "./quick-add.css";
import { useBook } from "./use-book";
import BackupNudge from "./backup-nudge";
import { openNativeSource, printReport, saveFile, shareReport, watchNativeKeyboard } from "./platform";
import { backupFileName, createJsonBackup, parseJsonBackup } from "./book-persistence-model.mjs";
import { bookStorage } from "./book-persistence.mjs";
import { discardNativeSource, importNativeDrafts, syncNativeBudgetStatus } from "./native-system";
import { nativeIntakeRoute } from "./native-intake-model.mjs";
import { registerNativeMcpBook } from "./native-mcp";
import { buildAiReadyPack } from "./ai-portal.mjs";
import { reportCustomization } from "./customization-model.mjs";
import AiServicesPage from "./ai-services-page";
import { completeAiOAuthCallback } from "./ai-oauth-complete";
import { receiveDesktopMcpDrafts } from "./desktop-mcp-bridge.mjs";
import AgentInputSheet from "./agent-input-sheet";
import { budgetPeriodKey } from "./agent-proposal-model.mjs";
import { CaptureSheet, ToCheck } from "./capture-sheet";
import PayPartSheet from "./pay-part-sheet";
import { listDrafts, listProjectDrafts, reviewDrafts, type DraftInput } from "./draft-queue-model.mjs";
import { AI_OAUTH_ERROR_KEY } from "./ai-oauth-pkce.mjs";
import { CheckInRecord, CheckInsBoard, QuietHoursPage } from "./check-ins";
import type { CheckInAlert } from "./check-in-model.mjs";
import { useCheckIns } from "./use-check-ins";
import type { LocalReceipt } from "./receipt-files.mjs";
import { registerNativeShare } from "./ai-share";
import AskYourAi from "./ask-your-ai";
import InsightsSummary from "./insights-summary";
import "./insights-summary.css";
import {Stage} from "./project-garden";
import { RecordHistory } from "./board-provenance";
import { entryProvenance as recordProvenance } from "./provenance-model.mjs";
import TabCheckToday from "./tabcheck-today";
import { TopChrome } from "./top-chrome";
import AiCornerSheet from "./ai-corner-sheet";
import { BottomBar } from "./bottom-bar";
import NodeToday from "./node-today";
import { buildNodeData } from "./node-data-model.mjs";
import { writeNodeLayout } from "./node-storage.mjs";
import { bookFromSeed } from "./seed-book.mjs";
import { AiActionCard } from "./ai-action-card";
import { useActivityLog } from "./use-activity-log";
import BreakdownStream from "./breakdown-stream";
import { emptyFilter, toggleCategory, type BreakdownFilter } from "./breakdown-model.mjs";
import OnboardingFlow, { type BookSeed } from "./onboarding-flow";
import { parseTodayDeepLink, readDefaultTodayView, writeDefaultTodayView, type TodayBucket, type TodayView } from "./tabcheck-today-model.mjs";
import BoardHeading from "./board-heading";
import PeriodSwitcher from './period-switcher';
import BudgetStartReview from './budget-start-review';
import StatementImport,{StatementImportHistory} from './statement-import';
import AutoSort,{type LearnPayee} from './auto-sort';
import IdAlignmentForm from './id-alignment-form';
import {normalizePayee,shouldOfferRule,suggestCategory} from './auto-sort-model.mjs';
import {dismissPayeeOffer,isPayeeOfferDismissed} from './auto-sort-offers.mjs';
import {budgetMonth,carryoverStatus,confirmBudgetStart,previousBudgetPeriod} from './carryover-model.mjs';
import {displayDate,RepeatEditor,RepeatTiming} from './repeat-entry';
import {openPeriod,periodId,repeatTiming,saveRepeatingEntry,skipOccurrence,stopRepeating,type RepeatOptions} from './repeat-model.mjs';
import {SignalIcon} from "./signal-display";
import SpendingTimeline, {ReconciliationNotice} from "./spending-timeline";
import {statementEntryProvenance,timelineFilterEntries} from "./spending-timeline-model.mjs";
import { BookSetup, BooksPage } from "./library-pages";
import FirstRunSetup from "./first-run-setup";
import { ActivityPage, ProfilePage, initials } from "./account-pages";
import IncomePage from "./income-page";
import { editIncome } from "./income-model.mjs";
import ProjectSwitcher, { WorkspaceSheet } from "./project-switcher";
import "./workspace-navigation.css";
import { serializeLibrary, type LibraryAction, type LocalBook } from "./library-model.mjs";
import { folioMarkdown, folioSnapshot, folioTables, folioWorkbook } from "./folio-export.mjs";
import ReceiptEditor, {ReceiptCount, emptyReceiptDraft, type ReceiptDraft} from './receipt-photos';
import {autofillReceiptEntry, type ReceiptExtraction} from './receipt-ai-model.mjs';
import {setEntryReceipts} from './receipt-model.mjs';
import {createReceiptBackup, parseReceiptBackup} from './receipt-files.mjs';
import {readReceipt, receiptAssetsForSave} from './receipt-storage';
import "./workspace.css";
import "./signal-objects.css";
import "./apple-system.css";
import { TabCheckLogo } from "./tabcheck-brand";
import { renderMarkdownDocument } from "../markdown-render";
import type { Budget, Category, Expense } from "./model.mjs";
type Page = "start" | "settings" | "plan" | "spend" | "home" | "report" | "books" | "activity" | "profile" | "carryover" | "connect";
type ToastKind = "success" | "error" | "info";
function Icon({ name, size = 22 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    income: <><path d="M12 3v18" /><path d="m7 8 5-5 5 5" /><path d="M5 21h14" /></>,
    book: <path d="M3 4h6a3 3 0 0 1 3 3v14a5 5 0 0 0-5-2H3ZM12 7a3 3 0 0 1 3-3h6v15h-4a5 5 0 0 0-5 2" />,
    home: (
      <>
        <path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7" />
      </>
    ),
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></>,
    insights: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></>,
    plan: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6" />,
    plus: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8m-4-4h8" />
      </>
    ),
    add: <path d="M12 5v14M5 12h14" />,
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
function openNativeLink(url: string) {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return; }
  if (parsed.protocol !== "fenu:") return;
  if (parsed.host === "ask-ai") {
    window.dispatchEvent(new Event("fenu:open-ai"));
    return;
  }
  if (parsed.host !== "board") return;
  let id = "";
  try { id = decodeURIComponent(parsed.pathname.slice(1)); } catch { return; }
  if (!id) return;
  (window as typeof window & { fenuPendingCard?: string }).fenuPendingCard = id;
  window.dispatchEvent(new CustomEvent("fenu:open-board", { detail: id }));
}

type QuickAddUrlLaunch = { amountRaw: string; note: string; categoryQuery: string; categoryId: string | null };
let quickAddUrlLaunch: QuickAddUrlLaunch | null | undefined;
let quickAddUrlLaunchDismissed = false;
let quickAddUrlRestoreSucceeded = false;
let quickAddUrlLaunchOpened = false;

function quickAddUrlHoldStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function persistQuickAddUrlHold(launch: QuickAddUrlLaunch | null) {
  writeQuickAddUrlHold(quickAddUrlHoldStorage(), launch);
}

function readQuickAddUrlLaunch(categories: Budget["categories"]) {
  if (typeof window === "undefined") return null;
  if (quickAddUrlLaunch === undefined) {
    const parsed = parseQuickAddUrl(window.location.search, categories);
    if (parsed.open) {
      quickAddUrlLaunch = {
        amountRaw: parsed.amountRaw,
        note: parsed.note,
        categoryQuery: parsed.categoryQuery,
        categoryId: parsed.categoryId,
      };
      window.history.replaceState(window.history.state, "", stripQuickAddUrl(window.location.href));
    } else {
      quickAddUrlLaunch = readQuickAddUrlHold(quickAddUrlHoldStorage());
    }
    if (quickAddUrlLaunch && !quickAddUrlLaunchOpened) persistQuickAddUrlHold(quickAddUrlLaunch);
  }
  return quickAddUrlLaunchDismissed || quickAddUrlRestoreSucceeded ? null : quickAddUrlLaunch;
}

function resetQuickAddUrlLaunch() {
  quickAddUrlLaunch = null;
  quickAddUrlLaunchDismissed = true;
  quickAddUrlLaunchOpened = false;
  persistQuickAddUrlHold(null);
}

function dismissQuickAddUrlLaunch() {
  quickAddUrlRestoreSucceeded = false;
  resetQuickAddUrlLaunch();
}

function discardQuickAddUrlLaunchAfterRestore() {
  resetQuickAddUrlLaunch();
  quickAddUrlRestoreSucceeded = true;
}

function pendingQuickAddUrlLaunch() {
  return !quickAddUrlLaunchDismissed && !quickAddUrlRestoreSucceeded && !!quickAddUrlLaunch;
}

export default function BudgetApp() {
  const [nativeCapture, setNativeCapture] = useState<{ target: "quick-add" | "queue" } | null>(null);
  const [todayDeepLink, setTodayDeepLink] = useState<{ view: TodayView; level: 0 | 2; categoryId?: string; bucket?: TodayBucket } | null>(() => {
    if (typeof window === "undefined") return null;
    const webLink = parseTodayDeepLink(window.location.search);
    if (!webLink.matched) return null;
    return webLink.level === 2
      ? { view: webLink.view, level: 2, categoryId: webLink.categoryId, bucket: webLink.bucket }
      : { view: webLink.view, level: 0 };
  });
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const route = (url: string) => {
      const todayLink = parseTodayDeepLink(url);
      if (todayLink.matched) {
        setTodayDeepLink(
          todayLink.level === 2
            ? { view: todayLink.view, level: 2, categoryId: todayLink.categoryId, bucket: todayLink.bucket }
            : { view: todayLink.view, level: 0 }
        );
        return;
      }
      const target = nativeIntakeRoute(url);
      if (target) setNativeCapture({ target });
      else openNativeLink(url);
    };
    let handle: { remove: () => Promise<void> } | undefined;
    void CapacitorApp.addListener("appUrlOpen", ({ url }) => route(url)).then((listener) => { handle = listener; });
    void CapacitorApp.getLaunchUrl().then((result) => {
      if (result?.url) route(result.url);
    }).catch(() => {});
    return () => { void handle?.remove(); };
  }, []);
  useEffect(() => watchNativeKeyboard(registerNativeShare), []);
  const book = useBook();
  useEffect(() => {
    if (book.status !== "saved") return;
    registerNativeMcpBook(book.budget);
  }, [book.budget, book.status]);
  const [activePage, setPage] = useState<Page | null>(null);
  const [toast, setToast] = useState<{text: string; kind: ToastKind} | null>(null);
  return <ProjectWorkspace key={`${book.budget.id}:${periodId(book.budget)}:${book.budget.startDate}:${book.budget.endDate}`} book={book} activePage={activePage} setPage={setPage} toast={toast} setToast={setToast} nativeCapture={nativeCapture} clearNativeCapture={() => setNativeCapture(null)} todayDeepLink={todayDeepLink} clearTodayDeepLink={() => setTodayDeepLink(null)} />;
}
function ProjectWorkspace({book, activePage, setPage, toast, setToast, nativeCapture, clearNativeCapture, todayDeepLink, clearTodayDeepLink}: {
  book: ReturnType<typeof useBook>;
  activePage: Page | null;
  setPage: (page: Page | null) => void;
  toast: {text: string; kind: ToastKind} | null;
  setToast: (toast: {text: string; kind: ToastKind} | null) => void;
  nativeCapture: { target: "quick-add" | "queue" } | null;
  clearNativeCapture: () => void;
  todayDeepLink: { view: TodayView; level: 0 | 2; categoryId?: string; bucket?: TodayBucket } | null;
  clearTodayDeepLink: () => void;
}) {
  const [todayView, setTodayView] = useState<TodayView>(() => (typeof window !== "undefined" ? readDefaultTodayView(window.localStorage) : "cards"));
  const [defaultTodayView, setDefaultTodayView] = useState<TodayView>(() => (typeof window !== "undefined" ? readDefaultTodayView(window.localStorage) : "cards"));
  const [todayResetSignal, setTodayResetSignal] = useState(0);
  const [appliedTodayDeepLink, setAppliedTodayDeepLink] = useState<{ level: 0 | 2; categoryId?: string; bucket?: TodayBucket } | null>(null);
  const { budget, library, libraryAction, restoreBooks, replaceBooksFromJson, undoJsonRestore, setBudget: saveBudget, removeExample, status, error, legacy, recovery, noteJsonBackup, dismissBackupNudge } = book;
  const bookName=library.books.find(b=>b.projects.some(p=>p.id===budget.id))?.name??'Example book';
  function setBudget(next: SetStateAction<Budget>) {
    return saveBudget(next, budget.id,periodId(budget));
  }
  // The AI action card and its undo toast. Approving writes through the same save as every other edit.
  const activity = useActivityLog({ budget, setBudget });
  // Left to spend and a category node open this: the dated entries, and from there one entry.
  const [guidedSetup, setGuidedSetup] = useState(false);
  const [breakdown, setBreakdown] = useState<BreakdownFilter | null>(null);
  const [setupBookId, setSetupBookId] = useState<string | null>(null);
  const [membersBookId, setMembersBookId] = useState<string | null>(null);
  const [addingEntry, setAddingEntry] = useState(false);
  const [entriesSegment, setEntriesSegment] = useState<"All" | "Spent" | "Income">("All");
  const [insightsFiltersOpen, setInsightsFiltersOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [planEditor, setPlanEditor] = useState<"budget" | "allocations" | null>(null);
  const [streamEdit, setStreamEdit] = useState<{id: string; value: string; error: string} | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ key: number; categoryId: string | null; amountRaw?: string; note?: string } | null>(null);
  const [connectReturn, setConnectReturn] = useState<Page>("profile");
  const [capture, setCapture] = useState<"choose" | "receipt" | "paste" | "statement" | "agent" | "queue" | null>(null);
  const [captureReceipt, setCaptureReceipt] = useState<File>();
  const periodLabel = budget.startDate ? budgetMonth(budget) : budget.period;
  const shortPeriodLabel = budget.startDate
    ? new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(budget.startDate + "T00:00:00Z"))
    : budget.period;
  const [checkInView, setCheckInView] = useState<"quiet" | Exclude<CheckInAlert, { kind: "month-close" }> | null>(null);
  const [monthCloseError, setMonthCloseError] = useState("");
  const [monthCloseTarget, setMonthCloseTarget] = useState<string | null>(null);
  const [payment, setPayment] = useState<{entry: Expense; projectId: string; period: string} | null>(null);
  const [paymentUndo, setPaymentUndo] = useState<{id: string; projectId: string; period: string; amount: number; remaining: number} | null>(null);
  const [undoingPayment, setUndoingPayment] = useState(false);
  const [draftRevision, refreshDrafts] = useState(0);
  const captureNativeDraft = book.captureNativeDraft;
  useEffect(() => {
    if (status !== "saved") return;
    void syncNativeBudgetStatus(budget, undefined, bookName).catch(() => {});
  }, [budget, status, draftRevision, bookName]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || status !== "saved" || !budget.created) return;
    let disposed = false;
    let running = false;
    const drain = async () => {
      if (running || disposed) return;
      running = true;
      try {
        if (await importNativeDrafts(budget, captureNativeDraft) && !disposed) refreshDrafts(value => value + 1);
      } catch {
        // The native inbox remains intact if it is unavailable.
      } finally {
        running = false;
      }
    };
    void drain();
    const handle = CapacitorApp.addListener("appStateChange", ({ isActive }) => { if (isActive) void drain(); });
    return () => { disposed = true; void handle.then(listener => listener.remove()); };
  }, [budget, status, captureNativeDraft]);
  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (event.key?.startsWith("ellies-book:draft-queue:")) refreshDrafts(value => value + 1); };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  const queue = useMemo(() => {
    if (!budget.created || status === "loading" || typeof window === "undefined") return { count: 0, review: null, error: "", drafts: [] };
    try {
      const options = { includeMonthClose: true } as const;
      const drafts = listDrafts(localStorage, library, options);
      return { count: drafts.length, review: capture === "queue" ? reviewDrafts(library, localStorage, drafts.map(draft=>draft.id), options) : null,
        error: "", drafts: drafts.filter(draft => draft.kind !== "month-close"), monthClose: drafts.filter(draft => draft.kind === "month-close") };
    } catch (problem) { return { count: 0, review: null, error: problem instanceof Error ? problem.message : "Could not open To check.", drafts: [] }; }
  }, [budget.created, capture, status, library, draftRevision]);
  const checkIns = useCheckIns(budget, queue.monthClose, budget.created && status === "saved");
  const stageMonthClose = book.stageMonthClose;
  useEffect(() => {
    if (!budget.created || budget.sample || status !== "saved") return;
    let active = true, running = false;
    async function stage() {
      const now = new Date();
      if (running) return;
      running = true;
      try {
        const added = await stageMonthClose(budget.id, periodId(budget), now);
        if (active) {
          setMonthCloseError("");
          if (added.length) refreshDrafts(value => value + 1);
        }
      } catch {
        if (active) setMonthCloseError("TabCheck couldn’t add the month-close summary to To check.");
      } finally { running = false; }
    }
    const timer = setInterval(stage, 60_000);
    window.addEventListener("focus", stage);
    void stage();
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", stage); };
  }, [budget, status, stageMonthClose, queue.monthClose?.length]);
  function openCheckIn(view: "quiet" | CheckInAlert) {
    setMonthCloseTarget(view !== "quiet" && view.kind === "month-close" ? view.target.recordId : null);
    setCapture(view !== "quiet" && view.kind === "month-close" ? "queue" : null);
    setCheckInView(view === "quiet" || view.kind !== "month-close" ? view : null);
    window.scrollTo(0, 0);
  }
  async function stageCapture(input: DraftInput, assets: LocalReceipt[] = [], showQueue = true) {
    await book.captureDraft(input, assets, budget.id, periodId(budget));
    refreshDrafts(value => value + 1);
    if (showQueue) {
      setCaptureReceipt(undefined);
      setCapture("queue");
    }
  }
  async function stageAiSuggestions(result: { proposal: unknown; incomplete?: unknown[]; skipped?: number; cards?: unknown[]; provider?: string; model?: string; inputHash?: string }) {
    const items: DraftInput[] = [];
    if (result.proposal) items.push({ kind: "agent", proposal: result.proposal as never });
    for (const raw of result.incomplete ?? []) {
      const card = raw as { kind: string; description?: string; amount: number; notes?: string; categoryName?: string; date?: string; needs?: unknown };
      items.push({
        kind: "agent-card",
        intake: {
          card: { kind: card.kind as "spend" | "bill" | "allocation", description: card.description || "Category allocation", amount: card.amount, notes: card.notes, categoryName: card.categoryName, date: card.date },
          needs: (card.needs ?? {}) as never,
          provider: result.provider || "AI",
          model: result.model || "unknown-model",
          inputHash: result.inputHash || "missing-hash",
        },
      });
    }
    let landed = 0;
    try {
      for (const item of items) {
        await stageCapture(item, [], false);
        landed += 1;
      }
    } catch {
      throw new Error(`Added ${landed} of ${items.length} suggestions to To check. Try again for the rest.`);
    }
    if (landed) {
      setCaptureReceipt(undefined);
      setCapture("queue");
    }
    return { landed, skipped: result.skipped ?? 0, total: items.length };
  }
  const [desktopMcpToken, setDesktopMcpToken] = useState("");
  const [desktopMcpMessage, setDesktopMcpMessage] = useState("");
  const stageDesktopMcp = useEffectEvent((input: DraftInput) => stageCapture(input, [], false));
  const currentDesktopMcpProject = useEffectEvent(() => budget);
  const projectId = budget.id, projectPeriod = periodId(budget);
  useEffect(() => {
    if (!desktopMcpToken) return;
    const stop = new AbortController();
    const seen = new Set<string>();
    const rejected = { ids: new Set<string>() };
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        await receiveDesktopMcpDrafts({
          token: desktopMcpToken, projectId, period: projectPeriod, projectRevision: currentDesktopMcpProject(), seen, rejected, stage: stageDesktopMcp,
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(4000)]),
        });
        if (!stop.signal.aborted) setDesktopMcpMessage(rejected.ids.size
          ? "Claude Desktop connected. An invalid proposal was skipped. Valid proposals go to To check."
          : "Claude Desktop connected. Proposals go to To check.");
      } catch (error) {
        if (!stop.signal.aborted) setDesktopMcpMessage(error instanceof Error && error.name === "Error" ? error.message : "Waiting for Claude Desktop on this computer.");
      } finally {
        if (!stop.signal.aborted) timer = setTimeout(poll, 1500);
      }
    }
    void poll();
    return () => { stop.abort(); clearTimeout(timer); };
  }, [desktopMcpToken, projectId, projectPeriod]);
  const [spendPulse, setSpendPulse] = useState<SpendPulse>(null);
  const [spendUndo, setSpendUndo] = useState<{ id: string; left: number; budgetSet: boolean } | null>(null);
  const [heldQuickAddLaunch, setHeldQuickAddLaunch] = useState<QuickAddUrlLaunch | null>(null);
  const [removalUndo, setRemovalUndo] = useState<{ expense: Expense; index: number } | null>(null);
  const [restoredAnnouncement, setRestoredAnnouncement] = useState("");
  const restoreFocus = useRef<string | null>(null);
  const quickAddNotice = useRef<HTMLDivElement>(null);
  const launchQuietUntil = useRef(0);
  const boardScroll = useRef(0);
  const goRef = useRef<(next: Page) => void>(() => {});
  const page = activePage ?? (budget.created ? "home" : "start");
  const activityDrafts = useMemo(() => {
    if (page !== "activity" || status === "loading" || typeof window === "undefined") return [];
    const projects = [...library.books.flatMap(book => book.projects), ...(library.example ? [library.example] : [])];
    return projects.flatMap(project => {
      try { return listProjectDrafts(localStorage, project); }
      catch { return []; }
    });
  }, [page, status, library, draftRevision]);
  const activeCapture = page === "home" ? capture : null;
  const paymentHere = payment?.projectId === budget.id && payment.period === periodId(budget) ? payment : null;
  const undoHere = paymentUndo?.projectId === budget.id && paymentUndo.period === periodId(budget) ? paymentUndo : null;
  function openPayment(entry: Expense) {
    setPayment({entry, projectId: budget.id, period: periodId(budget)});
  }
  async function undoPayment() {
    if (!undoHere || undoingPayment) return;
    setUndoingPayment(true);
    try {
      await book.undoPartPayment(undoHere.projectId, undoHere.id);
      setPaymentUndo(null);
      notify("Payment undone. The original bill is restored.");
    } catch (problem) {
      notify(problem instanceof Error ? problem.message : "Could not undo this payment.", "error");
    } finally { setUndoingPayment(false); }
  }
  const checkInDestination = page === "home" && checkInView;
  const bottomTab: "today" | "plan" | null = page === "plan" || page === "carryover" || page === "settings" ? "plan"
    : page === "home" || page === "connect" || page === "spend" ? "today" : null;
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
  const [aiCornerOpen, setAiCornerOpen] = useState(false);
  const [agentInput, setAgentInput] = useState<{ prompt: string } | null>(null);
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
  const [jsonBackupBusy, setJsonBackupBusy] = useState(false);
  const [jsonBackupStatus, setJsonBackupStatus] = useState("");
  const [jsonRestoreUndo, setJsonRestoreUndo] = useState<Record<string, string> | null>(null);
  const [categoryManual,setCategoryManual]=useState(false);
  const newCategoryManual=useRef(false);
  const [learnPayee,setLearnPayee]=useState<LearnPayee|null>(null);
  const quietPayees=useRef(new Set<string>());
  const suggestion=!categoryManual&&!editingId?suggestCategory(budget,draft.payee):null;
  const draftCategory=suggestion?.categoryId||draft.categoryId||budget.categories[0]?.id||'';
  const [entryFilter, setEntryFilter] = useState("all");
  const [selectedEntryDate, setSelectedEntryDate] = useState<string | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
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
  const restoreAddingEntry = useRef(false);
  const entriesHeading = useRef<HTMLHeadingElement>(null);
  const removalHeading = useRef<HTMLHeadingElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const t = totals(budget);
  const income = incomeTotals(budget);
  const balance = balanceProfile(budget);
  const visibleExpenses = timelineFilterEntries([...budget.expenses].reverse(), entryFilter, selectedEntryDate);
  const entryProvenance = statementEntryProvenance(budget, library);
  const origin=carryoverStatus(budget),sourcePeriod=previousBudgetPeriod(budget);
  const allocated = budget.categories.reduce((s, c) => s + c.amount, 0);
  const unassigned = round(budget.total - allocated);
  const notify = (text: string, kind: ToastKind = "success") =>
    setToast({ text, kind });
  useEffect(() => {
    if (typeof window === "undefined") return;
    const oauthParams = new URLSearchParams(location.search);
    if (!oauthParams.has("code") && !oauthParams.has("error") && !oauthParams.has("fenu_state")) return;
    void completeAiOAuthCallback().then((name) => {
      if (name) {
        setToast({ text: `${name} connected`, kind: "success" });
        goRef.current("connect");
      }
    }).catch((problem) => {
      const text = problem instanceof Error ? problem.message : "Could not finish AI sign-in.";
      try { sessionStorage.setItem(AI_OAUTH_ERROR_KEY, text); } catch { /* Best effort. */ }
      setToast({ text, kind: "error" });
      goRef.current("connect");
    });
  }, [setToast]);
  useEffect(() => {
    setSelectedEntryDate(null);
  }, [budget.id, budget.period, budget.startDate, budget.endDate]);
  useEffect(() => {
    if (!toast) return;
    if (toast.kind === "error") return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast, setToast]);
  useEffect(()=>{
    if(page==='spend'&&toast?.kind==='error'){
      entryNotice.current?.focus({preventScroll:true});
      entryNotice.current?.scrollIntoView({block:'center'});
    }
  },[page,toast]);
  useEffect(() => {
    if (!spendPulse) return;
    const id = setTimeout(() => setSpendPulse(null), 4500);
    return () => clearTimeout(id);
  }, [spendPulse]);
  useEffect(() => {
    const id = restoreFocus.current;
    if (!id || removalUndo) return;
    restoreFocus.current = null;
    const button = document.querySelector<HTMLButtonElement>(`[data-entry-id="${CSS.escape(id)}"]`);
    if (button) {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: "nearest" });
      return;
    }
    const heading = entriesHeading.current?.isConnected
      ? entriesHeading.current
      : titleRef.current?.isConnected
        ? titleRef.current
        : document.querySelector<HTMLElement>("#main h1");
    heading?.focus({ preventScroll: true });
  }, [removalUndo, budget.expenses]);
  function change(next: Budget, action: string) {
    return setBudget({
      ...next,
      events: [...next.events, { text: action, at: new Date().toISOString() }],
    });
  }
  function go(next: Page, showMembers: string | null = null) {
    setCapture(null);
    setBreakdown(null);
    setCheckInView(null);
    setCaptureReceipt(undefined);
    setSwitcherOpen(false);
    setPlanEditor(null);
    setStreamEdit(null);
    setPayment(null);
    if (next !== "spend" && editingId) closeExpense(false);
    if (next !== "spend") setAddingEntry(false);
    if (page === "home") boardScroll.current = window.scrollY;
    if (next === "books") setMembersBookId(showMembers);
    if (next !== page) {
      setSpendUndo(null);
      setRemovalUndo(null);
    }
    if (next === "connect" && page !== "connect") setConnectReturn(page === "start" ? "home" : page);
    setPage(next);
    window.scrollTo({ top: 0 });
    setTimeout(() => {
      if (next === "start" && !budget.created && library.books.length === 0) return;
      if (document.querySelector("dialog.quick-add-dialog[open]")) return;
      if (pendingQuickAddUrlLaunch()) return;
      const heading = titleRef.current ?? document.querySelector<HTMLElement>("#main h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({preventScroll:true});
      if (next === "home") window.scrollTo({top: boardScroll.current});
    }, 0);
  }
  goRef.current = go;
  useEffect(() => {
    if (status !== "saved" || typeof window === "undefined") return;
    const launch = rematchQuickAddUrlLaunch(readQuickAddUrlLaunch(budget.categories), budget.categories);
    const handoff = planQuickAddUrlHandoff({
      launch,
      created: budget.created,
      restoreRequested: quickAddUrlRestoreSucceeded,
      consumed: quickAddUrlLaunchDismissed,
    });
    if (handoff.action === "hold" && handoff.launch) {
      persistQuickAddUrlHold(handoff.launch);
      setHeldQuickAddLaunch(handoff.launch);
      return;
    }
    setHeldQuickAddLaunch(null);
    if (handoff.action === "discard") {
      discardQuickAddUrlLaunchAfterRestore();
      return;
    }
    if (handoff.action !== "open" || !handoff.launch) return;
    const ready = handoff.launch;
    quickAddUrlLaunchOpened = true;
    persistQuickAddUrlHold(null);
    setQuickAdd((current) => current ?? { key: 1, categoryId: ready.categoryId, amountRaw: ready.amountRaw, note: ready.note });
  }, [status, budget.created, budget.categories]);
  useEffect(() => {
    if (!nativeCapture || status !== "saved") return;
    clearNativeCapture();
    if (!budget.created) return;
    if (nativeCapture.target === "quick-add") {
      setQuickAdd(current => current ?? { key: 1, categoryId: null });
      return;
    }
    if (editingId && !window.confirm("Open Capture and discard these unsaved edits?")) return;
    if (page !== "home") goRef.current("home");
    setCapture(nativeCapture.target);
  }, [nativeCapture, clearNativeCapture, status, budget.created, editingId, page]);
  useEffect(() => {
    function openBoard(event: Event) {
      const id = (event as CustomEvent<string>).detail;
      const forward = () => setTimeout(() => window.dispatchEvent(new CustomEvent("fenu:open-card", { detail: id })), 0);
      if (page === "home" && !checkInView) {
        forward();
        return;
      }
      if (editingId && !window.confirm("Open the board and discard these unsaved edits?")) {
        delete (window as typeof window & { fenuPendingCard?: string }).fenuPendingCard;
        return;
      }
      goRef.current("home");
      forward();
    }
    window.addEventListener("fenu:open-board", openBoard);
    return () => window.removeEventListener("fenu:open-board", openBoard);
  }, [page, editingId, checkInView]);
  useEffect(() => {
    function openAiConnector() {
      if (editingId && !window.confirm("Open AI services and discard these unsaved edits?")) return;
      goRef.current("connect");
    }
    window.addEventListener("fenu:open-ai", openAiConnector);
    return () => window.removeEventListener("fenu:open-ai", openAiConnector);
  }, [editingId]);
  function openExpense(expense: Expense, trigger?: HTMLButtonElement) {
    if (editingId === expense.id) {
      spendingForm.current?.scrollIntoView({ block: "start" });
      spendingForm.current?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (editingId && !window.confirm("Switch entries and discard these unsaved edits?")) return;
    if (entriesSegment === "Income") setEntriesSegment("All");
    // Opening an entry is not consent to the pending learn offer.
    setLearnPayee(null);
    setAddingEntry(false);
    if (!editingId) {restoreAddingEntry.current=addingEntry;newEntryDraft.current = draft;newRepeatDraft.current=repeatDraft;newCategoryManual.current=categoryManual;newReceiptDraft.current=receiptDraft;}
    receiptBaseline.current = JSON.stringify(expense);
    setReceiptDraft({ids: [...(expense.receiptIds ?? [])], assets: []});
    setReceiptSaveError('');setPhotoBusy(false);
    editingTrigger.current = trigger ?? null;
    setEditingId(expense.id);
    setConfirmRemoval(false);
    setConfirmStop(false);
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
    setAddingEntry(restoreAddingEntry.current);
    restoreAddingEntry.current=false;
    setConfirmRemoval(false);
    setConfirmStop(false);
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
  // The AI corner's badge counts everything waiting on the reader: drafts in To check (month-close drafts
  // included), queued activity, and Check-ins. A month-close alert is the same item as its To check draft,
  // so only the bill and category alerts add to the total.
  const aiCornerCount = queue.count + activity.queued + checkIns.alerts.filter(alert => alert.kind !== "month-close").length;
  function openAiCorner() {
    if (!budget.created) { go("connect"); return; }
    setAiCornerOpen(true);
  }
  function openAi() {
    if (!budget.created) { go("connect"); return; }
    if (queue.count > 0) {
      go("home");
      setCapture("queue");
      return;
    }
    setAgentInput({ prompt: "" });
  }
  function restoreQuickAddHandoffFocus() {
    requestAnimationFrame(() => {
      if (document.querySelector("dialog.quick-add-dialog[open]")) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && active !== document.documentElement && active.isConnected) return;
      const add = [...document.querySelectorAll<HTMLElement>(".tcb-add")].find((el) => el.getClientRects().length > 0);
      const heading = titleRef.current ?? document.querySelector<HTMLElement>("#main h1");
      if (heading) heading.tabIndex = -1;
      (add ?? heading)?.focus({ preventScroll: true });
    });
  }
  function openQuickAdd(categoryId?: string) {
    if (!budget.created) return;
    if (!categoryId && performance.now() < launchQuietUntil.current) return;
    setQuickAdd((current) => ({ key: (current?.key ?? 0) + 1, categoryId: categoryId || null }));
  }
  function commitQuickAdd(input: QuickAddInput) {
    let next: Budget;
    const id = nextLedgerId("expense", observedLedgerIds("expense", budget), budget.idAlignment, budget.period);
    try {
      next = applyQuickAdd(budget, { ...input, id, date: quickAddDate(budget) });
    } catch (error) {
      return error instanceof Error ? error.message : "Could not save this spend.";
    }
    const delta = leftToSpendDelta(budget, next);
    const saved = setBudget(next);
    launchQuietUntil.current = performance.now() + 400;
    dismissQuickAddUrlLaunch();
    setQuickAdd(null);
    restoreQuickAddHandoffFocus();
    setSpendPulse({ delta, left: totals(next).left, token: Date.now() });
    setRemovalUndo(null);
    setRestoredAnnouncement("");
    setSpendUndo({ id, left: totals(next).left, budgetSet: next.budgetSet !== false });
    if (!saved) notify("Saved on this page only. Download a book backup before leaving.", "error");
    return null;
  }
  function focusAfterSnackbar() {
    const heading = entriesHeading.current?.isConnected
      ? entriesHeading.current
      : titleRef.current?.isConnected
        ? titleRef.current
        : document.querySelector<HTMLElement>("#main h1");
    heading?.focus({ preventScroll: true });
  }
  function snackbarHasFocus() {
    return quickAddNotice.current?.contains(document.activeElement) ?? false;
  }
  function undoSpend() {
    if (!spendUndo) return;
    const inside = snackbarHasFocus();
    const next = undoQuickAdd(budget, spendUndo.id);
    setBudget(next);
    setSpendPulse({ delta: leftToSpendDelta(budget, next), left: totals(next).left, token: Date.now() });
    setSpendUndo(null);
    if (inside) focusAfterSnackbar();
  }
  function expireSnackbar(clear: () => void) {
    const inside = snackbarHasFocus();
    clear();
    if (inside) focusAfterSnackbar();
  }
  function openNewEntry() {
    if (editingId && !window.confirm("Add a new entry and discard these unsaved edits?")) return;
    if (editingId) closeExpense(false);
    setLearnPayee(null);
    setAddingEntry(true);
    requestAnimationFrame(() => {
      spendingForm.current?.scrollIntoView({ block: "start" });
      spendingForm.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  function deleteExpense() {
    if (!editingId) return;
    const index = budget.expenses.findIndex((entry) => entry.id === editingId);
    const expense = budget.expenses[index];
    if (!expense) return;
    const saved = setBudget((current) => removeExpense(current, expense.id));
    closeExpense(false);
    setSpendUndo(null);
    setRestoredAnnouncement("");
    setRemovalUndo({ expense: structuredClone(expense), index });
    if (!saved) notify("Entry removed on this page only. Download a book backup before leaving.", "error");
  }
  useEffect(() => {
    if (!todayDeepLink) return;
    setTodayView(todayDeepLink.view);
    setAppliedTodayDeepLink({ level: todayDeepLink.level, categoryId: todayDeepLink.categoryId, bucket: todayDeepLink.bucket });
    setPage("home");
    clearTodayDeepLink();
  }, [todayDeepLink, clearTodayDeepLink, setPage]);
  function selectDefaultTodayView(next: TodayView) {
    const saved = typeof window !== "undefined" ? writeDefaultTodayView(window.localStorage, next) : next;
    setDefaultTodayView(saved);
    setTodayView(saved);
    setAppliedTodayDeepLink(null);
    if (page !== "home") go("home");
  }
  function removeExpenseDirectly(expense: Expense) {
    const index = budget.expenses.findIndex((entry) => entry.id === expense.id);
    if (index === -1) return;
    const saved = setBudget((current) => removeExpense(current, expense.id));
    setSpendUndo(null);
    setRestoredAnnouncement("");
    setRemovalUndo({ expense: structuredClone(expense), index });
    if (!saved) notify("Entry removed on this page only. Download a book backup before leaving.", "error");
  }
  function moveExpenseCategory(expense: Expense, targetCategoryId: string) {
    if (!targetCategoryId || targetCategoryId === expense.categoryId) return;
    const targetName = budget.categories.find((c) => c.id === targetCategoryId)?.name ?? "category";
    const saved = setBudget((current) => ({
      ...current,
      expenses: current.expenses.map((entry) =>
        entry.id === expense.id ? { ...entry, categoryId: targetCategoryId } : entry
      ),
    }));
    notify(saved ? `Moved ${expense.description} to ${targetName}.` : "Moved on this page only. Download a book backup before leaving.", saved ? "success" : "error");
  }
  function undoRemoval() {
    if (!removalUndo) return;
    const { expense, index } = removalUndo;
    let saved = false;
    try {
      saved = Boolean(setBudget((current) => restoreRemovedExpense(current, expense, index)));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not bring that entry back.", "error");
      return;
    }
    restoreFocus.current = expense.id;
    setRemovalUndo(null);
    setRestoredAnnouncement(`${expense.description} is back in your book.`);
    if (!saved) notify("Brought back on this page only. Download a book backup before leaving.", "error");
  }
  function updateCategory(id: string, patch: Partial<Category>) {
    setBudget((b) => editCategory(b, id, patch));
  }
  function create(
    details: Pick<Budget, "name" | "total" | "profile" | "period" | "startDate" | "endDate">,
    destination: Page = "home",
  ) {
    const saved = setBudget(editBudgetDetails(budget, details));
    notify(
      saved
        ? "Budget details saved. Today is ready."
        : "Budget details are not saved. Download a book backup before leaving.",
      saved ? "success" : "error",
    );
    go(destination);
  }
  async function restoreJsonBackup(file: File | undefined) {
    if (!file) return false;
    try {
      if (file.size > 5_000_000) throw new Error("Choose a JSON backup smaller than 5 MB.");
      const text = await file.text();
      parseJsonBackup(text);
      if (!window.confirm("Replace the books on this device with this JSON backup? You can undo right after.")) return false;
      const result = replaceBooksFromJson(text);
      discardQuickAddUrlLaunchAfterRestore();
      go("books");
      if (result.saved) {
        setJsonRestoreUndo(result.undo);
        setJsonBackupStatus("Books restored from the JSON backup.");
        notify("Books restored from the JSON backup.");
      } else {
        setJsonBackupStatus("JSON backup is not saved. Keep this page open and download all books.");
        notify("JSON backup is not saved. Keep this page open and download all books.", "error");
      }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not open this JSON backup.";
      setJsonBackupStatus(message);
      notify(message, "error");
      return false;
    }
  }
  function undoJsonBackupRestore() {
    if (!jsonRestoreUndo) return;
    const restored = undoJsonRestore(jsonRestoreUndo);
    setJsonRestoreUndo(null);
    setJsonBackupStatus(restored ? "Restore undone. Your previous books are back." : "Could not undo this restore. Download all books before leaving.");
    notify(restored ? "Restore undone. Your previous books are back." : "Could not undo this restore.", restored ? "success" : "error");
  }
  async function jsonBackup() {
    if (jsonBackupBusy) return;
    setJsonBackupBusy(true);
    setJsonBackupStatus("");
    try {
      const name = backupFileName();
      const content = createJsonBackup(bookStorage, library);
      if (await download(content, name, "application/json")) {
        noteJsonBackup();
        setJsonBackupStatus(`Backup ready: ${name}`);
        notify(`Backup ready: ${name}`);
      } else {
        setJsonBackupStatus("Could not save this JSON backup. Try again.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not prepare this JSON backup. Try again.";
      setJsonBackupStatus(message);
      notify(message, "error");
    } finally {
      setJsonBackupBusy(false);
    }
  }
  async function restore(file: File | undefined) {
    if (!file) return false;
    if (file.name.toLowerCase().endsWith(".fenu.json")) {
      return restoreJsonBackup(file);
    }
    try {
      const full = !file.name.toLowerCase().endsWith('.md');
      if (file.size > (full ? 250_000_000 : 5_000_000))
        throw new Error(full ? 'Choose a full backup smaller than 250 MB.' : 'Choose a Markdown backup smaller than 5 MB.');
      if (recovery && !window.confirm("Add these books to a recovered library? Download the saved copy first. The unreadable original will also be retained on this device.")) return false;
      const text = await file.text();
      const archive = full ? await parseReceiptBackup(text) : null;
      const saved = archive ? await book.restoreReceiptBooks(archive.markdown, archive.assets) : restoreBooks(text);
      discardQuickAddUrlLaunchAfterRestore();
      go("books");
      notify(
        saved
          ? `Backup added as new books. Your other projects are unchanged.${!full ? ' Markdown does not include photo files.' : ''}`
          : "Backup is not saved. Keep this page open and download all books.",
        saved ? "success" : "error",
      );
      return true;
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not open this backup.",
        "error",
      );
      return false;
    }
  }
  const markdownBackupAll = async () => {
    if (await download(serializeLibrary(library), 'fenu-library.md')) noteJsonBackup();
  };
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
      if (await download(content, all ? 'fenu-all-books.fenu' : 'fenu-project.fenu', 'application/json'))
        noteJsonBackup();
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
    if (!saved) notify("Project is open on this page only. Download all books before leaving.", "error");
  }
  async function addExpense(e: FormEvent) {
    e.preventDefault();
    if (savingReceipt || photoBusy) return;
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
      id: editingId??nextLedgerId("expense", observedLedgerIds("expense", budget), budget.idAlignment, budget.period),
      history: editingExpense?.history??[draft.status],
    };
    let saved;
    const photoChanges = receiptDraft.assets.length > 0 || JSON.stringify(receiptDraft.ids) !== JSON.stringify(editingExpense?.receiptIds ?? []);
    try {
      const baseline = receiptBaseline.current;
      const saveEntry = (b: Budget) => {
        if (editingId && (b.id !== budget.id || periodId(b) !== periodId(budget) || JSON.stringify(b.expenses.find(e => e.id === editingId)) !== baseline))
          throw new Error('This entry changed while you were editing. Cancel and reopen it before saving. Your draft is still here.');
        return saveRepeatingEntry(b, expense, {...repeatDraft, startDate: draft.date});
      };
      if (photoChanges) {
        setSavingReceipt(true);
        const assets = await receiptAssetsForSave(budget, expense.id, receiptDraft.ids, receiptDraft.assets.map(a => ({...a, meta: {...a.meta, entryId: expense.id}})));
        saved = await book.saveReceiptEntry(b => setEntryReceipts(saveEntry(b), expense.id, receiptDraft.ids, assets.map(a => a.meta)), assets, budget.id, periodId(budget));
      } else if (editingId && book.status === "saved" && navigator.locks) {
        setSavingReceipt(true);
        await book.saveExpenseEdit(saveEntry, budget.id, periodId(budget));
        saved = true;
      } else saved=setBudget(saveEntry);
    }
    catch(error){const message=error instanceof Error?error.message:'Could not save this entry. Your draft is still here.';setReceiptSaveError(message);notify(message,'error');return;}
    finally {setSavingReceipt(false);}
    let dismissed=quietPayees.current.has(normalizePayee(expense.payee));
    try {dismissed ||= isPayeeOfferDismissed(sessionStorage,budget,expense.payee??'');} catch {/* Keep the in-page dismissal if session storage is unavailable. */}
    setLearnPayee(saved&&!dismissed&&shouldOfferRule(budget,expense,categoryManual)?{payee:expense.payee!,categoryId,description:expense.description,amount,date:expense.date,status:expense.status}:null);
    if(editingId)closeExpense();
    else {setDraft({...draft,payee:'',description:'',amount:'',notes:'',categoryId:''});setRepeatDraft({frequency:'none',endDate:'',scope:'this'});setReceiptDraft(emptyReceiptDraft());}
    setCategoryManual(editingId?newCategoryManual.current:false);
    notify(
      saved
        ? `${expense.description} saved as ${expense.status}.${repeatDraft.frequency!=='none'?' Future repeats start Planned.':''}`
        : `${expense.description} added on this page only. Download a book backup before leaving.`,
      saved ? "success" : "error",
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
  async function exportFinance() {
    if (await download(csvText(budget, plan), "budget-finance.csv", "text/csv;charset=utf-8")) notify("Finance CSV exported.");
  }
  function applyReceiptScan(scan: ReceiptExtraction) {
    setDraft(current => autofillReceiptEntry(current, scan));
    notify('Receipt scan added to this unsaved draft. Check duplicates, category and stage before saving.', 'info');
  }

  const periodControls = (budget.created&&page==="plan"&&<PeriodSwitcher budget={budget} onSettings={()=>go('settings')} onStart={()=>go('carryover')} onOpen={(id,dates)=>{
      if((editingId||draft.description.trim()||draft.amount||draft.notes.trim()||receiptDraft.ids.length||receiptDraft.assets.length||photoBusy||savingReceipt)&&!window.confirm('Switch periods and discard these unsaved edits?'))return false;
      try {const saved=setBudget(b=>openPeriod(b,id,dates));if(!saved)notify('This period is open on this page only. Download all books before leaving.','error');return true;}
      catch(error){notify(error instanceof Error?error.message:'Could not open this period.','error');return false;}
    }}/>);
  const header = (title: string, subtitle: string, action?: ReactNode) => (
    <header className="page-heading">
      <div>
        {(page === "plan" || page === "spend") && <p className="workspace-eyebrow">{subtitle}</p>}
        <h1 tabIndex={-1} ref={titleRef}>
          {title}
        </h1>
        {page !== "plan" && page !== "spend" && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  );
  const todayHeading = <BoardHeading shortPeriod={shortPeriodLabel} />;
  const todayAskAi = <AskYourAi compact budget={budget} onNotify={notify} onStage={stageAiSuggestions}/>;
  const todayBackupNudge = <BackupNudge sample={Boolean(budget.sample)} created={Boolean(budget.created)} busy={jsonBackupBusy} onSave={() => void jsonBackup()} onLater={dismissBackupNudge} />;
  const todayExtras = <>
                        <div className="tc-extras-actions">
                          <button type="button" onClick={() => setCapture("choose")}>Capture</button>
                          <button type="button" aria-label={queue.count > 0 ? `To check ${queue.count}` : "To check"} onClick={() => setCapture("queue")}>To check {queue.count > 0 && <span>{queue.count}</span>}</button>
                          <CheckInsBoard alerts={checkIns.alerts} lastDelivery={checkIns.lastDelivery} error={checkIns.error || (queue.monthClose?.length ? "" : monthCloseError)} onOpen={openCheckIn} onSettings={() => openCheckIn("quiet")} />
                        </div>
                        {todayBackupNudge}
                      </>;
  const nodeData = useMemo(
    () => buildNodeData(budget, { pendingInbox: queue.count + activity.queued }),
    [budget, queue.count, activity.queued],
  );
  function finishOnboarding(seed: BookSeed) {
    const { bookName: firstName, project, nodes } = bookFromSeed(seed);
    const saved = libraryAction({ type: "book", name: firstName, project });
    if (saved) writeNodeLayout(bookStorage, project.id, nodes);
    setDraft({payee:"",description:"",amount:"",categoryId:"",status:"paid",date:localDate(),notes:""});
    setCategoryManual(false);setLearnPayee(null);
    go("home");
    notify(saved ? "Your book is ready. Welcome to your board." : "Book created on this page only. Download all books before leaving.", saved ? "success" : "error");
  }
  const needsBudget = !budget.created && !["start", "books", "activity", "profile"].includes(page);
  const firstRun = !budget.created && library.books.length === 0 && page === "start";
  const hideFirstRunChrome = firstRun && status === "saved";
  const currentBook = library.books.find(book => book.projects.some(project => project.id === budget.id));
  const plan = library.profile.plan ?? "Free";
  const reportCustom = page === "report" ? reportCustomization(budget, plan) : [];
  const notification = toast && page !== "spend" && (
    <div
      className={`toast toast-${toast.kind}${page === "start" ? " setup-toast" : ""}`}
      role={toast.kind === "error" ? "alert" : "status"}
    >
      {toast.kind==="info"?<Icon name="info" size={18}/>:<SignalIcon kind={toast.kind==="success"?"confirmed":"error"} size={18}/>}
      {toast.text}
      {toast.kind === "error" && (
        <button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast(null)}>
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
  function saveAccount(action: LibraryAction, success: string) {
    try {
      if (!libraryAction(action)) return "Could not save this change to this device.";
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
      if (await download(folioMarkdown(snapshot), `TabCheck-${project.id}.md`)) notify("Export ready.");
      return;
    }
    try {
      await saveFile(format === "zip" ? folioTables(snapshot) : folioWorkbook(snapshot),
        `TabCheck-${project.id}.${format}`, format === "zip" ? "application/zip" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      notify("Export ready.");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) notify("Could not export this project. Please try again.", "error");
    }
  }
  return (
    <SpendPulseProvider pulse={spendPulse}>
    <div className={`app-shell project-app-shell${page === "home" ? " board-page" : ""}${hideFirstRunChrome ? " first-run" : " has-chrome"}${checkInDestination || (activeCapture === "queue" && queue.monthClose?.length) ? " check-in-page" : ""}${spendUndo || removalUndo ? " has-undo-snackbar" : ""}`} inert={status === "loading" ? true : undefined}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {hideFirstRunChrome ? null : (
        <TopChrome
          bookName={budget.created ? budget.name : "Books"}
          aiInboxCount={aiCornerCount}
          onOpenAi={openAiCorner}
          onOpenBookSwitcher={() => (budget.created ? setSwitcherOpen(true) : go("books"))}
          onOpenProfile={() => go("profile")}
          profileInitial={library.profile.name ? initials(library.profile.name) : undefined}
        />
      )}
      <div className="main-column">
        {status === "loading" && <p role="status" className="opening-book">Opening book…</p>}
        <main id="main" tabIndex={-1}>
          {page !== "start" && notification}
          <div className="quick-add-announce" ref={quickAddNotice} aria-live="polite" aria-atomic="true">
            {removalUndo || spendUndo ? (
              <div className="quick-add-snackbar-dock">
                {removalUndo ? (
                  <QuickAddSnackbar key={removalUndo.expense.id} text={removalUndoText(removalUndo.expense)} onUndo={undoRemoval} onExpire={() => expireSnackbar(() => setRemovalUndo(null))} focusUndo />
                ) : spendUndo ? (
                  <QuickAddSnackbar key={spendUndo.id} left={spendUndo.left} budgetSet={spendUndo.budgetSet} onUndo={undoSpend} onExpire={() => expireSnackbar(() => setSpendUndo(null))} />
                ) : null}
              </div>
            ) : restoredAnnouncement ? (
              <p className="sr-only">{restoredAnnouncement}</p>
            ) : null}
          </div>
          <AiActionCard {...activity} />
          {paymentHere && <PayPartSheet budget={budget} entry={paymentHere.entry} onClose={() => setPayment(null)} onSave={async review => {
            await book.savePartPayment(review);
            setPaymentUndo({id: review.id, projectId: review.projectId, period: review.period, amount: review.amount, remaining: review.remaining});
            setPayment(null);
          }}/>}
          {undoHere && <div className="payment-undo" role="status"><p>Recorded {money(undoHere.amount)} · {money(undoHere.remaining)} remaining.</p><button type="button" className="outline-button" disabled={undoingPayment} onClick={() => void undoPayment()}>Undo payment</button></div>}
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
          {storageError && (
            <div className="error" role="alert">
              <p>{error}</p>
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
          {page === "start" && notification}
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
              {page === "start" && (firstRun && guidedSetup
                ? <OnboardingFlow onDone={finishOnboarding} />
                : firstRun
                ? <>
                    <button type="button" className="first-run-guided-link" onClick={() => setGuidedSetup(true)}>Guided setup</button>
                    <FirstRunSetup actor={library.profile.name} ready={status === "saved"} pendingLaunch={heldQuickAddLaunch} onExample={() => { setBudget(exampleBudget()); go("home"); }} onRestore={file => { void restore(file); }} onCreate={(name, project) => {
                  const saved = libraryAction({type:"book",name,project});
                  const holdQuickAdd = pendingQuickAddUrlLaunch();
                  setDraft({payee:"",description:"",amount:"",categoryId:"",status:"paid",date:localDate(),notes:""});
                  setCategoryManual(false);setLearnPayee(null);
                  go("home");
                  if (!(saved && holdQuickAdd)) notify(saved ? "Your project is ready. Welcome to your board." : "Project created on this page only. Download all books before leaving.", saved ? "success" : "error");
                }} />
                  </>
                : <BookSetup key={setupBookId || "new-book"} book={library.books.find(book => book.id === setupBookId)} actor={library.profile.name} onCancel={() => go("books")} onExample={() => { setBudget(exampleBudget()); go("home"); }} onCreate={(name, project) => {
                const saved = libraryAction(setupBookId ? {type:"project",bookId:setupBookId,project} : {type:"book",name,project});
                setDraft({payee:"",description:"",amount:"",categoryId:"",status:"paid",date:localDate(),notes:""});
                setCategoryManual(false);setLearnPayee(null);
                go("home");
                notify(saved ? "Your project is ready. Welcome to your board." : "Project created on this page only. Download all books before leaving.", saved ? "success" : "error");
              }} />)}
              {page === "books" && <BooksPage library={library} currentBookId={membersBookId} onNewBook={() => newBook()} onNewProject={id => newBook(id)} onOpen={selectProject}
                onRestore={restore} onBackup={backupAll} onMarkdown={markdownBackupAll} backupBusy={backupBusy}
                onJsonBackup={() => void jsonBackup()} onJsonRestore={file => void restoreJsonBackup(file)} onJsonRestoreUndo={undoJsonBackupRestore}
                jsonBackupBusy={jsonBackupBusy} jsonBackupStatus={jsonBackupStatus} jsonRestoreUndo={Boolean(jsonRestoreUndo)}
                onAddMember={(bookId, name, role) => saveAccount({ type: "member", bookId, name, role }, "Member added.")}
                onExport={exportProject} onReport={id => selectProject(id, "report")} onProjectBackup={(project, scope) => void fullBackup(false, project, scope)} />}
              {page === "connect" && <AiServicesPage pack={buildAiReadyPack(budget)} book={budget} backLabel={connectReturn === "profile" ? "Settings" : "Today"} onClose={() => go(connectReturn === "connect" ? "profile" : connectReturn)}
                onNotify={notify} onStage={stageAiSuggestions} />}
              {page === "activity" && <ActivityPage library={library} currentBook={currentBook} drafts={activityDrafts} onBoard={()=>go("home")}/>}
              {page === "profile" && <ProfilePage library={library} currentBook={currentBook} budget={budget} todayView={defaultTodayView} onTodayView={selectDefaultTodayView}
                onName={name => showAccountResult(saveAccount({ type: "profile", name }, "Local profile saved."))}
                onPlan={plan => showAccountResult(saveAccount({ type: "plan", plan }, `${plan} plan selected.`))}
                onCustomize={(projectId, values) => saveAccount({ type: "customize", projectId, values }, "Codes and colors saved.")}
                onMembers={bookId => go("books", bookId)}
                onConnect={() => go("connect")}
                onBooks={() => go("books")}
                onActivity={() => go("activity")}
                desktopMcpOn={Boolean(desktopMcpToken)} desktopMcpMessage={desktopMcpToken ? desktopMcpMessage : ""}
                setDesktopMcpToken={setDesktopMcpToken} />}
              {backupError && <p role="alert" className="error receipt-save-error">{backupError}</p>}
              {page === 'carryover' && <>{header(budget.budgetSet===false?`Start from ${sourcePeriod?budgetMonth(sourcePeriod).replace(/ \d{4}$/,''):'previous month'}`:'Review carryover',`${budget.name} · ${periodLabel} · USD`,<button className="outline-button" onClick={()=>go('home')}>Back to board</button>)}<BudgetStartReview budget={budget} onCancel={()=>go('home')} onConfirm={proposal=>{
                try {const saved=setBudget(b=>confirmBudgetStart(b,proposal));go('home');notify(saved?'Budget approved. Today is ready.':'Approved on this page only. Download all books before leaving.',saved?'success':'error');return null;}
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
                      <button className="secondary" onClick={()=>{go("plan");setPlanEditor("allocations");}}>Edit category allocations</button>
                      <IdAlignmentForm budget={budget} onSave={value=>{
                        try {
                          const saved=setBudget(b=>editIdAlignment(b,value));
                          notify(saved?'Entry ID alignment saved. Existing IDs are unchanged.':'Saved on this page only. Download all books before leaving.',saved?'success':'error');
                          return null;
                        } catch(error) {return error instanceof Error?error.message:'Could not save this ID alignment.';}
                      }}/>
                      {sourcePeriod&&<div className="carryover-actions"><button className="outline-button" onClick={()=>go('carryover')}>{budget.budgetSet===false?'Start from previous month':'Review carryover'}</button></div>}
                      {origin&&<p className="carryover-origin">{origin.changed?`${budgetMonth(origin.source)} changed — review carryover. Approved amounts stay unchanged.`:`Includes ${money(origin.amount)} carryover from ${budgetMonth(origin.source)}. This is a budget adjustment, not income or spending.`}</p>}
                      {budget.notes && <details className="book-backup"><summary>Earlier project notes</summary><p>Preserved from your existing book. Copy relevant details into an entry’s note; nothing has been assigned or removed automatically.</p><div className="markdown-preview">{renderMarkdownDocument(budget.notes)}</div></details>}
                    </aside>
                  </div>
                </>
              )}
              {page === "plan" && (
                <div className="workspace-content workspace-plan">
                  {header(
                    "Plan",
                    budget.name,
                    periodControls,
                  )}
                  <div className="plan-overview">
                    <div className="plan-column">
                      <section className="paper">
                        <div className="section-heading"><h2>Budget for this period</h2><div className="plan-budget-actions"><button className="outline-button" onClick={() => setPlanEditor("budget")}>Edit budget</button><button className="outline-button" onClick={() => go("settings")}>Budget settings</button></div></div>
                        <dl className="plan-budget-values"><div><dt>Approved</dt><dd className="money">{budget.budgetSet === false ? "Not set" : money(budget.total)}</dd></div><div><dt>{totals(budget).left < 0 ? "Over by" : "Left to spend"}</dt><dd className="money">{budget.budgetSet === false ? "Not set" : money(Math.abs(totals(budget).left))}</dd></div></dl>
                      </section>
                      <section className="paper">
                        <div className="section-heading"><h2>Categories &amp; allocations</h2><button className="outline-button" onClick={() => setPlanEditor("allocations")}>Edit allocations</button></div>
                        {budget.categories.length ? <dl className="plan-allocations">{budget.categories.map(category => <div key={category.id}><dt>{category.name}</dt><dd className="money">{money(category.amount)}</dd></div>)}</dl> : <p>No categories allocated.</p>}
                      </section>
                      <section className="paper" id="plan-committed">
                        <div className="section-heading"><h2>Bills still to pay</h2></div>
                        <div className="plan-commitments">
                          {budget.expenses.filter(entry => entry.status === "committed").length ? budget.expenses.filter(entry => entry.status === "committed").map(entry => (
                            <div className="plan-commitment-row" key={entry.id}>
                              <button type="button" className="plan-commitment-main" onClick={() => { go("spend"); openExpense(entry); }}>
                                <span><strong>{entry.description}</strong><small>{budget.categories.find(category => category.id === entry.categoryId)?.name ?? "Uncategorised"} · {displayDate(entry.date)} · Committed</small></span>
                                <strong className="money">{money(entry.amount)}</strong>
                              </button>
                              <div className="plan-commitment-actions">
                                <button type="button" className="outline-button" aria-label={`Pay part of ${entry.description}`} onClick={() => openPayment(entry)}>Pay part</button>
                                <button type="button" className="outline-button" onClick={() => {
                                  const saved = change(advanceExpense(budget, entry.id), `${entry.description} marked paid`);
                                  notify(saved ? "Updated. Your totals now reflect the new status." : "Updated on this page only. Download a book backup before leaving.", saved ? "success" : "error");
                                }}>Mark as paid</button>
                              </div>
                            </div>
                          )) : <p>No bills still to pay.</p>}
                        </div>
                      </section>
                      <section className="paper" id="plan-planned">
                        <div className="section-heading"><h2>Planned spends</h2></div>
                        <div className="plan-commitments">
                          {budget.expenses.filter(entry => entry.status === "planned").length ? budget.expenses.filter(entry => entry.status === "planned").map(entry => (
                            <div className="plan-commitment-row" key={entry.id}>
                              <button type="button" className="plan-commitment-main" onClick={() => { go("spend"); openExpense(entry); }}>
                                <span><strong>{entry.description}</strong><small>{budget.categories.find(category => category.id === entry.categoryId)?.name ?? "Uncategorised"} · {displayDate(entry.date)} · Planned</small></span>
                                <strong className="money">{money(entry.amount)}</strong>
                              </button>
                              <div className="plan-commitment-actions">
                                <button type="button" className="outline-button" onClick={() => {
                                  const saved = change(advanceExpense(budget, entry.id), `${entry.description} marked committed`);
                                  notify(saved ? "Updated. Your totals now reflect the new status." : "Updated on this page only. Download a book backup before leaving.", saved ? "success" : "error");
                                }}>Mark as committed</button>
                              </div>
                            </div>
                          )) : <p>No planned spends.</p>}
                        </div>
                      </section>
                    </div>
                    <div className="plan-column">
                      <section className="paper">
                        <div className="section-heading"><h2>Income streams</h2><button className="outline-button plan-income-assist" type="button" onClick={() => setAgentInput({ prompt: "Create expected income entries and explanatory notes for this project’s income stream." })}>AI assist</button></div>
                        {budget.incomeEntries?.length ? budget.incomeEntries.map(entry => {
                          const rule = budget.repeatRules?.find(rule => rule.id === entry.repeatId);
                          return <button key={entry.id} type="button" className="plan-stream-row" onClick={() => setStreamEdit({ id: entry.id, value: entry.stream ?? "", error: "" })}>
                            <span><strong>{entry.stream || entry.description}</strong><small>{rule?.frequency ?? "As received"}</small></span><span>Edit <span aria-hidden="true">›</span></span>
                          </button>;
                        }) : <p>No income recorded this period.</p>}
                      </section>
                      <section className="paper" id="plan-repeats">
                        <div className="section-heading"><h2>Carry over &amp; repeats</h2></div>
                        {sourcePeriod ? <button type="button" className="plan-stream-row" onClick={() => go("carryover")}><span><strong>Carry over</strong><small>{origin ? "On for this period" : "Off for this period"}</small></span><span>Review carryover <span aria-hidden="true">›</span></span></button> : <div className="plan-info-row"><strong>Carry over</strong><small>{origin ? "On for this period" : "Off for this period"}</small></div>}
                        {!!budget.budgetOrigins?.length&&<details className="carryover-history"><summary>Budget approval history</summary><ol>{budget.budgetOrigins.map(a=><li key={a.id}>{displayDate(a.at.slice(0,10))}: base <span className="money">{money(a.baseTotal)}</span> + carryover <span className="money">{money(a.total-a.baseTotal)}</span> = <span className="money">{money(a.total)}</span>. Source: {budgetMonth(a.source)}. Earlier approval kept unchanged.</li>)}</ol></details>}
                        <div className="plan-info-row"><strong>Repeats</strong>{budget.repeatRules?.length ? budget.repeatRules.map(rule => <small key={rule.id}>{rule.description} · {rule.frequency}</small>) : <small>No repeating entries</small>}</div>
                      </section>
                    </div>
                  </div>
                  {planEditor === "budget" && <WorkspaceSheet title="Edit budget" onClose={() => setPlanEditor(null)}><BudgetForm initialBudget={budget} onSave={details => create(details, "plan")}/></WorkspaceSheet>}
                  {streamEdit && <WorkspaceSheet title="Edit income stream" onClose={() => setStreamEdit(null)}>
                    <form className="stream-edit-form" onSubmit={event => {
                      event.preventDefault();
                      try {
                        const next = editIncome(budget, streamEdit.id, { stream: streamEdit.value });
                        const saved = next === budget || setBudget(next);
                        setStreamEdit(null);
                        notify(saved ? "Income stream saved." : "Income changed on this page only. Download a book backup before leaving.", saved ? "success" : "error");
                      } catch (error) {
                        setStreamEdit({ ...streamEdit, error: error instanceof Error ? error.message : "Could not update this income stream." });
                      }
                    }}>
                      <p>{budget.incomeEntries?.find(entry => entry.id === streamEdit.id)?.description}</p>
                      <label className="field">Stream name<input maxLength={80} value={streamEdit.value} onChange={event => setStreamEdit({ ...streamEdit, value: event.target.value })}/></label>
                      {streamEdit.error && <p role="alert">{streamEdit.error}</p>}
                      <button type="submit" className="primary">Save stream</button>
                    </form>
                  </WorkspaceSheet>}
                  {planEditor === "allocations" && <WorkspaceSheet title="Category allocations" onClose={() => setPlanEditor(null)} className="allocation-sheet"><div className="content-grid">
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
                          notify(
                            saved
                              ? "Your category plan is saved."
                              : "Your plan is not saved. Download a book backup before leaving.",
                            saved ? "success" : "error",
                          );
                          setPlanEditor(null);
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
                        onClick={() => setPlanEditor("budget")}
                      >
                        Edit total budget <Icon name="arrow" size={17} />
                      </button>
                    </aside>
                  </div></WorkspaceSheet>}
                </div>
              )}
              {page === "spend" && (
                <div className="workspace-content workspace-entries">
                  <IncomePage budget={budget} setBudget={setBudget} notify={notify} showBalance={entriesSegment === "Income"} hidden={entriesSegment === "Spent"} renderHeader={addIncome => <>
                  {header(
                    "Insights",
                    budget.name,
                    addIncome,
                  )}
                  <InsightsSummary budget={budget}/>
                  <div className="insights-share-row"><AskYourAi compact shareSnapshot budget={budget} onNotify={notify} onStage={stageAiSuggestions}/></div>
                  <div className="insights-toolbar">
                    <button type="button" className="insights-filters-toggle" aria-label="Filters" aria-expanded={insightsFiltersOpen} aria-controls="insights-filters" onClick={() => setInsightsFiltersOpen(open => !open)}>
                      Filters
                      {(entriesSegment !== "All" || entryFilter !== "all" || selectedEntryDate) ? <span className="insights-filter-count" aria-hidden="true">{[entriesSegment !== "All", entryFilter !== "all", Boolean(selectedEntryDate)].filter(Boolean).length}</span> : null}
                    </button>
                    {entriesSegment !== "Income" && <button type="button" className="primary" onClick={openNewEntry}>Add entry</button>}
                  </div>
                  {insightsFiltersOpen && <div id="insights-filters" className="insights-filters-panel">
                    <div role="group" aria-label="Entry type" className="workspace-segments">
                      {(["All", "Spent", "Income"] as const).map(segment => <button type="button" key={segment} aria-pressed={entriesSegment === segment} onClick={() => setEntriesSegment(segment)}>{segment}</button>)}
                    </div>
                  </div>}
                  </>}>
                  {toast&&<div ref={entryNotice} tabIndex={-1} className={`entries-notice entries-notice-${toast.kind}`} role={toast.kind==='error'?'alert':'status'}>{toast.kind==="info"?<Icon name="info" size={18}/>:<SignalIcon kind={toast.kind==="success"?"confirmed":"error"} size={18}/>}<span>{toast.text}</span><button className="icon-button" aria-label="Dismiss notification" onClick={()=>setToast(null)}><Icon name="close" size={16}/></button></div>}
                  {entriesSegment !== "Income" && <>
                  <StatementImportHistory book={book}/>
                  <AutoSort hideToolbar={!insightsFiltersOpen} budget={budget} bookName={bookName} offer={learnPayee} onDismiss={quiet=>{if(quiet&&learnPayee){quietPayees.current.add(normalizePayee(learnPayee.payee));try{dismissPayeeOffer(sessionStorage,budget,learnPayee.payee);}catch{/* Optional session-only preference. */}}setLearnPayee(null);requestAnimationFrame(()=>spendingForm.current?.querySelector('input')?.focus({preventScroll:true}));}} save={book.saveAutoSort} disabled={storageError} actions={null}>{offerContent=>(
                  <div className={`content-grid spend-grid${addingEntry || editingId || offerContent ? "" : " entries-list-only"}`}>
                    {offerContent || (addingEntry || editingId) && <form ref={spendingForm} className="paper spending-form" onSubmit={addExpense}>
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
                      <label className="field">
                        What’s it for?
                        <input
                          required
                          maxLength={100}
                          placeholder="e.g. Weekly grocery shop"
                          value={draft.description}
                          onChange={(e) =>
                            setDraft({ ...draft, description: e.target.value })
                          }
                        />
                      </label>
                      <div className="form-pair">
                        <label className="field">
                          Amount
                          <span className="input-wrap">
                            <span>$</span>
                            <input
                              aria-label="Spending amount"
                              type="number"
                              min="0.01"
                              max="1000000000"
                              step="0.01"
                              inputMode="decimal"
                              required
                              placeholder="0.00"
                              value={draft.amount}
                              onChange={(e) =>
                                setDraft({ ...draft, amount: e.target.value })
                              }
                            />
                            <small>USD</small>
                          </span>
                        </label>
                        <label className="field">
                          Category
                          <select
                            required
                            value={
                              draftCategory
                            }
                            onChange={(e) =>
                              {setDraft({ ...draft, categoryId: e.target.value });setCategoryManual(true);}
                            }
                          >
                            {budget.categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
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
                      <label className="field date-field">
                        Date
                        <input
                          type="date"
                          required
                          value={draft.date}
                          onChange={(e) =>
                            setDraft({ ...draft, date: e.target.value })
                          }
                        />
                      </label>
                      <ReconciliationNotice entries={budget.expenses} draft={draft} excludeId={editingId} onReview={openExpense}/>
                      <label className="field">Entry note (Markdown)
                        <textarea maxLength={50000} rows={5} value={draft.notes} onChange={e=>setDraft({...draft, notes:e.target.value})} placeholder="Details, receipt reference or [[related entry]]" />
                      </label>
                      <ReceiptEditor key={editingId ?? 'new'} budget={budget} entryId={editingId ?? undefined} value={receiptDraft} onChange={value => {setReceiptDraft(value);setReceiptSaveError('');}} onBusy={setPhotoBusy} onAutofill={applyReceiptScan}/>
                      <RepeatEditor value={repeatDraft} onChange={setRepeatDraft} date={draft.date} rule={editingRule}/>
                      {editingId && (() => {
                        const record = recordProvenance(library, budget.id, editingId);
                        return record ? <RecordHistory record={record} solo={budget.profile === "Just me"} /> : null;
                      })()}
                      {editingRule&&<>
                        <div className="repeat-actions">
                          {editingExpense?.status==='planned'&&<button type="button" className="outline-button" onClick={()=>{
                            try {const saved=setBudget(b=>skipOccurrence(b,editingId!));closeExpense();notify(saved?'Occurrence skipped. Other repeats stay scheduled.':'Skipped on this page only. Download all books before leaving.',saved?'success':'error');}catch(error){notify(error instanceof Error?error.message:'Could not skip this occurrence.','error');}
                          }}>Skip this occurrence</button>}
                          <button ref={stopTrigger} type="button" className="outline-button" onClick={()=>{setConfirmStop(true);requestAnimationFrame(()=>stopHeading.current?.focus());}}>Stop repeating</button>
                        </div>
                        {confirmStop&&<section className="repeat-stop-confirmation" aria-labelledby="stop-repeat-title"><h3 id="stop-repeat-title" tabIndex={-1} ref={stopHeading}>Stop after this occurrence?</h3><p>Later Planned repeats will be removed. This entry, past history and any Committed or Paid entries stay unchanged. Unsaved edits above will not be applied.</p><div className="repeat-actions"><button type="button" className="outline-button" onClick={()=>{setConfirmStop(false);requestAnimationFrame(()=>stopTrigger.current?.focus());}}>Keep repeating</button><button type="button" className="outline-button danger-button" onClick={()=>{
                          try {const saved=setBudget(b=>stopRepeating(b,editingId!));closeExpense();notify(saved?'Repeat stopped. Previous entries and history kept.':'Stopped on this page only. Download all books before leaving.',saved?'success':'error');}catch(error){notify(error instanceof Error?error.message:'Could not stop this repeat.','error');}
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
                      {editingId && (
                        confirmRemoval ? (
                          <section className="remove-entry-confirmation" aria-labelledby="remove-entry-heading">
                            <h3 id="remove-entry-heading" ref={removalHeading} tabIndex={-1}>Remove “{budget.expenses.find((e) => e.id === editingId)?.description}”?</h3>
                            <p>It will no longer count in your totals or report. The original entry stays in your audit trail.</p>
                            <div className="remove-entry-actions">
                              <button type="button" className="secondary" onClick={() => {
                                setConfirmRemoval(false);
                                requestAnimationFrame(() => removeTrigger.current?.focus());
                              }}>Keep entry</button>
                              <button type="button" className="secondary danger-button" onClick={deleteExpense}>Yes, remove entry</button>
                            </div>
                          </section>
                        ) : (
                          <button ref={removeTrigger} type="button" className="text-button remove-entry" onClick={() => {
                            setConfirmRemoval(true);
                            requestAnimationFrame(() => removalHeading.current?.focus());
                          }}>Remove entry</button>
                        )
                      )}
                      </fieldset>
                    </form>}
                    <section className="recent-spending">
                      {insightsFiltersOpen && <>
                      <SpendingTimeline budget={budget} selectedDate={selectedEntryDate} onSelectDate={setSelectedEntryDate}/>
                      <div className="entry-filters" role="group" aria-label="Filter entries">{["all","planned","committed","paid"].map(s=><button key={s} className="outline-button" aria-pressed={entryFilter===s} onClick={()=>setEntryFilter(s)}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div>
                      </>}
                      <div className="section-heading">
                        <h2 ref={entriesHeading} tabIndex={-1}>In your book</h2>
                        <span>
                          {selectedEntryDate||entryFilter!=="all"?`${visibleExpenses.length} of `:""}{budget.expenses.length}{" "}
                          {budget.expenses.length === 1 ? "entry" : "entries"}
                        </span>
                      </div>
                      {!budget.expenses.length ? (
                        <div className="empty-state">
                          <Icon name="book" size={40} />
                          <h3>Your first entry starts here.</h3>
                          <p>
                            Big purchases, small coffees, future plans. They all
                            belong.
                          </p>
                        </div>
                      ) : !visibleExpenses.length ? (
                        <div className="empty-state">
                          <Icon name="book" size={40} />
                          <h3>No entries match this view.</h3>
                          <p>Clear the date or choose another stage filter.</p>
                          {selectedEntryDate&&<button type="button" className="outline-button" onClick={()=>setSelectedEntryDate(null)}>Clear date</button>}
                        </div>
                      ) : (
                        visibleExpenses.map((e) => (
                          <article className="expense-row" key={e.id}>
                            <button
                              type="button"
                              data-entry-id={e.id}
                              className={`expense-edit${editingId === e.id ? " is-editing" : ""}`}
                              aria-label={`Edit ${e.description}, ${money(e.amount)}, ${e.status}${entryProvenance[e.id]?`, ${entryProvenance[e.id].kind === "match" ? "matched bill" : entryProvenance[e.id].kind === "link" ? "linked payment" : "imported"} from ${entryProvenance[e.id].accountLabel}`:""}`}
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
                            {entryProvenance[e.id]&&<span className={`entry-provenance ${entryProvenance[e.id].kind}`} title={entryProvenance[e.id].bankDescription||undefined}><SignalIcon kind="paid" size={13}/>{entryProvenance[e.id].kind==='match'?'Matched bill':entryProvenance[e.id].kind==='link'?'Linked payment':'Imported'} · {entryProvenance[e.id].accountLabel}{entryProvenance[e.id].bankDescription&&<> · <span className="entry-provenance-source">{entryProvenance[e.id].bankDescription}</span></>}</span>}
                            <ReceiptCount entry={e}/>
                            <span className="expense-edit-label">{editingId === e.id ? "Editing entry" : "Edit entry"}<Icon name="arrow" size={15} /></span>
                            </button>
                            {e.status !== "paid" && <div className="expense-payment-actions">
                              <button type="button" className="outline-button" aria-label={`Pay part of ${e.description}`} disabled={editingId === e.id} onClick={() => openPayment(e)}>Pay part</button>
                              <button
                                className="text-button"
                                disabled={editingId === e.id}
                                onClick={() => {
                                  const saved = change(
                                    advanceExpense(budget, e.id),
                                    `${e.description} marked ${e.status === "planned" ? "committed" : "paid"}`,
                                  );
                                  notify(
                                    saved
                                      ? "Updated. Your totals now reflect the new status."
                                      : "Updated on this page only. Download a book backup before leaving.",
                                    saved ? "success" : "error",
                                  );
                                }}
                              >
                                {e.status === "planned"
                                  ? "Mark as committed"
                                  : "Mark as paid"}
                                <Icon name="arrow" size={15} />
                              </button>
                            </div>}
                          </article>
                        ))
                      )}
                      <p className="hint recent-hint">
                        Only paid entries count as spent. A bill stays “still to
                        pay” until you mark it paid.
                      </p>
                    </section>
                  </div>)}</AutoSort>
                  </>}
                  </IncomePage>
                </div>
              )}
              {page === "home" && checkInView === "quiet" && <QuietHoursPage settings={checkIns.settings} lastDelivery={checkIns.lastDelivery} onSave={checkIns.saveQuietHours} onBack={() => setCheckInView(null)}/>}
              {page === "home" && checkInView && checkInView !== "quiet" && <CheckInRecord alert={checkInView} budget={budget} onBack={() => setCheckInView(null)}/>}
              {activeCapture === "queue" && <ToCheck budget={budget} bookName={bookName} actor={budget.profile === "Just me" ? "you" : library.profile.name || "you"} review={queue.review} monthCloseTarget={monthCloseTarget} loadingError={queue.error} onClose={() => {setCapture(null); setMonthCloseTarget(null);}} onCategory={(draft, category) => openCheckIn({
                ...category, id: draft.id, kind: "category", target: { projectId: draft.projectId, period: draft.period, kind: "category", recordId: category.categoryId },
              })} onApprove={async ids => {
                if (!queue.review) throw new Error("Review the drafts before approving.");
                await book.approveCapture(queue.review, ids);
              }} onClassify={async (draft, categoryId) => { await book.classifyCapture(draft, categoryId); refreshDrafts(value => value + 1); }}
                onReviewCard={async (draft, review) => { await book.reviewCaptureCard(draft, review); refreshDrafts(value => value + 1); }}
                onOpenSource={openNativeSource}
                onDiscard={async draft => {
                  await book.discardCapture(draft);
                  refreshDrafts(value => value + 1);
                  if (draft.kind === "native" && draft.intake.kind === "share" && draft.intake.attached)
                    await discardNativeSource(draft.intake.id);
                }}/>}
              {activeCapture === "statement" && <StatementImport key={budget.id + periodId(budget)} book={book} onClose={() => setCapture("choose")} onStage={request => stageCapture({ kind: "statement", request })}/>}
              {(activeCapture === "choose" || activeCapture === "receipt" || activeCapture === "paste") && <CaptureSheet budget={budget} source={activeCapture} initialReceipt={activeCapture === "receipt" ? captureReceipt : undefined} onSource={setCapture} onStage={stageCapture} onClose={() => {setCapture(null);setCaptureReceipt(undefined);}} onQuickAdd={() => {setCapture(null);setCaptureReceipt(undefined);openQuickAdd();}}/>}
              {budget.created && (
                <section className="capture-board" hidden={page !== "home" || !!checkInView || activeCapture === "queue" || activeCapture === "statement" || !!breakdown}>
                  {todayView === "cards" ? (
                    <NodeToday
                      budget={budget}
                      data={nodeData}
                      onAddSpend={() => openQuickAdd()}
                      onOpenBreakdown={() => setBreakdown(emptyFilter())}
                      onOpenCategory={(categoryId) => setBreakdown(toggleCategory(emptyFilter(), categoryId))}
                      onOpenInbox={openAi}
                      heading={todayHeading}
                      extras={todayBackupNudge}
                    />
                  ) : (
                    <TabCheckToday
                      budget={budget}
                      view={todayView}
                      resetSignal={todayResetSignal}
                      initialDeepLink={appliedTodayDeepLink}
                      toCheckCount={queue.count}
                      onOpenToCheck={() => { setCapture("queue"); window.scrollTo(0, 0); }}
                      onOpenCapture={() => setCapture("choose")}
                      onOpenPlan={() => { go("plan"); setPlanEditor("allocations"); }}
                      onOpenIncome={() => { setEntriesSegment("Income"); go("spend"); }}
                      onOpenPlanned={() => { go("plan"); window.setTimeout(() => document.getElementById("plan-planned")?.scrollIntoView({ block: "start" }), 20); }}
                      onOpenRecurring={() => { go("plan"); window.setTimeout(() => document.getElementById("plan-repeats")?.scrollIntoView({ block: "start" }), 20); }}
                      onOpenPaid={() => { setEntriesSegment("Spent"); setEntryFilter("paid"); go("spend"); }}
                      onOpenCommitted={() => { go("plan"); window.setTimeout(() => document.getElementById("plan-committed")?.scrollIntoView({ block: "start" }), 20); }}
                      onStartBudget={() => { go("plan"); setPlanEditor("budget"); }}
                      onEditExpense={(expense) => { go("spend"); openExpense(expense); }}
                      onMoveExpense={moveExpenseCategory}
                      onDeleteExpense={removeExpenseDirectly}
                      heading={todayHeading}
                      askYourAi={todayAskAi}
                      extras={todayExtras}
                    />
                  )}
                </section>
              )}
              {page === "home" && budget.created && breakdown && !checkInView && activeCapture !== "queue" && activeCapture !== "statement" && (
                <BreakdownStream
                  book={budget}
                  filter={breakdown}
                  onClose={() => setBreakdown(null)}
                  onFilterChange={setBreakdown}
                  onBookChange={(change) => {
                    if (!setBudget(change.book)) notify("Saved on this page only. Download a book backup before leaving.", "error");
                  }}
                />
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
                        <TabCheckLogo className="brand-logo brand-logo-full" />
                        <span>Budget check-in</span>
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
                          {budget.budgetSet===false?'Left to spend needs':t.left < 0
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
                      {income.count > 0 && <>
                        <h3 id="report-income-title">Income and balance</h3>
                        {/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- Preserve table semantics when the rows use CSS grid. */}
                        <table className="report-income" role="table" aria-labelledby="report-income-title">
                          <thead role="rowgroup">
                            <tr role="row">
                              <th scope="col" role="columnheader">Measure</th>
                              <th scope="col" role="columnheader">Amount</th>
                              <th scope="col" role="columnheader">Meaning</th>
                            </tr>
                          </thead>
                          <tbody role="rowgroup">
                            <tr role="row"><th scope="row" role="rowheader">Received income</th><td role="cell" className="money">{money(income.received)}</td><td role="cell">Cash actually received.</td></tr>
                            <tr role="row"><th scope="row" role="rowheader">Expected income</th><td role="cell" className="money">{money(income.expected)}</td><td role="cell">Anticipated, but not cash yet.</td></tr>
                            <tr role="row"><th scope="row" role="rowheader">Cash position</th><td role="cell" className={balance.cashPosition < 0 ? "money negative" : "money"}>{money(balance.cashPosition)}</td><td role="cell">Received income after paid expenditure.</td></tr>
                            <tr role="row"><th scope="row" role="rowheader">Projected position</th><td role="cell" className={balance.projectedPosition < 0 ? "money negative" : "money"}>{money(balance.projectedPosition)}</td><td role="cell">After expected income, commitments and planned spending.</td></tr>
                          </tbody>
                        </table>
                        {/* eslint-enable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role */}
                        <p className="report-footnote">Cash and projected position are separate from approved budget room.</p>
                      </>}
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
                        Prepared with TabCheck · Saved locally, shared by
                        you.
                      </footer>
                    </article>
                    <aside className="report-actions">
                      <h2>Keep everyone in the loop.</h2>
                      <p>
                        Send this check-in to your partner, your team, or your
                        future self.
                      </p>
                      <button className="secondary full" onClick={() => go("connect")}>
                        AI services <Icon name="share" size={18} />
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
                          onClick={exportFinance}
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
      {hideFirstRunChrome ? null : (
        <BottomBar
          active={bottomTab}
          todayView={defaultTodayView}
          onToday={() => {
            if (page === "home") setTodayResetSignal((n) => n + 1);
            go("home");
          }}
          onTodayView={selectDefaultTodayView}
          onAddSpend={() => openQuickAdd()}
          onAddBudget={() => { go("plan"); setPlanEditor("budget"); }}
          onAddIncome={() => { setEntriesSegment("Income"); go("spend"); }}
          onPlan={() => go("plan")}
        />
      )}
      {switcherOpen && <ProjectSwitcher library={library} activeId={budget.id} onClose={() => setSwitcherOpen(false)} onSelect={selectProject} onNew={newBook} onManage={() => go("books", currentBook?.id)} onShare={share} onFinance={exportFinance} onExport={markdownBackupAll} />}
      {quickAdd && (
        <QuickAddSheet
          key={quickAdd.key}
          budget={budget}
          presetCategoryId={quickAdd.categoryId}
          presetAmountRaw={quickAdd.amountRaw}
          presetNote={quickAdd.note}
          onSave={commitQuickAdd}
          onCapture={(source, file) => {
            if (editingId && !window.confirm("Open Capture and discard these unsaved edits?")) return;
            dismissQuickAddUrlLaunch();
            setQuickAdd(null);
            if (page !== "home") go("home");
            setCaptureReceipt(file);
            setCapture(source);
          }}
          onClose={() => { dismissQuickAddUrlLaunch(); setQuickAdd(null); restoreQuickAddHandoffFocus(); }}
          onPlan={() => { dismissQuickAddUrlLaunch(); setQuickAdd(null); go("plan"); setPlanEditor("allocations"); }}
        />
      )}
      {activeCapture === "agent" && <AgentInputSheet budget={budget} key={`${budget.id}:${budgetPeriodKey(budget)}`} onConnect={() => go("connect")} onClose={() => setCapture("choose")} onStage={proposal => stageCapture({kind: "agent", proposal})}/>}
      {aiCornerOpen && budget.created && (
        <AiCornerSheet
          budget={budget}
          onNotify={notify}
          onStage={stageAiSuggestions}
          toCheckCount={queue.count}
          onOpenToCheck={() => { go("home"); setCapture("queue"); window.scrollTo(0, 0); }}
          checkIns={{ alerts: checkIns.alerts, lastDelivery: checkIns.lastDelivery, error: checkIns.error || (queue.monthClose?.length ? "" : monthCloseError) }}
          onOpenCheckIn={(alert) => { go("home"); openCheckIn(alert); }}
          onOpenQuietHours={() => { go("home"); openCheckIn("quiet"); }}
          onClose={() => setAiCornerOpen(false)}
        />
      )}
      {agentInput && <AgentInputSheet budget={budget} key={`${budget.id}:${budgetPeriodKey(budget)}`} initialPrompt={agentInput.prompt} onClose={() => setAgentInput(null)} onConnect={() => { setAgentInput(null); go("connect"); }} onStage={async proposal => {
        await book.captureDraft({kind:"agent",proposal}, [], budget.id, periodId(budget));
        refreshDrafts(value => value + 1);
        setAgentInput(null);
        go("home");
        setCapture("queue");
      }}/>}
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
