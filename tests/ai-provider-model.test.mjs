import test from "node:test";
import assert from "node:assert/strict";
import { aiProviderRequest, readBoundedBody } from "../app/book/ai-provider-model.mjs";

const profile = (endpoint, kind = "openai-compatible") => ({
  id: "p", name: "P", kind, endpoint, model: "m", visionEnabled: false, persistKey: false, customHeaders: {},
});

test("aiProviderRequest builds gemini openai-compat url without /v1", () => {
  const request = aiProviderRequest(profile("https://generativelanguage.googleapis.com/v1beta/openai"), "k", [{ role: "user", content: "hi" }]);
  assert.equal(request.url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
});

test("aiProviderRequest keeps xAI /v1/chat/completions", () => {
  const request = aiProviderRequest(profile("https://api.x.ai/v1"), "k", [{ role: "user", content: "hi" }]);
  assert.equal(request.url, "https://api.x.ai/v1/chat/completions");
});

test("aiProviderRequest keeps openrouter /v1/chat/completions", () => {
  const request = aiProviderRequest(profile("https://openrouter.ai/api/v1"), "k", [{ role: "user", content: "hi" }]);
  assert.equal(request.url, "https://openrouter.ai/api/v1/chat/completions");
});

test("aiProviderRequest bare host gets /v1", () => {
  const request = aiProviderRequest(profile("https://api.openai.com"), "k", [{ role: "user", content: "hi" }]);
  assert.equal(request.url, "https://api.openai.com/v1/chat/completions");
});

test("aiProviderRequest anthropic base adds /v1/messages", () => {
  const request = aiProviderRequest(profile("https://api.anthropic.com", "anthropic-compatible"), "k", [{ role: "user", content: "hi" }]);
  assert.equal(request.url, "https://api.anthropic.com/v1/messages");
});

test("openai body includes max_tokens when maxTokens given", () => {
  const request = aiProviderRequest(profile("https://api.x.ai/v1"), "k", [{ role: "user", content: "hi" }], { maxTokens: 32 });
  assert.equal(JSON.parse(request.init.body).max_tokens, 32);
});

test("openai body omits max_tokens when absent", () => {
  const request = aiProviderRequest(profile("https://api.x.ai/v1"), "k", [{ role: "user", content: "hi" }]);
  assert.equal("max_tokens" in JSON.parse(request.init.body), false);
});

test("max_tokens clamps to 8192", () => {
  const request = aiProviderRequest(profile("https://api.x.ai/v1"), "k", [{ role: "user", content: "hi" }], { maxTokens: 9000 });
  assert.equal(JSON.parse(request.init.body).max_tokens, 8192);
});

test("readBoundedBody rejects oversized declared responses", async () => {
  const response = new Response("{}", { headers: { "content-length": "200001" } });
  await assert.rejects(() => readBoundedBody(response, 200000), /too large/);
});
