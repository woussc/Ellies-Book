import type { ActivityEvent, EvidenceRef } from "./activity-model.mjs";
import type { Library } from "./library-model.mjs";
import type { Category, Expense, IncomeEntry, incomeTotals } from "./model.mjs";

export type EntryProvenance = {
  income: { entries: IncomeEntry[]; totals: ReturnType<typeof incomeTotals>; contextOnly: true };
  budget: { projectId: string; period: string; name: string; total: number; set: boolean };
  category: Category | null;
  entry: Expense;
  evidence: EvidenceRef[];
  approval: ActivityEvent | null;
  activity: ActivityEvent[];
};
export function entryProvenance(library: Library, projectId: string, entryId: string, period?: string): EntryProvenance | null;
