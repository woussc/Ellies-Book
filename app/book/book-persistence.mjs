import { Capacitor } from "@capacitor/core";
import { FenuNative } from "./native-plugin.mjs";
import {
  applyBookKeys,
  collectBookKeys,
  encodeDeviceStore,
  isDurableBookKey,
  parseDeviceStore,
} from "./book-persistence-model.mjs";
import { LIBRARY_KEY } from "./library-model.mjs";

const DB_NAME = "fenu-book";
const STORE_NAME = "keys";
const RECORD_KEY = "device-store";

let persistTimer;
let writesSinceBoot = 0;
let hydrateStarted = false;
let durableAvailable;

function rawStorage() {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function schedulePersist() {
  writesSinceBoot += 1;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    void persistDurableBook();
  }, 40);
}

export const bookStorage = {
  get length() {
    return rawStorage()?.length ?? 0;
  },
  key(index) {
    return rawStorage()?.key(index) ?? null;
  },
  clear() {
    rawStorage()?.clear();
    schedulePersist();
  },
  getItem(key) {
    try {
      return rawStorage()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    const storage = rawStorage();
    if (!storage) throw new Error("Device storage is unavailable.");
    storage.setItem(key, value);
    if (isDurableBookKey(key)) schedulePersist();
  },
  removeItem(key) {
    try {
      rawStorage()?.removeItem(key);
    } catch {
      /* Storage may be disabled altogether. */
    }
    if (isDurableBookKey(key)) schedulePersist();
  },
};

function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME))
          request.result.createObjectStore(STORE_NAME);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
      request.onsuccess = () => {
        const connection = request.result;
        connection.onversionchange = () => connection.close();
        resolve(connection);
      };
    } catch {
      resolve(null);
    }
  });
}

async function readIndexedDb() {
  const connection = await openDatabase();
  if (!connection) return null;
  try {
    const payload = await new Promise((resolve, reject) => {
      const request = connection.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(RECORD_KEY);
      request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : null);
      request.onerror = () => reject(request.error);
    });
    return payload ? parseDeviceStore(payload) : null;
  } catch {
    return null;
  } finally {
    connection.close();
  }
}

async function writeIndexedDb(payload) {
  const connection = await openDatabase();
  if (!connection) return false;
  try {
    await new Promise((resolve, reject) => {
      const tx = connection.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(payload, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  } finally {
    connection.close();
  }
}

async function readNativeFile() {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const result = await FenuNative.readBookFile();
    if (!result.json) return null;
    return parseDeviceStore(result.json);
  } catch {
    return null;
  }
}

async function writeNativeFile(payload) {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await FenuNative.writeBookFile({ json: payload });
    return true;
  } catch {
    return false;
  }
}

function localHasLibrary(storage) {
  return typeof storage.getItem(LIBRARY_KEY) === "string";
}

function writeLocalKeys(keys) {
  const storage = rawStorage();
  if (!storage) throw new Error("Device storage is unavailable.");
  applyBookKeys(storage, keys);
}

export async function persistDurableBook(storage = bookStorage) {
  const payload = encodeDeviceStore(collectBookKeys(storage));
  const nativeWritten = await writeNativeFile(payload);
  const indexedWritten = await writeIndexedDb(payload);
  durableAvailable = nativeWritten || indexedWritten;
  return durableAvailable;
}

export async function hydrateDurableBook(storage = bookStorage) {
  const writesAtStart = writesSinceBoot;
  const localHadLibrary = localHasLibrary(storage);
  const nativeKeys = await readNativeFile();
  const indexedKeys = nativeKeys ?? await readIndexedDb();
  durableAvailable = Boolean(nativeKeys || indexedKeys || (await openDatabase()));

  if (writesSinceBoot !== writesAtStart) {
    await persistDurableBook(storage);
    return "unchanged";
  }

  if (!localHadLibrary && indexedKeys?.[LIBRARY_KEY]) {
    writeLocalKeys(indexedKeys);
    await persistDurableBook(storage);
    return "restored";
  }

  if (localHadLibrary || Object.keys(collectBookKeys(storage)).length) {
    const wrote = await persistDurableBook(storage);
    if (!indexedKeys) return wrote ? "migrated" : "fallback";
    return "unchanged";
  }

  return durableAvailable ? "unchanged" : "fallback";
}

export function startDurableHydration(onRestored) {
  if (hydrateStarted || typeof window === "undefined") return;
  hydrateStarted = true;
  const bootEmpty = !localHasLibrary(bookStorage);
  void hydrateDurableBook().then((result) => {
    if (result === "restored" && bootEmpty) onRestored();
  });
}

export function durableStoreKind() {
  if (Capacitor.isNativePlatform()) return "native-file";
  if (durableAvailable === false) return "localStorage";
  return "indexedDB";
}
