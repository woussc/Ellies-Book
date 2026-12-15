import type { EvidenceRef } from "./activity-model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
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
  | { kind: "native"; intake: NativeIntake; reviewedCategoryId?: string }
);
export type Draft = DraftInput & { id: string; projectId: string; period: string; createdAt: string; evidence: EvidenceRef[] };
type Change<T> = { before: T | null; after: T };
type DraftChanges = {
  expenses: Change<Expense>[];
  income: Change<IncomeEntry>[];
  categories: Change<Category>[];
  notes: Change<string> | null;
  totals: { before: ReturnType<typeof totals>; after: ReturnType<typeof totals> };
};
export type DraftReview = {
  state: unknown;
  visible: ({ draft: Draft } & ({ changes: DraftChanges; error: null } | { changes: null; error: string }))[];
};
type DraftStorage = Pick<Storage, "getItem" | "setItem">;
export function stageDraft(storage: DraftStorage, library: Library, input: DraftInput): Draft;
export function stageNativeDraft(storage: DraftStorage, library: Library, input: unknown): Draft | null;
export function classifyNativeSpend(storage: DraftStorage, library: Library, draft: Draft, categoryId: string): void;
export function listDrafts(storage: DraftStorage, library: Library): Draft[];
export function discardDraft(storage: DraftStorage, library: Library, draft: Draft): void;
export function listProjectDrafts(storage: DraftStorage, project: import("./model.mjs").Budget): Draft[];
export function reviewDrafts(library: Library, storage: DraftStorage, visibleIds: string[]): DraftReview;
export function approveDrafts(library: Library, storage: DraftStorage, review: DraftReview, selectedIds: string[], actor: string): Library;
