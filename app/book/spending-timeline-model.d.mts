import type { Budget, Expense } from './model.mjs';
import type { Library } from './library-model.mjs';

export const entryStages: ['planned', 'committed', 'paid'];
export type TimelineDay = {
  date: string;
  entries: Expense[];
  count: number;
  amounts: Record<'planned' | 'committed' | 'paid', number>;
  impact: number;
  repeatCount: number;
};
export type TimelineCalendarCell = {
  date: string;
  inMonth: boolean;
  inPeriod: boolean;
  day: TimelineDay;
};
export type TimelineCalendarMonth = {
  key: string;
  weeks: TimelineCalendarCell[][];
};
export type StatementProvenance = {
  kind: 'new' | 'match' | 'link';
  bankDescription: string;
  accountLabel: string;
  at: string;
};
export function addTimelineDays(date: string, count: number): string;
export function timelineRange(budget: Budget): { start: string; end: string; days: string[] } | null;
export function entriesByTimelineDate(expenses: Expense[]): Record<string, Expense[]>;
export function timelineDaySummary(entries: Expense[]): Omit<TimelineDay, 'date' | 'entries'>;
export function spendingTimeline(budget: Budget): TimelineDay[] | null;
export function timelineCalendarMonths(budget: Budget): TimelineCalendarMonth[];
export function statementEntryProvenance(budget: Budget, library?: Library): Record<string, StatementProvenance>;
export function timelineFilterEntries(expenses: Expense[], status: string, date?: string | null): Expense[];
export function reconciliationCandidates(
  expenses: Expense[],
  draft: { date: string; amount: string | number; description?: string; payee?: string },
  excludeId?: string | null,
): Expense[];
