import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryWebStorage } from "./memory-web-storage.mjs";
import { connectAiService, loadAiServices } from "../app/book/ai-service-store.ts";
import { loadAiProviderProfiles } from "../app/book/ai-provider-profiles.ts";

test("failing validation leaves zero writes", async () => {
  const { localStorage } = installMemoryWebStorage();
  await assert.rejects(() => connectAiService({ id: "gemini", authMethod: "api-key", model: "../x" }, "secret-key"), /Model names/);
  assert.equal(localStorage.getItem("ellies-book:ai-services:v1"), null);
  assert.equal(loadAiServices().length, 0);
  assert.equal(loadAiProviderProfiles().length, 0);
});

test("injected save failure restores the snapshot and the previous secret", async () => {
  const { localStorage, sessionStorage } = installMemoryWebStorage();
  await connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash", persistKey: false }, "first-key");
  const originalSet = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (key, value) => {
    if (key === "ellies-book:ai-services:v1" && String(value).includes("gemini-2.5-pro")) {
      throw new Error("disk full");
    }
    return originalSet(key, value);
  };
  await assert.rejects(
    () => connectAiService({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-pro", persistKey: false }, "second-key"),
    /Couldn't save Gemini. Nothing was changed/,
  );
  assert.equal(loadAiServices()[0].model, "gemini-2.5-flash");
  assert.equal(sessionStorage.getItem("ellies-book:ai-provider-key:service-gemini"), "first-key");
});
