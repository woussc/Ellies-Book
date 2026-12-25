import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAiServiceModel } from "../app/book/ai-service-catalog.mjs";

test("normalizeAiServiceModel maps grok openrouter and key modes", () => {
  assert.equal(normalizeAiServiceModel("grok", "openrouter-oauth", "grok-4"), "x-ai/grok-4");
  assert.equal(normalizeAiServiceModel("grok", "openrouter-oauth", ""), "x-ai/grok-4");
  assert.equal(normalizeAiServiceModel("grok", "openrouter-oauth", "x-ai/grok-4-fast"), "x-ai/grok-4-fast");
  assert.equal(normalizeAiServiceModel("grok", "openrouter-oauth", "openai/gpt-4o"), "openai/gpt-4o");
  assert.equal(normalizeAiServiceModel("grok", "api-key", "grok-4"), "grok-4");
  assert.equal(normalizeAiServiceModel("grok", "api-key", "x-ai/grok-4"), "grok-4");
  assert.equal(normalizeAiServiceModel("gemini", "api-key", ""), "gemini-2.5-flash");
});
