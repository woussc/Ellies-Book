import { Capacitor } from "@capacitor/core";
import { FenuNative } from "./native-plugin.mjs";
import { nativeBudgetSnapshot } from "./native-status-model.mjs";
import type { Budget } from "./model.mjs";

export function nativeSystemAvailable() {
  return Capacitor.isNativePlatform();
}

export async function nativeCapabilities() {
  if (!nativeSystemAvailable()) return null;
  return FenuNative.getCapabilities();
}

const preferenceKey = "ellies-book:native-status-enabled";

export function nativeStatusEnabled() {
  try {
    return localStorage.getItem(preferenceKey) === "yes";
  } catch {
    return false;
  }
}

export function setNativeStatusEnabled(enabled: boolean) {
  try {
    localStorage.setItem(preferenceKey, enabled ? "yes" : "no");
  } catch {
    // Native syncing still works for this launch when storage is unavailable.
  }
}

export async function syncNativeBudgetStatus(budget: Budget, includeStatus = nativeStatusEnabled()) {
  if (!nativeSystemAvailable()) return false;
  const snapshot = nativeBudgetSnapshot(budget);
  const json = JSON.stringify(snapshot);
  await FenuNative.syncSnapshot({ json });
  let badgeGranted: boolean | undefined;
  let liveActivity = false;
  if (includeStatus) {
    badgeGranted = await FenuNative.setBadge({ count: snapshot.committedCount }).then((result) => result.granted).catch(() => undefined);
    liveActivity = await FenuNative.startLiveActivity({ json }).then(() => true).catch(() => false);
  }
  return { synced: true, badgeGranted, liveActivity };
}

export async function stopNativeLiveActivity() {
  if (!nativeSystemAvailable()) return false;
  await FenuNative.setBadge({ count: 0 }).catch(() => {});
  const result = await FenuNative.stopLiveActivity();
  return result.stopped;
}
