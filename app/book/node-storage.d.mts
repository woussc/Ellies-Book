import type { Budget } from "./model.mjs";
import type { BookNode } from "./node-model.mjs";

type NodeStorage = Pick<Storage, "getItem" | "setItem">;

export function nodeLayoutKey(bookId: string): string;
export function defaultNodes(budget: Pick<Budget, "categories">, options?: { newId?: () => string }): BookNode[];
export function readNodeLayout(storage: NodeStorage, budget: Pick<Budget, "id" | "categories">): BookNode[];
export function writeNodeLayout(storage: NodeStorage, bookId: string, nodes: readonly BookNode[]): boolean;
