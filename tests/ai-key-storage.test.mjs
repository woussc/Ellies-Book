import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryWebStorage } from "./memory-web-storage.mjs";
import { connectAiService, confirmLegacyWebKey, readAiServiceSecret, loadAiServices } from "../app/book/ai-service-store.ts";
import { aiProviderWebKey } from "../app/book/ai-provider-profiles.ts";

test("Web save with persistKey false writes sessionStorage only, and a prior localStorage copy is removed", async () => {
  const { localStorage, sessionStorage } = installMemoryWebStorage();
  localStorage.setItem(aiProviderWebKey("service-gemini"), "old-key");
  await connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash", persistKey: false }, "session-key");
  assert.equal(sessionStorage.getItem(aiProviderWebKey("service-gemini")), "session-key");
  assert.equal(localStorage.getItem(aiProviderWebKey("service-gemini")), null);
  assert.equal(localStorage.getItem("ellies-book:ai-service-secret:gemini"), null);
});

test("With persistKey true, localStorage is written once under a single key, with no ai-service-secret write", async () => {
  const { localStorage } = installMemoryWebStorage();
  await connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash", persistKey: true }, "persist-key");
  assert.equal(localStorage.getItem(aiProviderWebKey("service-gemini")), "persist-key");
  assert.equal(localStorage.getItem("ellies-book:ai-service-secret:gemini"), null);
});

test("Legacy ai-service-secret migrate once and are deleted", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  await connectAiService({ id: "grok", authMethod: "api-key", model: "grok-4", persistKey: false }, "live-key");
  sessionStorage.removeItem(aiProviderWebKey("service-grok"));
  sessionStorage.setItem("ellies-book:ai-service-secret:grok", "legacy-session");
  const service = loadAiServices().find((item) => item.id === "grok");
  assert.equal(await readAiServiceSecret(service), "legacy-session");
  assert.equal(sessionStorage.getItem("ellies-book:ai-service-secret:grok"), null);
  assert.equal(sessionStorage.getItem(aiProviderWebKey("service-grok")), "legacy-session");
});

test("Migration Forget removes the localStorage copy and keeps the key readable in the session", async () => {
  const { localStorage, sessionStorage } = installMemoryWebStorage();
  await connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash", persistKey: true }, "persist-key");
  const saved = loadAiServices()[0];
  localStorage.setItem("ellies-book:ai-services:v1", JSON.stringify([{ ...saved, persistConfirmed: false, persistKey: true }]));
  const next = await confirmLegacyWebKey({ ...saved, persistConfirmed: false, persistKey: true }, false);
  assert.equal(next.persistKey, false);
  assert.equal(localStorage.getItem(aiProviderWebKey("service-gemini")), null);
  assert.equal(sessionStorage.getItem(aiProviderWebKey("service-gemini")), "persist-key");
  assert.equal(await readAiServiceSecret(next), "persist-key");
});

test("Read ignores a localStorage copy when persistKey is false", async () => {
  const { localStorage, sessionStorage } = installMemoryWebStorage();
  await connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash", persistKey: false }, "session-key");
  sessionStorage.removeItem(aiProviderWebKey("service-gemini"));
  localStorage.setItem(aiProviderWebKey("service-gemini"), " leftover");
  const service = loadAiServices()[0];
  assert.equal(await readAiServiceSecret({ ...service, persistKey: false }), "");
});
