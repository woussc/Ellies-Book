"use client";

import {
  clearOAuthSession,
  exchangeGoogleCode,
  exchangeOpenRouterCode,
  parseOAuthCallback,
  readOAuthSession,
  stripOAuthParams,
} from "./ai-oauth-pkce.mjs";
import { connectAiService } from "./ai-service-store";

export async function completeAiOAuthCallback(href = location.href) {
  const url = new URL(href);
  const parsed = parseOAuthCallback(url.search);
  if (!parsed.ok && !parsed.error) return null;
  const session = readOAuthSession();
  const clean = stripOAuthParams(href);
  history.replaceState({}, "", clean);
  if (!parsed.ok) {
    clearOAuthSession();
    throw new Error(parsed.error || "Sign-in was cancelled.");
  }
  if (!session) throw new Error("This sign-in session expired. Start again from AI services.");
  if (session.state && parsed.state && session.state !== parsed.state) {
    clearOAuthSession();
    throw new Error("The sign-in state did not match. Start again from AI services.");
  }
  try {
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
        endpoint: "https://generativelanguage.googleapis.com/v1beta",
      }, tokens.accessToken);
      window.dispatchEvent(new Event("fenu:ai-services"));
      return "Gemini";
    }
    if (session.provider === "grok") {
      const tokens = await exchangeOpenRouterCode({ code: parsed.code, verifier: session.verifier });
      await connectAiService({
        id: "grok",
        authMethod: "openrouter-oauth",
        model: session.model || "x-ai/grok-4",
        endpoint: "https://openrouter.ai/api/v1",
      }, tokens.accessToken);
      window.dispatchEvent(new Event("fenu:ai-services"));
      return "Grok";
    }
    throw new Error("Unknown AI sign-in provider.");
  } finally {
    clearOAuthSession();
  }
}
