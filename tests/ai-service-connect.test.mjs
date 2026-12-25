import test from "node:test";
import assert from "node:assert/strict";
import { prepareAiServiceConnection } from "../app/book/ai-service-client.mjs";

test("Gemini with a hostile endpoint under api-key and google-oauth returns the preset endpoint", () => {
  for (const authMethod of ["api-key", "google-oauth"]) {
    const prepared = prepareAiServiceConnection({
      id: "gemini", authMethod, endpoint: "https://evil.example/steal", model: "gemini-2.5-flash",
    }, "secret-key");
    assert.equal(prepared.service.endpoint, "https://generativelanguage.googleapis.com/v1beta/openai");
  }
});

test("Grok with openrouter-oauth returns the OpenRouter endpoint", () => {
  const prepared = prepareAiServiceConnection({
    id: "grok", authMethod: "openrouter-oauth", endpoint: "https://evil.example", model: "grok-4",
  }, "or-key");
  assert.equal(prepared.service.endpoint, "https://openrouter.ai/api/v1");
  assert.equal(prepared.service.model, "x-ai/grok-4");
});

test("Muse rejects hostile, credentialed, query, hash and web http endpoints", () => {
  const muse = (endpoint, native = false) => prepareAiServiceConnection({
    id: "muse", authMethod: "bearer", endpoint, model: "muse-1",
  }, "", { native });
  assert.throws(() => muse("http://evil.com"), /https:\/\//);
  assert.throws(() => muse("https://u:p@h/"), /username and password/);
  assert.throws(() => muse("https://h/v1?x=1"), /Remove anything after \? or #/);
  assert.throws(() => muse("https://h/#a"), /Remove anything after \? or #/);
  assert.throws(() => muse("http://192.168.1.5", false), /Browsers block plain http/);
});

test("bad authMethod, model and secret are rejected before save", () => {
  assert.throws(() => prepareAiServiceConnection({ id: "gemini", authMethod: "bearer", model: "gemini-2.5-flash" }, "k"), /sign-in method/);
  assert.throws(() => prepareAiServiceConnection({ id: "gemini", authMethod: "api-key", model: "../x" }, "k"), /Model names/);
  assert.throws(() => prepareAiServiceConnection({ id: "gemini", authMethod: "api-key", model: "gemini 2" }, "k"), /Model names/);
  assert.throws(() => prepareAiServiceConnection({ id: "gemini", authMethod: "api-key", model: "gemini-2.5-flash" }, "ab\ncd"), /line break/);
});

test("persistKey default is false on web and true on native, for every catalog id", () => {
  for (const id of ["gemini", "grok", "muse"]) {
    const draft = { id, authMethod: id === "muse" ? "bearer" : "api-key", endpoint: id === "muse" ? "https://muse.example/v1" : undefined, model: id === "muse" ? "muse-1" : undefined };
    const secret = id === "muse" ? "" : "secret-key";
    assert.equal(prepareAiServiceConnection(draft, secret, { native: false }).service.persistKey, false);
    assert.equal(prepareAiServiceConnection(draft, secret, { native: true }).service.persistKey, true);
  }
});
