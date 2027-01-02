import { LIBRARY_KEY, parseLibrary, serializeLibrary } from "./library-model.mjs";
import { SAMPLE_STORAGE_KEY, STORAGE_KEY } from "./model.mjs";
import { EARLIER_BUILD_MESSAGE } from "./money-types.mjs";
import { BACKUP_NUDGE_KEY } from "./backup-nudge-model.mjs";

export const JSON_BACKUP_SCHEMA = "fenu/json-backup-v1";
export const DEVICE_STORE_SCHEMA = "fenu/device-store-v1";
export const SECRET_KEY_PREFIX = "ellies-book:ai-provider-key:";

const KNOWN_BOOK_KEYS = [
  LIBRARY_KEY,
  STORAGE_KEY,
  SAMPLE_STORAGE_KEY,
  "ellies-book:look-a:v1",
  "ellies-book:look-a:example:v1",
];

export function isDurableBookKey(key) {
  return typeof key === "string"
    && key.startsWith("ellies-book:")
    && !key.startsWith(SECRET_KEY_PREFIX)
    && !key.startsWith("ellies-book:ai-service-secret:")
    && !key.startsWith("ellies-book:ai-oauth:")
    && !key.includes(":recovery:")
    && key !== BACKUP_NUDGE_KEY;
}

export function backupFileName(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `fenu-${year}-${month}-${day}.fenu.json`;
}

function listedKeys(storage) {
  const keys = new Set(KNOWN_BOOK_KEYS);
  try {
    const length = storage.length;
    if (typeof length === "number" && typeof storage.key === "function") {
      for (let i = 0; i < length; i++) {
        const key = storage.key(i);
        if (isDurableBookKey(key)) keys.add(key);
      }
    }
  } catch {
    /* Mock storage used by unit tests may omit length/key. */
  }
  return [...keys].filter(isDurableBookKey);
}

export function collectBookKeys(storage) {
  const out = {};
  for (const key of listedKeys(storage)) {
    const value = storage.getItem(key);
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export function applyBookKeys(storage, keys) {
  if (!keys || typeof keys !== "object" || Array.isArray(keys))
    throw new Error("This backup is missing its saved book data.");
  const next = {};
  for (const [key, value] of Object.entries(keys)) {
    if (!isDurableBookKey(key) || typeof value !== "string")
      throw new Error("This backup contains an unsupported saved value.");
    next[key] = value;
  }
  const previous = collectBookKeys(storage);
  for (const key of Object.keys(previous)) {
    if (!(key in next)) storage.removeItem(key);
  }
  for (const [key, value] of Object.entries(next)) storage.setItem(key, value);
  return next;
}

export function encodeDeviceStore(keys, savedAt = new Date().toISOString()) {
  return JSON.stringify({ schema: DEVICE_STORE_SCHEMA, savedAt, keys });
}

export function parseDeviceStore(text) {
  if (typeof text !== "string" || !text.trim())
    throw new Error("The saved book file is empty.");
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("The saved book file could not be read."); }
  if (data?.schema !== DEVICE_STORE_SCHEMA || !data.keys || typeof data.keys !== "object" || Array.isArray(data.keys))
    throw new Error("The saved book file is not a supported TabCheck store.");
  const keys = {};
  for (const [key, value] of Object.entries(data.keys)) {
    if (!isDurableBookKey(key) || typeof value !== "string")
      throw new Error("The saved book file contains an unsupported value.");
    keys[key] = value;
  }
  if (keys[LIBRARY_KEY]) parseLibrary(keys[LIBRARY_KEY]);
  return keys;
}

export function createJsonBackup(storage, library, savedAt = new Date().toISOString()) {
  const markdown = serializeLibrary(library);
  parseLibrary(markdown);
  const keys = collectBookKeys(storage);
  keys[LIBRARY_KEY] = markdown;
  return JSON.stringify({
    schema: JSON_BACKUP_SCHEMA,
    savedAt,
    library: markdown,
    keys,
  }, null, 2);
}

export function parseJsonBackup(text) {
  if (typeof text !== "string" || !text.trim())
    throw new Error("Choose a TabCheck JSON backup that is not empty.");
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("Could not read this JSON backup. Your books have not been replaced."); }
  if (data?.schema !== JSON_BACKUP_SCHEMA || typeof data.library !== "string" || typeof data.savedAt !== "string")
    throw new Error("Choose a TabCheck JSON backup (.fenu.json). Your books have not been replaced.");
  let library;
  try { library = parseLibrary(data.library); }
  catch (error) {
    // A Build 2 backup is refused with the exact Build 3 message. No migration path.
    if (error?.message === EARLIER_BUILD_MESSAGE) throw error;
    throw new Error("This JSON backup could not be read safely. Your books have not been replaced.");
  }
  if (!library.books.length)
    throw new Error("This JSON backup has no books to restore. Your books have not been replaced.");
  const keys = { [LIBRARY_KEY]: data.library };
  if (data.keys !== undefined) {
    if (!data.keys || typeof data.keys !== "object" || Array.isArray(data.keys))
      throw new Error("This JSON backup has an invalid saved-data list. Your books have not been replaced.");
    for (const [key, value] of Object.entries(data.keys)) {
      if (!isDurableBookKey(key) || typeof value !== "string")
        throw new Error("This JSON backup contains an unsupported saved value. Your books have not been replaced.");
      keys[key] = value;
    }
    keys[LIBRARY_KEY] = data.library;
    parseLibrary(keys[LIBRARY_KEY]);
  }
  return { savedAt: data.savedAt, library, markdown: data.library, keys };
}
