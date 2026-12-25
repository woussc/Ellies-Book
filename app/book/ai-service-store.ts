"use client";

import { AI_SERVICE_IDS } from "./ai-service-catalog.mjs";
import { loadAiProviderProfiles, saveAiProviderProfiles, readAiProviderKey, storeAiProviderKey, removeAiProviderKey } from "./ai-provider-profiles";
import { aiServiceProfile, prepareAiServiceConnection } from "./ai-service-client.mjs";
import { normalizeAiProviderProfile } from "./ai-provider-model.mjs";
import { nativeSystemAvailable, readNativeSecret, deleteNativeSecret } from "./native-system";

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
  persistConfirmed?: boolean;
  connectedAt: string;
  expiresAt?: string;
  keyStorageVersion?: 2;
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

function providerProfile(service: AiServiceRecord) {
  return normalizeAiProviderProfile(aiServiceProfile(service) as Record<string, unknown>);
}

async function migrateLegacySecret(service: AiServiceRecord) {
  const profile = providerProfile(service);
  const current = await readAiProviderKey(profile);
  if (current) return current;
  try {
    if (nativeSystemAvailable()) {
      const legacy = await readNativeSecret(secretAccount(service.id));
      if (legacy) {
        await storeAiProviderKey({ ...profile, persistKey: true }, legacy);
        await deleteNativeSecret(secretAccount(service.id));
        return legacy;
      }
      return "";
    }
    const legacy = sessionStorage.getItem(`ellies-book:ai-service-secret:${service.id}`) || "";
    if (legacy) {
      await storeAiProviderKey(profile, legacy);
      sessionStorage.removeItem(`ellies-book:ai-service-secret:${service.id}`);
      return legacy;
    }
  } catch { /* Best effort migration. */ }
  return "";
}

export async function readAiServiceSecret(service: AiServiceRecord) {
  try {
    const current = await readAiProviderKey(providerProfile(service));
    if (current) return current;
    return await migrateLegacySecret(service);
  } catch { return ""; }
}

export async function storeAiServiceSecret(service: AiServiceRecord, secret: string) {
  if (!secret) return;
  await storeAiProviderKey(providerProfile(service), secret);
}

export async function removeAiServiceSecret(service: AiServiceRecord) {
  try {
    if (nativeSystemAvailable()) await deleteNativeSecret(secretAccount(service.id));
    sessionStorage.removeItem(`ellies-book:ai-service-secret:${service.id}`);
    localStorage.removeItem(`ellies-book:ai-provider-key:service-${service.id}`);
    await removeAiProviderKey(providerProfile({ ...service, persistKey: true }));
  } catch { /* Cleanup is best effort. */ }
}

export function legacyWebKeys(services = loadAiServices()) {
  if (typeof window === "undefined" || nativeSystemAvailable()) return [];
  return services.filter((service) => {
    if (service.persistConfirmed) return false;
    try { return Boolean(localStorage.getItem(`ellies-book:ai-provider-key:service-${service.id}`)); }
    catch { return false; }
  });
}

export async function confirmLegacyWebKey(service: AiServiceRecord, remember: boolean) {
  const secret = localStorage.getItem(`ellies-book:ai-provider-key:service-${service.id}`)
    || await readAiServiceSecret(service);
  const next = { ...service, persistKey: remember, persistConfirmed: true, keyStorageVersion: 2 as const };
  if (secret) {
    if (remember) {
      sessionStorage.setItem(`ellies-book:ai-provider-key:service-${service.id}`, secret);
      localStorage.setItem(`ellies-book:ai-provider-key:service-${service.id}`, secret);
    } else {
      sessionStorage.setItem(`ellies-book:ai-provider-key:service-${service.id}`, secret);
      localStorage.removeItem(`ellies-book:ai-provider-key:service-${service.id}`);
    }
  }
  saveAiServices(loadAiServices().map((item) => item.id === service.id ? next : item));
  const profiles = loadAiProviderProfiles().map((profile) => profile.id === `service-${service.id}` ? { ...profile, persistKey: remember } : profile);
  saveAiProviderProfiles(profiles);
  return next;
}

export async function connectAiService(draft: Partial<AiServiceRecord> & { id: AiServiceRecord["id"] }, secret: string) {
  const native = nativeSystemAvailable();
  const prepared = prepareAiServiceConnection(draft, secret, { native });
  const service = prepared.service as AiServiceRecord;
  const snapshot = {
    services: loadAiServices(),
    profiles: loadAiProviderProfiles(),
    defaultId: loadDefaultAiServiceId(),
    secret: await readAiServiceSecret({ ...service, persistKey: true }).catch(() => ""),
  };
  try {
    const profile = normalizeAiProviderProfile(prepared.profileInput as Record<string, unknown>);
    if (prepared.secret) await storeAiProviderKey(profile, prepared.secret);
    const profiles = [...snapshot.profiles.filter((item) => item.id !== profile.id), profile];
    saveAiProviderProfiles(profiles);
    const next = [...snapshot.services.filter((item) => item.id !== service.id), service];
    saveAiServices(next);
    if (!snapshot.defaultId) saveDefaultAiServiceId(service.id);
    return service;
  } catch {
    try {
      saveAiServices(snapshot.services);
      saveAiProviderProfiles(snapshot.profiles);
      saveDefaultAiServiceId(snapshot.defaultId);
      const profile = normalizeAiProviderProfile(prepared.profileInput as Record<string, unknown>);
      if (snapshot.secret) await storeAiProviderKey(profile, snapshot.secret);
      else await removeAiProviderKey(profile);
    } catch { /* Restore is best effort. */ }
    throw new Error(`Couldn't save ${service.name}. Nothing was changed.`);
  }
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
