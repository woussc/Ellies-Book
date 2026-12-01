import type { Budget } from "./model.mjs";

export type ActivityEvent = {
  id: string;
  at: string;
  actor: string;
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
