// Client-side OAuth PKCE helpers. Secrets stay in session/local device storage
// and must never be written to logs, analytics, or proposal payloads.

const encoder = new TextEncoder();
const STATE_PATTERN = /^[A-Za-z0-9_-]{22,128}$/;

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_GEMINI_SCOPES = "https://www.googleapis.com/auth/generative-language";
export const OPENROUTER_AUTH_URL = "https://openrouter.ai/auth";
export const OPENROUTER_TOKEN_URL = "https://openrouter.ai/api/v1/auth/keys";
export const AI_OAUTH_SESSION_KEY = "ellies-book:ai-oauth:v1";
export const AI_OAUTH_ERROR_KEY = "ellies-book:ai-oauth-error:v1";
export const AI_OAUTH_DRAFT_KEY = "ellies-book:ai-oauth-draft:v1";

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function randomUrlSafe(byteLength = 32, random = crypto.getRandomValues.bind(crypto)) {
  if (!Number.isInteger(byteLength) || byteLength < 16 || byteLength > 96) {
    throw new Error("PKCE entropy must be between 16 and 96 bytes.");
  }
  return bytesToBase64Url(random(new Uint8Array(byteLength)));
}

export async function pkceChallengeS256(verifier, digest = crypto.subtle.digest.bind(crypto.subtle)) {
  if (typeof verifier !== "string" || verifier.length < 43 || verifier.length > 128) {
    throw new Error("The PKCE verifier is invalid.");
  }
  const hash = await digest("SHA-256", encoder.encode(verifier));
  return bytesToBase64Url(new Uint8Array(hash));
}

export async function createPkcePair(random, digest) {
  const verifier = randomUrlSafe(32, random);
  const challenge = await pkceChallengeS256(verifier, digest);
  const state = randomUrlSafe(16, random);
  return { verifier, challenge, state, method: "S256" };
}

export function oauthRedirectUri(locationLike = globalThis.location) {
  if (!locationLike?.origin || typeof locationLike.pathname !== "string") {
    throw new Error("OAuth needs the current page URL.");
  }
  return `${locationLike.origin}${locationLike.pathname}`;
}

function requireState(state) {
  if (typeof state !== "string" || !STATE_PATTERN.test(state)) throw new Error("The OAuth state is missing.");
}

export function buildGoogleOAuthUrl({ clientId, redirectUri, challenge, state, scopes = GOOGLE_GEMINI_SCOPES }) {
  if (typeof clientId !== "string" || !clientId.trim()) throw new Error("Add your Google client ID, or paste a Gemini API key instead.");
  if (typeof redirectUri !== "string" || !/^https?:\/\//.test(redirectUri)) throw new Error("Enter a valid OAuth redirect URL.");
  if (typeof challenge !== "string" || !challenge) throw new Error("The PKCE challenge is missing.");
  requireState(state);
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", clientId.trim());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  return url.toString();
}

export function buildOpenRouterOAuthUrl({ callbackUrl, challenge, state }) {
  if (typeof callbackUrl !== "string" || !/^https?:\/\//.test(callbackUrl)) throw new Error("Enter a valid OAuth callback URL.");
  if (typeof challenge !== "string" || !challenge) throw new Error("The PKCE challenge is missing.");
  requireState(state);
  const cb = new URL(callbackUrl);
  cb.searchParams.set("fenu_state", state);
  const url = new URL(OPENROUTER_AUTH_URL);
  url.searchParams.set("callback_url", cb.toString());
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  return url.toString();
}

export function parseOAuthCallback(search) {
  const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
  const error = params.get("error");
  if (error) return { ok: false, error: params.get("error_description") || error };
  let code = params.get("code") || "";
  let nonce = params.get("fenu_state") || "";
  if (nonce.includes("?code=")) {
    const [cleanNonce, glued] = nonce.split("?code=");
    nonce = cleanNonce;
    if (!code && glued) code = glued;
  }
  if (!code) return { ok: false, error: "" };
  return { ok: true, code, state: params.get("state") || "", nonce };
}

export function readOAuthSession(storage = globalThis.sessionStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(AI_OAUTH_SESSION_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.provider !== "string" || typeof parsed.verifier !== "string" || typeof parsed.state !== "string") return null;
    if (!parsed.state) return null;
    if (!Number.isFinite(parsed.createdAt) || Date.now() - parsed.createdAt > 600000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeOAuthSession(session, storage = globalThis.sessionStorage) {
  storage.setItem(AI_OAUTH_SESSION_KEY, JSON.stringify({ ...session, createdAt: Date.now() }));
}

export function clearOAuthSession(storage = globalThis.sessionStorage) {
  try { storage.removeItem(AI_OAUTH_SESSION_KEY); } catch { /* Best effort. */ }
}

export const expiresAtFromTokens = (tokens, now = Date.now()) =>
  new Date(now + ((Number(tokens.expiresIn) > 0 ? Number(tokens.expiresIn) : 3600) - 300) * 1000).toISOString();

async function readJson(response) {
  const text = await response.text();
  try { return JSON.parse(text); }
  catch { throw new Error("The sign-in service returned a non-JSON response."); }
}

export async function exchangeGoogleCode({ clientId, code, verifier, redirectUri, fetcher = fetch }) {
  if (!clientId || !code || !verifier || !redirectUri) throw new Error("Google sign-in is missing a required PKCE field.");
  const body = new URLSearchParams({
    client_id: clientId,
    code,
    code_verifier: verifier,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  });
  const response = await fetcher(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    redirect: "error",
  });
  const payload = await readJson(response);
  if (!response.ok || typeof payload?.access_token !== "string" || !payload.access_token) {
    throw new Error(payload?.error_description || payload?.error || "Google sign-in could not finish.");
  }
  return {
    accessToken: payload.access_token,
    refreshToken: typeof payload.refresh_token === "string" ? payload.refresh_token : "",
    expiresIn: Number(payload.expires_in) || 0,
    tokenType: payload.token_type || "Bearer",
  };
}

export async function exchangeOpenRouterCode({ code, verifier, fetcher = fetch }) {
  if (!code || !verifier) throw new Error("OpenRouter sign-in is missing a required PKCE field.");
  const response = await fetcher(OPENROUTER_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    redirect: "error",
  });
  const payload = await readJson(response);
  if (!response.ok || typeof payload?.key !== "string" || !payload.key) {
    throw new Error(payload?.error?.message || payload?.error || "OpenRouter sign-in could not finish.");
  }
  return { accessToken: payload.key, userId: payload.user_id || "" };
}

export function stripOAuthParams(href) {
  const url = new URL(href);
  for (const key of ["code", "state", "scope", "error", "error_description", "authuser", "prompt", "hd", "fenu_state"]) {
    url.searchParams.delete(key);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

function replaceControlChars(value, replacement) {
  let out = "";
  for (const ch of String(value ?? "")) {
    out += ch.charCodeAt(0) < 32 ? replacement : ch;
  }
  return out;
}

export function sanitizeOAuthError(value) {
  const msg = replaceControlChars(value, " ").slice(0, 200).trim();
  return msg || "Sign-in was cancelled.";
}
