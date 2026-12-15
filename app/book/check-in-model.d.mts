import type { Budget } from "./model.mjs";

type CategoryFlag = { categoryId: string; name: string; forecast: number; allocation: number };
type Target<Kind> = { projectId: string; period: string; kind: Kind; recordId: string };
type BillAlert = {
  id: string; kind: "bill"; target: Target<"entry">; description: string; dueDate: string;
  daysUntilDue: number; amount: number;
};
type CategoryAlert = CategoryFlag & { id: string; kind: "category"; target: Target<"category"> };
type MonthCloseAlert = { id: string; kind: "month-close"; endDate: string; target: Target<"draft"> };
export type CheckInAlert = BillAlert | CategoryAlert | MonthCloseAlert;
export type MonthCloseDraft = {
  id: string; kind: "month-close"; projectId: string; period: string; createdAt: string; evidence: [];
  summary: {
    startDate: string; endDate: string; approved: number | null; paid: number;
    committed: number; roomLeft: number | null; flaggedCategories: CategoryFlag[];
  };
};
export type QuietHours = { start: string; end: string };
export type CheckInState = { heldIds: string[]; deliveredIds: string[] };
export function checkInAlerts(budget: Budget, now: Date): (BillAlert | CategoryAlert)[];
export function monthCloseId(projectId: string, period: string): string;
export function draftMonthClose(budget: Budget, now: Date): MonthCloseDraft | null;
export function monthCloseAlert(draft: MonthCloseDraft): MonthCloseAlert;
export function quietHoursEnd(now: Date, quietHours: QuietHours | null): Date | null;
export function advanceCheckIns(alerts: CheckInAlert[], state: CheckInState, now: Date, quietHours: QuietHours | null): {
  state: CheckInState;
  delivered: (CheckInAlert & { deliveredAt: string; held: boolean })[];
  resumeAt: string | null;
};
