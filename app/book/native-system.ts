import { Capacitor } from "@capacitor/core";
import { FenuNative } from "./native-plugin.mjs";
import { nativeBudgetSnapshot } from "./native-status-model.mjs";
import { listProjectDrafts } from "./draft-queue-model.mjs";
import { periodId } from "./repeat-model.mjs";
import { parseNativeIntake, type NativeIntake } from "./native-intake-model.mjs";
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
  let count: number | null = null;
  try {
    count = listProjectDrafts(localStorage, budget).filter(draft => draft.period === periodId(budget)).length;
  } catch {
    // An unreadable queue is not an empty queue.
  }
  const snapshot = nativeBudgetSnapshot(budget, Date.now(), count);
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

export async function importNativeDrafts(budget: Budget, stage: (draft: NativeIntake) => Promise<unknown>) {
  if (!nativeSystemAvailable()) return false;
  const { drafts } = await FenuNative.listIncomingDrafts();
  let imported = false;
  for (const item of drafts) {
    try {
      const draft = parseNativeIntake(item);
      if (draft.projectId !== budget.id || draft.period !== periodId(budget)) continue;
      await stage(draft);
      imported = true;
      await FenuNative.acknowledgeIncomingDraft({ id: draft.id });
    } catch {
      // Leave unimported intake intact for a retry or for its original project.
    }
  }
  return imported;
}

export async function openNativeSource(id: string, name: string, format: "photo" | "pdf" | "email") {
  const { base64 } = await FenuNative.readIncomingSource({ id });
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  const mime = format === "pdf" ? "application/pdf" : format === "email" ? "message/rfc822" : "application/octet-stream";
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function discardNativeSource(id: string) {
  await FenuNative.discardIncomingSource({ id });
}

export async function stopNativeLiveActivity() {
  if (!nativeSystemAvailable()) return false;
  await FenuNative.setBadge({ count: 0 }).catch(() => {});
  const result = await FenuNative.stopLiveActivity();
  return result.stopped;
}



export async function nativeAiFetch(url: string, init: RequestInit): Promise<Response> {
  if (!nativeSystemAvailable()) return fetch(url, init);
  const result = await FenuNative.aiRequest({
    url,
    method: init.method || "POST",
    headers: (init.headers || {}) as Record<string, string>,
    body: typeof init.body === "string" ? init.body : "",
  });
  return new Response(result.body || "", { status: result.status || 0 });
}

export async function saveNativeSecret(account: string, secret: string) {
  if (!nativeSystemAvailable()) throw new Error("Secure secret storage is only available in the native iPhone app.");
  await FenuNative.saveSecret({ account, secret });
}

export async function readNativeSecret(account: string) {
  if (!nativeSystemAvailable()) return "";
  const result = await FenuNative.readSecret({ account });
  return result.secret || "";
}

export async function deleteNativeSecret(account: string) {
  if (!nativeSystemAvailable()) return;
  await FenuNative.deleteSecret({ account });
}

export type NativeMcpStatus = {
  running: boolean;
  allowLan: boolean;
  port: number;
  host: string;
  url: string;
  token: string;
  tokenScope: "read" | "read+notes" | "propose" | "propose+notes";
  allowProposals: boolean;
  allowNotes: boolean;
  tokenExpiresAt: string;
};

export async function nativeMcpStatus(): Promise<NativeMcpStatus | null> {
  if (!nativeSystemAvailable()) return null;
  return FenuNative.getMcpStatus();
}

export async function startNativeMcpConnector(allowLan: boolean, allowProposals = false, allowNotes = false) {
  if (!nativeSystemAvailable()) throw new Error("The MCP connector is only available in the native iPhone app.");
  return FenuNative.startMcp({ allowLan, allowProposals, allowNotes });
}

export async function stopNativeMcpConnector() {
  if (!nativeSystemAvailable()) return null;
  return FenuNative.stopMcp();
}
