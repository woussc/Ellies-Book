"use client";

import { defaultAiServiceDraft, AI_SERVICE_IDS } from "./ai-service-catalog.mjs";
import { loadAiProviderProfiles, saveAiProviderProfiles, readAiProviderKey, storeAiProviderKey, removeAiProviderKey, aiProviderKeyAccount } from "./ai-provider-profiles";
import { normalizeAiProviderProfile } from "./ai-provider-model.mjs";
import { aiServiceProfile } from "./ai-service-client.mjs";
import { deleteNativeSecret, nativeSystemAvailable, readNativeSecret, saveNativeSecret } from "./native-system";

export const aiServicesKey = "ellies-book:ai-services:v1";
export const aiServiceDefaultKey = "ellies-book:ai-service-default:v1";

export type AiServiceRecord = {
  id: "gemini" | "grok" | "muse";
  name: string;
  endpoint: string;
  model: string;
  authMethod: "api-key" | "google-oauth" | "openrouter-oauth" | "bearer";
  oauthClientId: string;
  persistKey: boolean;
  connectedAt: string;
};

function validService(value: unknown): value is AiServiceRecord {
  if (!value || typeof value !== "object") return false;
  const service = value as AiServiceRecord;
  return AI_SERVICE_IDS.includes(service.id)
    && typeof service.endpoint === "string"
    && typeof service.model === "string"
    && typeof service.authMethod === "string";
}

export function loadAiServices(): AiServiceRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(aiServicesKey) || "[]");
    return Array.isArray(parsed) ? parsed.filter(validService) : [];
  } catch { return []; }
}

function notifyAiServicesChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("fenu:ai-services"));
}

export function saveAiServices(services: AiServiceRecord[]) {
  try { localStorage.setItem(aiServicesKey, JSON.stringify(services)); }
  catch { throw new Error("Could not save AI services on this device."); }
  notifyAiServicesChanged();
}

export function loadDefaultAiServiceId() {
  if (typeof window === "undefined") return "";
  try { return localStorage.getItem(aiServiceDefaultKey) || ""; }
  catch { return ""; }
}

export function saveDefaultAiServiceId(id: string) {
  try {
    if (id) localStorage.setItem(aiServiceDefaultKey, id);
    else localStorage.removeItem(aiServiceDefaultKey);
  } catch { throw new Error("Could not save the default AI service on this device."); }
  notifyAiServicesChanged();
}

export function connectedDefaultAiService(services = loadAiServices(), defaultId = loadDefaultAiServiceId()) {
  return services.find((service) => service.id === defaultId) ?? services[0] ?? null;
}

function secretAccount(id: string) {
  return `ai-service:${id}`;
}

export async function readAiServiceSecret(service: AiServiceRecord) {
  try {
    if (nativeSystemAvailable()) return await readNativeSecret(secretAccount(service.id)) || await readNativeSecret(aiProviderKeyAccount(`service-${service.id}`));
    return sessionStorage.getItem(`ellies-book:ai-service-secret:${service.id}`)
      || localStorage.getItem(`ellies-book:ai-provider-key:service-${service.id}`)
      || await readAiProviderKey({ id: `service-${service.id}`, persistKey: service.persistKey } as never)
      || "";
  } catch { return ""; }
}

export async function storeAiServiceSecret(service: AiServiceRecord, secret: string) {
  if (!secret) return;
  if (nativeSystemAvailable()) {
    await saveNativeSecret(secretAccount(service.id), secret);
    return;
  }
  try {
    sessionStorage.setItem(`ellies-book:ai-service-secret:${service.id}`, secret);
    if (service.persistKey) localStorage.setItem(`ellies-book:ai-provider-key:service-${service.id}`, secret);
    else localStorage.removeItem(`ellies-book:ai-provider-key:service-${service.id}`);
  } catch { throw new Error("Could not store the AI service credential on this device."); }
}

export async function removeAiServiceSecret(service: AiServiceRecord) {
  try {
    if (nativeSystemAvailable()) await deleteNativeSecret(secretAccount(service.id));
    sessionStorage.removeItem(`ellies-book:ai-service-secret:${service.id}`);
    localStorage.removeItem(`ellies-book:ai-provider-key:service-${service.id}`);
    await removeAiProviderKey({ id: `service-${service.id}`, persistKey: true } as never);
  } catch { /* Cleanup is best effort. */ }
}

export async function connectAiService(draft: Partial<AiServiceRecord> & { id: AiServiceRecord["id"] }, secret: string) {
  const base = defaultAiServiceDraft(draft.id);
  const service: AiServiceRecord = {
    id: draft.id,
    name: draft.name || base.name,
    endpoint: (draft.endpoint ?? base.endpoint).trim(),
    model: (draft.model ?? base.model).trim(),
    authMethod: draft.authMethod || base.authMethod,
    oauthClientId: draft.oauthClientId || "",
    persistKey: draft.persistKey !== false,
    connectedAt: new Date().toISOString(),
  };
  if (!service.model) throw new Error("Enter the model name.");
  if (!service.endpoint && service.id !== "gemini") throw new Error("Enter the provider endpoint.");
  if (service.id === "gemini" && service.authMethod === "api-key") service.endpoint = base.endpoint;
  if (service.id === "grok" && service.authMethod === "api-key") service.endpoint = base.endpoint;
  if (service.id === "grok" && service.authMethod === "openrouter-oauth") {
    service.endpoint = "https://openrouter.ai/api/v1";
    if (!draft.model) service.model = "x-ai/grok-4";
  }
  if (!secret && service.id !== "muse") throw new Error("Enter a key or finish sign-in before connecting.");
  const next = [...loadAiServices().filter((item) => item.id !== service.id), service];
  saveAiServices(next);
  if (!loadDefaultAiServiceId()) saveDefaultAiServiceId(service.id);
  if (secret) await storeAiServiceSecret(service, secret);
  const profile = normalizeAiProviderProfile({ ...aiServiceProfile(service), persistKey: service.persistKey });
  const profiles = [...loadAiProviderProfiles().filter((item) => item.id !== profile.id), profile];
  saveAiProviderProfiles(profiles);
  if (secret) await storeAiProviderKey(profile, secret);
  return service;
}

export async function disconnectAiService(id: AiServiceRecord["id"]) {
  const current = loadAiServices();
  const service = current.find((item) => item.id === id);
  const next = current.filter((item) => item.id !== id);
  saveAiServices(next);
  if (service) await removeAiServiceSecret(service);
  saveAiProviderProfiles(loadAiProviderProfiles().filter((item) => item.id !== `service-${id}`));
  if (loadDefaultAiServiceId() === id) saveDefaultAiServiceId(next[0]?.id ?? "");
}
