import test from "node:test";
import assert from "node:assert/strict";
import {
  aiProviderPresets,
  buildProviderRequest,
  normalizeProviderConnection,
  normalizeProviderEndpoint,
  parseProviderResponse,
  providerErrorMessage,
} from "../app/book/ai-provider-model.mjs";

test("provider presets cover hosted and local OpenAI-compatible plus Anthropic providers", () => {
  assert.deepEqual(aiProviderPresets.map((preset) => preset.id), ["openai", "openrouter", "anthropic", "local"]);
  assert.equal(aiProviderPresets.every((preset) => normalizeProviderEndpoint(preset.kind, preset.endpoint)), true);
});

test("connection normalization completes provider base endpoints and rejects unsafe remote HTTP", () => {
  const openAi = normalizeProviderConnection({ name: "Mine", kind: "openai-compatible", endpoint: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" });
  assert.equal(openAi.endpoint, "https://openrouter.ai/api/v1/chat/completions");
  assert.ok(openAi.id);
  assert.equal(normalizeProviderConnection({ name: "Claude", kind: "anthropic", endpoint: "https://api.anthropic.com/v1", model: "claude" }).endpoint, "https://api.anthropic.com/v1/messages");
  assert.equal(normalizeProviderEndpoint("openai-compatible", "http://localhost:11434/v1"), "http://localhost:11434/v1/chat/completions");
  assert.equal(normalizeProviderEndpoint("openai-compatible", "http://192.168.1.20:11434/v1"), "http://192.168.1.20:11434/v1/chat/completions");
  assert.equal(normalizeProviderEndpoint("openai-compatible", "http://10.0.0.4:8000/v1/chat/completions"), "http://10.0.0.4:8000/v1/chat/completions");
  assert.throws(() => normalizeProviderEndpoint("openai-compatible", "http://example.com/v1"), /HTTPS/);
  assert.throws(() => normalizeProviderEndpoint("anthropic", "https://key:secret@example.com"), /password/);
  assert.throws(() => normalizeProviderConnection({ name: "Mine", kind: "anthropic", endpoint: "https://a.example", model: "m" }, [{ ...openAi, name: "mine" }]), /already exists/);
});

test("provider requests stay read-only and use each provider's wire shape", () => {
  const openAi = normalizeProviderConnection({ name: "Open", kind: "openai-compatible", endpoint: "https://api.example/v1", model: "test-model" });
  const openRequest = buildProviderRequest(openAi, "Where am I overspending?", "# Read-only budget pack");
  assert.equal(openRequest.auth.header, "Authorization");
  assert.equal(openRequest.auth.prefix, "Bearer ");
  const openBody = JSON.parse(openRequest.body);
  assert.equal(openBody.model, "test-model");
  assert.equal("temperature" in openBody, false, "reasoning models reject an explicit temperature");
  assert.equal(openBody.messages.at(-1).role, "user");
  assert.match(openBody.messages[0].content, /Never claim you changed/);
  assert.match(openBody.messages[1].content, /Where am I overspending/);

  const anthropic = normalizeProviderConnection({ name: "Claude", kind: "anthropic", endpoint: "https://api.anthropic.com/v1", model: "claude" });
  const anthropicRequest = buildProviderRequest(anthropic, "What is left?", "# pack");
  assert.equal(anthropicRequest.auth.header, "x-api-key");
  assert.equal(anthropicRequest.headers["anthropic-version"], "2023-06-01");
  assert.equal(anthropicRequest.headers["anthropic-dangerous-direct-browser-access"], "true");
  const anthropicBody = JSON.parse(anthropicRequest.body);
  assert.equal(anthropicBody.max_tokens, 900);
  assert.match(anthropicBody.system, /read-only/);
  assert.throws(() => buildProviderRequest(openAi, "", "# pack"), /Ask a question/);
});

test("provider responses extract answers and surface useful failures", () => {
  assert.equal(parseProviderResponse("openai-compatible", JSON.stringify({ choices: [{ message: { content: " Answer " } }] })), "Answer");
  assert.equal(parseProviderResponse("anthropic", JSON.stringify({ content: [{ type: "text", text: "One" }, { type: "tool_use" }, { type: "text", text: "Two" }] })), "One\nTwo");
  assert.throws(() => parseProviderResponse("openai-compatible", "not-json"), /valid JSON/);
  assert.throws(() => parseProviderResponse("openai-compatible", JSON.stringify({ error: { message: "bad key" } })), /bad key/);
  assert.match(providerErrorMessage(401, "{}"), /rejected the connection key/);
  assert.match(providerErrorMessage(404, JSON.stringify({ error: { message: "model missing" } })), /model missing/);
  assert.match(providerErrorMessage(503, "upstream down"), /unavailable/);
});
