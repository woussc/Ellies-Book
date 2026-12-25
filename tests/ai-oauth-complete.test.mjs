import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryWebStorage } from "./memory-web-storage.mjs";
import { AI_OAUTH_SESSION_KEY, writeOAuthSession } from "../app/book/ai-oauth-pkce.mjs";
import { completeAiOAuthCallback } from "../app/book/ai-oauth-complete.ts";

function session(storage, extra = {}) {
  writeOAuthSession({
    provider: extra.provider || "gemini",
    verifier: "v".repeat(43),
    state: extra.state ?? "a".repeat(22),
    clientId: "client",
    redirectUri: "https://example.test/app",
    model: extra.model || "gemini-2.5-flash",
    persistKey: false,
    ...extra,
  }, storage);
}

async function withFetch(fn, run) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  try { return await run(); }
  finally { globalThis.fetch = original; }
}

test("rejects when callback has no state", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  session(sessionStorage);
  let exchanged = 0;
  await withFetch(async () => { exchanged += 1; return new Response("{}"); }, async () => {
    await assert.rejects(() => completeAiOAuthCallback("https://example.test/app?code=abc"), /didn't match|already used|too long/);
  });
  assert.equal(exchanged, 0);
  assert.equal(sessionStorage.getItem(AI_OAUTH_SESSION_KEY), null);
});

test("rejects when session state is empty", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  sessionStorage.setItem(AI_OAUTH_SESSION_KEY, JSON.stringify({
    provider: "gemini", verifier: "v".repeat(43), state: "", createdAt: Date.now(),
  }));
  await assert.rejects(() => completeAiOAuthCallback("https://example.test/app?code=abc&state=abc"), /too long|already used|didn't match/);
  assert.equal(sessionStorage.getItem(AI_OAUTH_SESSION_KEY), null);
});

test("rejects when states differ", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  session(sessionStorage, { state: "a".repeat(22) });
  let exchanged = 0;
  await withFetch(async () => { exchanged += 1; return new Response("{}"); }, async () => {
    await assert.rejects(() => completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"b".repeat(22)}`), /didn't match/);
  });
  assert.equal(exchanged, 0);
  assert.equal(sessionStorage.getItem(AI_OAUTH_SESSION_KEY), null);
});

test("missing session clears and throws expired", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  await assert.rejects(() => completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"a".repeat(22)}`), /too long or was already used/);
  assert.equal(sessionStorage.getItem(AI_OAUTH_SESSION_KEY), null);
});

test("grok requires fenu_state even if top-level state matches", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  session(sessionStorage, { provider: "grok", model: "grok-4" });
  let exchanged = 0;
  await withFetch(async () => { exchanged += 1; return new Response("{}"); }, async () => {
    await assert.rejects(() => completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"a".repeat(22)}`), /didn't match/);
  });
  assert.equal(exchanged, 0);
});

test("callback cannot be replayed", async () => {
  const { sessionStorage } = installMemoryWebStorage();
  session(sessionStorage);
  await withFetch(async () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
    await completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"a".repeat(22)}`);
    await assert.rejects(() => completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"a".repeat(22)}`), /already used/);
  });
});

test("error_description is truncated to 200 chars", async () => {
  installMemoryWebStorage();
  const long = "x".repeat(250);
  await assert.rejects(
    () => completeAiOAuthCallback(`https://example.test/app?error=access_denied&error_description=${long}`),
    (error) => error instanceof Error && error.message.length <= 200,
  );
});

test("stripOAuthParams removes fenu_state and keeps hash", async () => {
  const { stripOAuthParams } = await import("../app/book/ai-oauth-pkce.mjs");
  assert.equal(stripOAuthParams("https://example.test/app?code=1&fenu_state=abc&keep=1#stay"), "/app?keep=1#stay");
});

test("gemini success stores expiresAt ≈ now+55min", async () => {
  installMemoryWebStorage();
  const { sessionStorage } = { sessionStorage: globalThis.sessionStorage };
  session(sessionStorage);
  const before = Date.now();
  await withFetch(async () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
    await completeAiOAuthCallback(`https://example.test/app?code=abc&state=${"a".repeat(22)}`);
  });
  const { loadAiServices } = await import("../app/book/ai-service-store.ts");
  const saved = loadAiServices().find((item) => item.id === "gemini");
  const at = Date.parse(saved.expiresAt);
  assert.ok(at >= before + 54 * 60000 && at <= Date.now() + 56 * 60000);
});
