import type { Budget } from "./model.mjs";
export type NodeCustomization = { code: string; color: string };
export function customizationTargets(project: Budget): { id: string; name: string; owner: string; section?: string }[];
