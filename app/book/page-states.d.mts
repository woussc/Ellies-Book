export const entryCopy: Record<string, string>;
export const activityCopy: Record<string, string>;
export const booksCopy: Record<string, string>;
export const profileCopy: Record<string, string>;
export type StorageErrorKind = "" | "open" | "protected" | "write";
export function friendlyStorageError(kind?: string): string;
