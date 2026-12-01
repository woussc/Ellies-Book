import type { Budget } from "./model.mjs";
import type { NodeCustomization } from "./customization-model.mjs";
export type Plan = "Free" | "Pro";
export type MemberRole = "Editor" | "Viewer";
export type Member = { id: string; name: string; role: MemberRole };
export type LocalBook = {
  id: string;
  name: string;
  projects: Budget[];
  owner?: string;
  members?: Member[];
  activity?: import("./activity-model.mjs").ActivityEvent[];
};
export type Library = {
  books: LocalBook[];
  activeProjectId: string;
  profile: { name: string; plan?: Plan };
  example?: Budget;
};
export type LibraryAction =
  | { type: "book"; name: string; project: Budget }
  | { type: "project"; bookId: string; project: Budget }
  | { type: "update"; project: Budget }
  | { type: "select"; id: string }
  | { type: "profile"; name: string }
  | { type: "plan"; plan: Plan }
  | { type: "member"; bookId: string; name: string; role: MemberRole }
  | { type: "customize"; projectId: string; values: Record<string, NodeCustomization> }
  | { type: "example" | "remove-example" };
export const LIBRARY_KEY: string;
export function emptyLibrary(): Library;
export function activeBudget(library: Library): Budget | null;
export function serializeLibrary(library: Library): string;
export function parseLibrary(markdown: string): Library;
export function readLibrary(storage: Storage): Library;
export function changeLibrary(library: Library, action: LibraryAction): Library;
export function restoreLibrary(library: Library, markdown: string): Library;
export function initialProject(): Budget;
