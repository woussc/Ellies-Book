import test from "node:test";
import assert from "node:assert/strict";
import { exampleBudget } from "../app/book/model.mjs";
import { aiServiceExpired, aiServiceProfile, callAiService, redactAiSecret, sendAiServiceProposal, testAiServiceConnection } from "../app/book/ai-service-client.mjs";
import { museEndpointHint } from "../app/book/ai-service-catalog.mjs";

const budget = { ...exampleBudget(), sample: false };

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

test("Gemini, Grok and Muse share one OpenAI-compatible profile contract", () => {
  assert.equal(aiServiceProfile({ id: "gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash", authMethod: "api-key" }).endpoint, "https://generativelanguage.googleapis.com/v1beta/openai");
  assert.equal(aiServiceProfile({ id: "grok", endpoint: "https://api.x.ai/v1", model: "grok-4", authMethod: "api-key" }).endpoint, "https://api.x.ai/v1");
  assert.equal(aiServiceProfile({ id: "grok", authMethod: "openrouter-oauth" }).endpoint, "https://openrouter.ai/api/v1");
  assert.equal(aiServiceProfile({ id: "muse", endpoint: "https://muse.example/v1", model: "muse-1", authMethod: "bearer" }).model, "muse-1");
});

test("shared client posts chat completions and keeps the key in the authorization header", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({ choices: [{ message: { content: '{"ok":true}' } }] });
  };
  await testAiServiceConnection({ id: "grok", endpoint: "https://api.x.ai/v1", model: "grok-4", authMethod: "api-key" }, "secret-key", fetcher);
  assert.equal(calls[0].url, "https://api.x.ai/v1/chat/completions");
  assert.equal(calls[0].init.headers.authorization, "Bearer secret-key");
  assert.doesNotMatch(String(calls[0].init.body), /secret-key/);
});

test("Gemini OAuth uses generateContent with a bearer token and no query key", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), init });
    return jsonResponse({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] });
  };
  await callAiService(
    { id: "gemini", model: "gemini-2.5-flash", authMethod: "google-oauth" },
    "oauth-token",
    [{ role: "system", content: "Reply with JSON only." }, { role: "user", content: "ping" }],
    {},
    fetcher,
  );
  assert.match(calls[0].url, /models\/gemini-2.5-flash:generateContent$/);
  assert.equal(calls[0].init.headers.authorization, "Bearer oauth-token");
  assert.equal(calls[0].url.includes("oauth-token"), false);
});

test("sendAiServiceProposal parses cards and redacts secrets from provider errors", async () => {
  const result = await sendAiServiceProposal({
    service: { id: "muse", endpoint: "https://muse.example/v1", model: "muse-1", authMethod: "bearer" },
    secret: "muse-token",
    budget,
    snapshot: "# Our November",
    prompt: "Draft one spend",
    fetcher: async () => jsonResponse({
      choices: [{ message: { content: JSON.stringify({ cards: [{ kind: "spend", description: "Market", amount: 11, date: "2026-11-11", categoryName: budget.categories[1].name }] }) } }],
    }),
  });
  assert.equal(result.proposal.validation.valid, true);
  assert.equal(result.cards[0].description, "Market");
  assert.equal(redactAiSecret("Authorization Bearer secret-token failed"), "Authorization Bearer [redacted] failed");
  await assert.rejects(() => sendAiServiceProposal({
    service: { id: "grok", endpoint: "https://api.x.ai/v1", model: "grok-4", authMethod: "api-key" },
    secret: "secret-key",
    budget,
    snapshot: "# Our November",
    fetcher: async () => jsonResponse({ error: { message: "Bearer secret-key rejected" } }, 401),
  }), /\[redacted\]|rejected|failed/);
});

test("aiServiceProfile sends x-ai/grok-4 for legacy openrouter record saved as grok-4", () => {
  assert.equal(aiServiceProfile({ id: "grok", model: "grok-4", authMethod: "openrouter-oauth" }).model, "x-ai/grok-4");
});

test("callAiService rejects expired google-oauth without calling fetcher", async () => {
  let called = 0;
  await assert.rejects(() => callAiService(
    { id: "gemini", model: "gemini-2.5-flash", authMethod: "google-oauth", expiresAt: "2020-01-01T00:00:00.000Z" },
    "oauth-token",
    [{ role: "user", content: "ping" }],
    {},
    async () => { called += 1; return jsonResponse({}); },
  ), /sign-in has ended/);
  assert.equal(called, 0);
});

test("legacy google-oauth record without expiresAt is expired after 55 minutes", () => {
  const connectedAt = new Date(Date.now() - 56 * 60000).toISOString();
  assert.equal(aiServiceExpired({ authMethod: "google-oauth", connectedAt }), true);
  assert.equal(aiServiceExpired({ authMethod: "google-oauth", connectedAt: new Date().toISOString() }), false);
});

test("Muse endpoint hint tells iPhone users to use HTTPS instead of localhost", () => {
  assert.match(museEndpointHint(""), /HTTPS/);
  assert.match(museEndpointHint("http://localhost:11434"), /5G/);
  assert.match(museEndpointHint("https://muse.example/v1"), /this device/);
});
