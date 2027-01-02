import type { Budget } from "./model.mjs";

export type EvidenceRef = { kind: "receipt" | "statement" | "proposal" | "paste" | "payment"; id: string; sourceId?: string };
export type ActivityEvent = {
  id: string;
  at: string;
  actor: string;
  actorType?: "person" | "agent";
  provider?: string;
  model?: string;
  proposalId?: string;
  entryId?: string;
  period?: string;
  evidence?: EvidenceRef[];
  category: string;
  subject: string;
  verb: string;
  before?: string;
  after?: string;
  detail?: string;
};
export type ProjectActivity = { legacyCount: number; legacyActor?: string; events: ActivityEvent[] };
export function projectActivity(project: Budget): ActivityEvent[];
export function newProjectActivity(actor: string, name: string): Pick<Budget, "activity" | "events">;
export function makeActivity(actor: string, event: Omit<ActivityEvent, "id" | "at" | "actor">): ActivityEvent;
export function appendActivity(project: Budget, actor: string, event: Omit<ActivityEvent, "id" | "at" | "actor">): Budget;

// Build 3 activity log (docs/design/build3-contract.md §3.3)
import type { Actor } from "./money-types.mjs";
import type { PermissionChange } from "./ai-permissions.mjs";

export type LogActor = { type: "human" | "ai"; label: string };
export type LogTarget = { kind: "entry" | "budget" | "category" | "income" | "node"; id: string };
export type UndoPayload = {
  op: "remove_entry" | "restore_entry" | "restore_budget" | "restore_category" | "restore_income";
  targetId: string;
  snapshot: unknown;
};
export type ActivityEntry = {
  id: string;
  at: string;
  actor: LogActor;
  tier: "autonomous" | "approved" | "human";
  action: string;
  target: LogTarget;
  before: unknown | null;
  after: unknown | null;
  amountChanged: boolean;
  budgetChanged: boolean;
  proposalId?: string;
  /** Set when an always-allow rule approved the change. */
  ruleId?: string;
  /** Set on an undo row. The id of the row it reversed. */
  undoOf?: string;
  undoPayload: UndoPayload | null;
  undoneAt: string | null;
};
export type RequestChange = { field: string; label: string; before: string; after: string };
/** One change the AI wants to make. The AiActionCard shows it. Nothing is written until Approve. */
export type AiActionRequest = PermissionChange & {
  id: string;
  createdAt: string;
  actor: LogActor;
  target: LogTarget;
  before: unknown | null;
  after: unknown | null;
  title: string;
  changes: RequestChange[];
  patch?: Record<string, unknown>;
  proposalId?: string;
  undoOf?: string;
  undoPayload?: UndoPayload;
  amountChanged: boolean;
  budgetChanged: boolean;
};
export type UndoToast = { logId: string; label: string; shownAt: number; expiresAt: number };
export type BookWithLog = Budget & { activityLog?: ActivityEntry[] };

export const ACTIVITY_LOG_CAP: number;
export const UNDO_TOAST_MS: number;
export function humanActor(book: Pick<Budget, "members"> | { members?: { id: string }[] }): Actor;
export function toLogActor(actor: Actor, members?: { id: string; name: string }[]): LogActor;
export function fromLogActor(actor: LogActor, ids?: { memberId?: string; providerId?: string }): Actor;
export function validUndoPayload(payload: unknown): payload is UndoPayload | null;
export function validLogEntry(entry: unknown): entry is ActivityEntry;
export function makeLogEntry(fields: {
  actor: LogActor; tier: ActivityEntry["tier"]; action: string; target: LogTarget; before?: unknown; after?: unknown;
  proposalId?: string; ruleId?: string; undoOf?: string; undoPayload?: UndoPayload | null;
  amountChanged?: boolean; budgetChanged?: boolean; now?: string;
}): ActivityEntry;
export function capActivityLog(log: ActivityEntry[], cap?: number): ActivityEntry[];
export function activityLogOf(book: unknown): ActivityEntry[];
export function appendLogEntry<T extends object>(book: T, entry: ActivityEntry): T & { activityLog: ActivityEntry[] };
export function logHumanChange(book: Budget, fields: { action: string; target: LogTarget; before?: unknown; after?: unknown; undoPayload?: UndoPayload | null; now?: string }): { budget: Budget; entry: ActivityEntry };
export function budgetSnapshot(book: Budget): { total: number; budgetSet: boolean; allocations: { categoryId: string; amount: number }[] };
export function currentTargetState(book: Budget, target: LogTarget): unknown;
export function undoToast(entry: ActivityEntry, now?: number, currency?: string, ms?: number): UndoToast;
export function toastOpen(toast: UndoToast | null | undefined, now?: number): boolean;
export function toastRemainingMs(toast: UndoToast | null | undefined, now?: number): number;
export function activityHeadline(entry: ActivityEntry, currency?: string): string;
export type AiActorInput = { kind: "ai"; providerId: string; model?: string };
export function aiAddEntry(book: Budget, input: Record<string, unknown>, context: { actor: AiActorInput; now?: string; proposalId?: string }): { budget: Budget; entry: ActivityEntry; record: Record<string, unknown> };
export function aiCategoriseEntry(book: Budget, input: { entryId: string; categoryId?: string; categoryName?: string }, context: { actor: AiActorInput; now?: string; proposalId?: string }):
  | { kind: "applied"; budget: Budget; entry: ActivityEntry }
  | { kind: "ask"; request: AiActionRequest }
  | { kind: "unchanged" };
export function buildEntryEditRequest(book: Budget, input: { entryId: string; patch: Record<string, unknown> }, context: { actor: AiActorInput; now?: string; proposalId?: string }): AiActionRequest;
export function buildBudgetRequest(book: Budget, input: { total?: number; allocations?: { categoryId: string; amount: number }[] }, context: { actor: AiActorInput; now?: string; proposalId?: string }): AiActionRequest;
export function applyUndoOp(book: Budget, payload: UndoPayload, now?: string): Budget;
export function applyRequest(book: Budget, request: AiActionRequest, options?: { now?: string; ruleId?: string }): { budget: Budget; entry: ActivityEntry };
export function undoActivity(book: Budget, logId: string, options?: { now?: string }):
  | { kind: "undone"; budget: Budget; entry: ActivityEntry | null }
  | { kind: "ask"; request: AiActionRequest };
