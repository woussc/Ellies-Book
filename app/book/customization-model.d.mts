import type { Budget } from "./model.mjs";
export type NodeCustomization = { code: string; color: string };
export function exportCustomization(project: Budget, id: string, plan?: string): NodeCustomization | undefined;
export function reportCustomization(project: Budget, plan?: string): (NodeCustomization & { id: string; label: string })[];
export function customizationTargets(project: Budget): { id: string; name: string; owner: string; section?: string }[];
