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
