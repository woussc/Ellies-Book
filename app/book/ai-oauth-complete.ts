"use client";

import {
  clearOAuthSession,
  exchangeGoogleCode,
  exchangeOpenRouterCode,
  expiresAtFromTokens,
  parseOAuthCallback,
  readOAuthSession,
  sanitizeOAuthError,
  stripOAuthParams,
} from "./ai-oauth-pkce.mjs";
import { normalizeAiServiceModel } from "./ai-service-catalog.mjs";
import { connectAiService } from "./ai-service-store";
import { nativeSystemAvailable } from "./native-system";

export async function completeAiOAuthCallback(href = location.href) {
  const url = new URL(href);
  const parsed = parseOAuthCallback(url.search);
  if (!parsed.ok && !parsed.error && !url.searchParams.has("code") && !url.searchParams.has("error") && !url.searchParams.has("fenu_state")) {
    return null;
  }
  const session = readOAuthSession();
  history.replaceState({}, "", stripOAuthParams(href));
  clearOAuthSession();
  if (!parsed.ok) throw new Error(sanitizeOAuthError(parsed.error));
  if (!session) throw new Error("This sign-in took too long or was already used. Start again from AI services.");
  const returned = session.provider === "grok" ? parsed.nonce : parsed.state;
  if (!returned || !session.state || returned !== session.state) {
    throw new Error("This sign-in didn't match the one you started, so we stopped. Start again from AI services.");
  }
  if (session.provider === "gemini") {
    const tokens = await exchangeGoogleCode({
      clientId: session.clientId,
      code: parsed.code,
      verifier: session.verifier,
      redirectUri: session.redirectUri,
    });
    await connectAiService({
      id: "gemini",
      authMethod: "google-oauth",
      oauthClientId: session.clientId,
      model: session.model || "gemini-2.5-flash",
      persistKey: nativeSystemAvailable() ? true : session.persistKey === true,
      persistConfirmed: true,
      expiresAt: expiresAtFromTokens(tokens),
    }, tokens.accessToken);
    window.dispatchEvent(new Event("fenu:ai-services"));
    return "Gemini";
  }
  if (session.provider === "grok") {
    const tokens = await exchangeOpenRouterCode({ code: parsed.code, verifier: session.verifier });
    await connectAiService({
      id: "grok",
      authMethod: "openrouter-oauth",
      model: normalizeAiServiceModel("grok", "openrouter-oauth", session.model),
      persistKey: nativeSystemAvailable() ? true : session.persistKey === true,
      persistConfirmed: true,
    }, tokens.accessToken);
    window.dispatchEvent(new Event("fenu:ai-services"));
    return "Grok";
  }
  throw new Error("Unknown AI sign-in provider.");
}
