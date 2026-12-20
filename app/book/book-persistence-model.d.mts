import type { Library } from "./library-model.mjs";

export const JSON_BACKUP_SCHEMA: "fenu/json-backup-v1";
export const DEVICE_STORE_SCHEMA: "fenu/device-store-v1";
export const SECRET_KEY_PREFIX: "ellies-book:ai-provider-key:";

export type BookKeyStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  length?: number;
  key?(index: number): string | null;
};

export function isDurableBookKey(key: string): boolean;
export function backupFileName(date?: Date): string;
export function collectBookKeys(storage: BookKeyStorage): Record<string, string>;
export function applyBookKeys(storage: BookKeyStorage, keys: Record<string, string>): Record<string, string>;
export function encodeDeviceStore(keys: Record<string, string>, savedAt?: string): string;
export function parseDeviceStore(text: string): Record<string, string>;
export function createJsonBackup(storage: BookKeyStorage, library: Library, savedAt?: string): string;
export function parseJsonBackup(text: string): {
  savedAt: string;
  library: Library;
  markdown: string;
  keys: Record<string, string>;
};
