import type { Budget } from "./model.mjs";
import type { BookSeed } from "./onboarding-model.mjs";
import type { BookNode } from "./node-model.mjs";

export const FIRST_BOOK_NAME: string;
export function bookFromSeed(
  seed: BookSeed,
  options?: { today?: string; newId?: () => string },
): { bookName: string; project: Budget; nodes: BookNode[] };
