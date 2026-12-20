import type { BookKeyStorage } from "./book-persistence-model.mjs";

export const bookStorage: BookKeyStorage & {
  length: number;
  key(index: number): string | null;
  clear(): void;
};

export function persistDurableBook(storage?: BookKeyStorage): Promise<boolean>;
export function hydrateDurableBook(storage?: BookKeyStorage): Promise<"restored" | "migrated" | "unchanged" | "fallback">;
export function startDurableHydration(onRestored: () => void): void;
export function durableStoreKind(): "native-file" | "localStorage" | "indexedDB";
