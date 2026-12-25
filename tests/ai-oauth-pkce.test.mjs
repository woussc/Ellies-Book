import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleOAuthUrl,
  buildOpenRouterOAuthUrl,
  createPkcePair,
  exchangeGoogleCode,
  exchangeOpenRouterCode,
  parseOAuthCallback,
  pkceChallengeS256,
  randomUrlSafe,
  stripOAuthParams,
} from "../app/book/ai-oauth-pkce.mjs";

test("PKCE verifier and S256 challenge are URL-safe and deterministic for a fixed digest", async () => {
  const verifier = "a".repeat(43);
  const challenge = await pkceChallengeS256(verifier);
  assert.match(challenge, /^[A-Za-z0-9_-]+$/);
  assert.equal(challenge.includes("="), false);
  assert.equal(await pkceChallengeS256(verifier), challenge);
  assert.throws(() => randomUrlSafe(8), /16 and 96/);
});

test("createPkcePair returns S256 fields without putting the verifier in a URL helper", async () => {
  const pair = await createPkcePair();
  assert.equal(pair.method, "S256");
  assert.ok(pair.verifier.length >= 43);
  assert.equal(pair.challenge, await pkceChallengeS256(pair.verifier));
  const google = buildGoogleOAuthUrl({
    clientId: "fenu-test.apps.googleusercontent.com",
    redirectUri: "https://example.test/Ellies-Book/",
    challenge: pair.challenge,
    state: pair.state,
  });
  assert.match(google, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  assert.match(google, /code_challenge_method=S256/);
  assert.doesNotMatch(google, new RegExp(pair.verifier));
  const openrouter = buildOpenRouterOAuthUrl({
    callbackUrl: "http://localhost:3000/",
    challenge: pair.challenge,
    state: pair.state,
  });
  assert.match(openrouter, /^https:\/\/openrouter\.ai\/auth\?/);
  assert.match(openrouter, /code_challenge_method=S256/);
});

test("OAuth callback parsing and URL cleanup keep secrets out of the address bar", () => {
  assert.deepEqual(parseOAuthCallback("?code=abc&state=xyz"), { ok: true, code: "abc", state: "xyz", nonce: "" });
  assert.equal(parseOAuthCallback("?error=access_denied").ok, false);
  assert.equal(stripOAuthParams("https://example.test/app?code=secret&state=xyz&keep=1"), "/app?keep=1");
});

test("google url has no cloud-platform, access_type or prompt", async () => {
  const pair = await createPkcePair();
  const google = buildGoogleOAuthUrl({
    clientId: "client.apps.googleusercontent.com",
    redirectUri: "https://example.test/Ellies-Book/",
    challenge: pair.challenge,
    state: pair.state,
  });
  assert.doesNotMatch(google, /cloud-platform/);
  assert.doesNotMatch(google, /access_type/);
  assert.doesNotMatch(google, /prompt=/);
  assert.match(google, /generative-language/);
});

test("buildGoogleOAuthUrl rejects capacitor://localhost redirect", async () => {
  const pair = await createPkcePair();
  assert.throws(() => buildGoogleOAuthUrl({
    clientId: "client",
    redirectUri: "capacitor://localhost",
    challenge: pair.challenge,
    state: pair.state,
  }), /redirect/);
});

test("buildOpenRouterOAuthUrl requires state", async () => {
  const pair = await createPkcePair();
  assert.throws(() => buildOpenRouterOAuthUrl({
    callbackUrl: "https://example.test/",
    challenge: pair.challenge,
    state: "",
  }), /state/);
});

test("openrouter callback_url carries fenu_state", async () => {
  const pair = await createPkcePair();
  const openrouter = buildOpenRouterOAuthUrl({
    callbackUrl: "https://example.test/app",
    challenge: pair.challenge,
    state: pair.state,
  });
  const callback = new URL(openrouter).searchParams.get("callback_url");
  assert.equal(new URL(callback).searchParams.get("fenu_state"), pair.state);
});

test("parseOAuthCallback returns nonce separately", () => {
  assert.deepEqual(parseOAuthCallback("?code=abc&fenu_state=nonce1&state=xyz"), {
    ok: true, code: "abc", state: "xyz", nonce: "nonce1",
  });
});

test("parseOAuthCallback splits nonce when ?code is glued on", () => {
  const parsed = parseOAuthCallback("?fenu_state=abc?code=xyz");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.nonce, "abc");
  assert.equal(parsed.code, "xyz");
});

test("readOAuthSession rejects empty state", async () => {
  const { readOAuthSession, writeOAuthSession, AI_OAUTH_SESSION_KEY } = await import("../app/book/ai-oauth-pkce.mjs");
  const storage = memoryStorage();
  storage.setItem(AI_OAUTH_SESSION_KEY, JSON.stringify({ provider: "gemini", verifier: "v", state: "", createdAt: Date.now() }));
  assert.equal(readOAuthSession(storage), null);
  writeOAuthSession({ provider: "gemini", verifier: "v".repeat(43), state: "a".repeat(22) }, storage);
  assert.equal(readOAuthSession(storage).state, "a".repeat(22));
});

test("readOAuthSession rejects sessions older than 10 minutes", async () => {
  const { readOAuthSession, AI_OAUTH_SESSION_KEY } = await import("../app/book/ai-oauth-pkce.mjs");
  const storage = memoryStorage();
  storage.setItem(AI_OAUTH_SESSION_KEY, JSON.stringify({
    provider: "gemini", verifier: "v", state: "a".repeat(22), createdAt: Date.now() - 600001,
  }));
  assert.equal(readOAuthSession(storage), null);
});

test("expiresAtFromTokens defaults to 55 minutes when expires_in is 0", async () => {
  const { expiresAtFromTokens } = await import("../app/book/ai-oauth-pkce.mjs");
  const now = Date.parse("2026-12-25T00:00:00.000Z");
  assert.equal(expiresAtFromTokens({ expiresIn: 0 }, now), new Date(now + 55 * 60 * 1000).toISOString());
});

test("stripOAuthParams removes fenu_state and keeps hash", async () => {
  const { stripOAuthParams } = await import("../app/book/ai-oauth-pkce.mjs");
  assert.equal(stripOAuthParams("https://example.test/app?code=secret&fenu_state=abc&keep=1#stay"), "/app?keep=1#stay");
});

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("Google and OpenRouter token exchange use PKCE fields and never require logging the secret", async () => {
  const google = await exchangeGoogleCode({
    clientId: "client",
    code: "code",
    verifier: "v".repeat(43),
    redirectUri: "https://example.test/",
    fetcher: async (url, init) => {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      assert.match(String(init.body), /code_verifier=/);
      assert.doesNotMatch(String(init.body), /client_secret=/);
      return new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600, token_type: "Bearer" }), { status: 200 });
    },
  });
  assert.equal(google.accessToken, "ya29.test");
  const openrouter = await exchangeOpenRouterCode({
    code: "code",
    verifier: "v".repeat(43),
    fetcher: async (url, init) => {
      assert.equal(url, "https://openrouter.ai/api/v1/auth/keys");
      assert.match(String(init.body), /"code_verifier"/);
      return new Response(JSON.stringify({ key: "sk-or-test", user_id: "user_1" }), { status: 200 });
    },
  });
  assert.equal(openrouter.accessToken, "sk-or-test");
});
