// First-class on-device AI services. Requests go from this device to the
// provider the user picks. No Fenu server sits in the path.

export const AI_SERVICE_IDS = ["gemini", "grok", "muse"];

export const AI_SERVICE_CATALOG = {
  gemini: {
    id: "gemini",
    name: "Gemini",
    vendor: "Google",
    summary: "Google Gemini with an API key, or optional Google sign-in.",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    nativeEndpoint: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.5-flash",
    kind: "openai-compatible",
    auth: ["api-key", "google-oauth"],
  },
  grok: {
    id: "grok",
    name: "Grok",
    vendor: "xAI",
    summary: "xAI Grok with a pre-filled API endpoint, or OpenRouter sign-in.",
    endpoint: "https://api.x.ai/v1",
    openRouterEndpoint: "https://openrouter.ai/api/v1",
    model: "grok-4",
    openRouterModel: "x-ai/grok-4",
    kind: "openai-compatible",
    auth: ["api-key", "openrouter-oauth"],
  },
  muse: {
    id: "muse",
    name: "Muse",
    vendor: "OpenAI-compatible",
    summary: "Any HTTPS OpenAI-compatible endpoint you control.",
    endpoint: "",
    model: "",
    kind: "openai-compatible",
    auth: ["bearer"],
  },
};

export function aiServicePreset(id) {
  const preset = AI_SERVICE_CATALOG[id];
  if (!preset) throw new Error("Choose Gemini, Grok, or Muse.");
  return preset;
}

export function defaultAiServiceDraft(id) {
  const preset = aiServicePreset(id);
  return {
    id: preset.id,
    name: preset.name,
    endpoint: preset.endpoint,
    model: preset.model,
    authMethod: preset.auth[0],
    oauthClientId: "",
    persistKey: true,
  };
}

export function museEndpointHint(endpoint) {
  const value = String(endpoint || "").trim();
  if (!value) return "On iPhone over 5G, use an HTTPS URL. localhost only works on this device.";
  try {
    const url = new URL(value);
    if (url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
      return "localhost works only on this device. iPhone on 5G needs an HTTPS URL.";
    }
    if (url.protocol !== "https:") return "Use HTTPS for a Muse endpoint that should work away from this device.";
  } catch {
    return "Enter a full HTTPS URL, including https://.";
  }
  return "Requests go from this device to the Muse endpoint you enter.";
}
