"use client";

import type { AiProviderProfile } from "./ai-provider-model.mjs";
import { validateAiProviderProfile } from "./ai-provider-model.mjs";
import { deleteNativeSecret, nativeSystemAvailable, readNativeSecret, saveNativeSecret } from "./native-system";

export const aiProfilesKey = "ellies-book:ai-profiles:v1";
export const aiProviderKeyAccount = (id: string) => `ai-provider:${id}`;
export const aiProviderWebKey = (id: string) => `ellies-book:ai-provider-key:${id}`;
const memoryProviderKeys = new Map<string, string>();

export function loadAiProviderProfiles(): AiProviderProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(aiProfilesKey) || "[]");
    return Array.isArray(parsed) ? parsed.filter((profile) => validateAiProviderProfile(profile).valid) : [];
  } catch { return []; }
}
export function saveAiProviderProfiles(profiles: AiProviderProfile[]) {
  try { localStorage.setItem(aiProfilesKey, JSON.stringify(profiles)); } catch { throw new Error("Could not save the provider profile on this device."); }
}
export async function readAiProviderKey(profile: AiProviderProfile, memoryKey = "") {
  if (memoryKey) return memoryKey;
  try {
    if (nativeSystemAvailable()) return profile.persistKey ? await readNativeSecret(aiProviderKeyAccount(profile.id)) : memoryProviderKeys.get(profile.id) || "";
    return sessionStorage.getItem(aiProviderWebKey(profile.id)) || (profile.persistKey ? localStorage.getItem(aiProviderWebKey(profile.id)) : "") || "";
  } catch { return ""; }
}
export async function storeAiProviderKey(profile: AiProviderProfile, key: string) {
  if (!key) return;
  if (nativeSystemAvailable()) {
    if (profile.persistKey) await saveNativeSecret(aiProviderKeyAccount(profile.id), key);
    else memoryProviderKeys.set(profile.id, key);
    return;
  }
  try {
    sessionStorage.setItem(aiProviderWebKey(profile.id), key);
    if (profile.persistKey) localStorage.setItem(aiProviderWebKey(profile.id), key);
    else localStorage.removeItem(aiProviderWebKey(profile.id));
  } catch { throw new Error("Could not store the provider key on this device."); }
}
export async function removeAiProviderKey(profile: AiProviderProfile) {
  try {
    memoryProviderKeys.delete(profile.id);
    if (nativeSystemAvailable()) await deleteNativeSecret(aiProviderKeyAccount(profile.id));
    sessionStorage.removeItem(aiProviderWebKey(profile.id));
    localStorage.removeItem(aiProviderWebKey(profile.id));
  } catch { /* Cleanup is best effort. */ }
}
