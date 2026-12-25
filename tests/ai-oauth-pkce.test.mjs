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
  assert.deepEqual(parseOAuthCallback("?code=abc&state=xyz"), { ok: true, code: "abc", state: "xyz" });
  assert.equal(parseOAuthCallback("?error=access_denied").ok, false);
  assert.equal(stripOAuthParams("https://example.test/app?code=secret&state=xyz&keep=1"), "/app?keep=1");
});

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
