import { Capacitor } from "@capacitor/core";
import { FenuNative } from "./native-plugin.mjs";
import { nativeBudgetSnapshot } from "./native-status-model.mjs";
import { listProjectDrafts } from "./draft-queue-model.mjs";
import { periodId } from "./repeat-model.mjs";
import { parseNativeIntake, type NativeIntake } from "./native-intake-model.mjs";
import { validateAiEndpoint } from "./ai-provider-model.mjs";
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

export async function syncNativeBudgetStatus(budget: Budget, includeStatus = nativeStatusEnabled(), widgetBookName?: string) {
  if (!nativeSystemAvailable()) return false;
  let count: number | null = null;
  try {
    count = listProjectDrafts(localStorage, budget).filter(draft => draft.period === periodId(budget)).length;
  } catch {
    // An unreadable queue is not an empty queue.
  }
  const snapshot = nativeBudgetSnapshot(budget, Date.now(), count, widgetBookName);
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
  const check = validateAiEndpoint(url);
  if (!check.valid) throw new Error(check.error);
  const signal = init.signal ?? undefined;
  if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
  const headers = Object.fromEntries(new Headers(init.headers ?? {}).entries());
  const pending = FenuNative.aiRequest({ url, method: init.method || "POST", headers, body: typeof init.body === "string" ? init.body : "" });
  pending.catch(() => {});
  const aborted = new Promise<never>((_, reject) =>
    signal?.addEventListener("abort", () => reject(new DOMException("The request was cancelled.", "AbortError")), { once: true }));
  try {
    const result = await Promise.race([pending, aborted]);
    const status = Number(result.status);
    if (!Number.isInteger(status) || status < 200 || status > 599) throw new Error("The AI provider sent back a reply this app couldn't read.");
    return new Response([204, 205, 304].includes(status) ? null : (result.body ?? ""), { status });
  } catch (error) {
    if (error instanceof DOMException) throw error;
    const rec = error as { message?: string; code?: string };
    const wrapped = new Error(typeof rec?.message === "string" && rec.message ? rec.message : "The AI provider request failed.");
    if (typeof rec?.code === "string") (wrapped as Error & { code?: string }).code = rec.code;
    throw wrapped;
  }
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

export async function rotateNativeMcpConnector() {
  if (!nativeSystemAvailable()) throw new Error("The MCP connector is only available in the native iPhone app.");
  return FenuNative.rotateMcp();
}

export async function copyNativeMcpSetup() {
  if (!nativeSystemAvailable()) throw new Error("The MCP connector is only available in the native iPhone app.");
  return FenuNative.copyMcpSetup();
}
