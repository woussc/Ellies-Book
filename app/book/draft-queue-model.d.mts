import type { EvidenceRef } from "./activity-model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
import type { MonthCloseDraft } from "./check-in-model.mjs";
import type { Library } from "./library-model.mjs";
import type { Category, Expense, IncomeEntry, totals } from "./model.mjs";
import type { NativeIntake } from "./native-intake-model.mjs";
import type { ReceiptAsset } from "./receipt-model.mjs";
import type { StatementRequest } from "./statement-model.mjs";

type EntryInput = Pick<Expense, "description" | "categoryId" | "amount" | "status" | "date" | "payee" | "notes">;
type DraftAsset = Omit<ReceiptAsset, "entryId">;
export type DraftInput = { evidence?: EvidenceRef[] } & (
  | { kind: "paste"; entry: EntryInput; text?: string }
  | { kind: "receipt"; entry: EntryInput; assets?: DraftAsset[] }
  | { kind: "statement"; request: StatementRequest }
  | { kind: "agent"; proposal: AgentProposal }
  | { kind: "agent-card"; intake: {
      card: { kind: "spend" | "bill" | "allocation"; description: string; amount: number; notes?: string; categoryName?: string; date?: string };
      needs: { category?: { reason: string; original: string }; date?: { reason: string; original: string } };
      provider: string; model: string; inputHash: string;
    }; reviewedCategoryId?: string; reviewedDate?: string }
  | { kind: "native"; intake: NativeIntake; reviewedCategoryId?: string }
);
export type Draft = DraftInput & { id: string; projectId: string; period: string; createdAt: string; evidence: EvidenceRef[] };
type QueueDraft = Draft | MonthCloseDraft;
type MonthCloseOption = { includeMonthClose: true };
type Change<T> = { before: T | null; after: T };
type DraftChanges = {
  expenses: Change<Expense>[];
  income: Change<IncomeEntry>[];
  categories: Change<Category>[];
  notes: Change<string> | null;
  totals: { before: ReturnType<typeof totals>; after: ReturnType<typeof totals> };
};
export type DraftReview<T extends QueueDraft = Draft> = {
  state: unknown;
  visible: ({ draft: T } & ({ changes: DraftChanges; error: null } | { changes: null; error: string }))[];
};
type DraftStorage = Pick<Storage, "getItem" | "setItem">;
export function stageDraft(storage: DraftStorage, library: Library, input: DraftInput): Draft;
export function stageMonthCloseDrafts(storage: DraftStorage, library: Library, now: Date): MonthCloseDraft[];
export function stageNativeDraft(storage: DraftStorage, library: Library, input: unknown): Draft | null;
export function classifyNativeSpend(storage: DraftStorage, library: Library, draft: Draft, categoryId: string): void;
export function reviewAgentCard(storage: DraftStorage, library: Library, draft: Draft, review: { categoryId?: string; date?: string }): void;
export function agentCardBlockers(draft: Draft, project: import("./model.mjs").Budget): { field: "category" | "date"; message: string }[];
export function listDrafts(storage: DraftStorage, library: Library): Draft[];
export function listDrafts(storage: DraftStorage, library: Library, options: MonthCloseOption): QueueDraft[];
export function discardDraft(storage: DraftStorage, library: Library, draft: QueueDraft): void;
export function listProjectDrafts(storage: DraftStorage, project: import("./model.mjs").Budget): Draft[];
export function listProjectDrafts(storage: DraftStorage, project: import("./model.mjs").Budget, options: MonthCloseOption): QueueDraft[];
export function reviewDrafts(library: Library, storage: DraftStorage, visibleIds: string[]): DraftReview;
export function reviewDrafts(library: Library, storage: DraftStorage, visibleIds: string[], options: MonthCloseOption): DraftReview<QueueDraft>;
export function approveDrafts(library: Library, storage: DraftStorage, review: DraftReview<QueueDraft>, selectedIds: string[], actor: string, now?: Date): Library;
