import type { Budget } from "./model.mjs";
import type { NodeData } from "./nodes/node-data";

export function buildNodeData(budget: Budget, options?: { pendingInbox?: number; todayIso?: string }): Required<NodeData>;
