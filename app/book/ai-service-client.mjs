// Shared Gemini / Grok / Muse client. One typed contract, no duplicated transport.

import { aiProviderRequest, normalizeAiProviderProfile, readBoundedBody, sendAiProviderRequest, validateAiEndpoint } from "./ai-provider-model.mjs";
import { AI_SERVICE_COPY, AI_SERVICE_IDS, aiServicePreset, normalizeAiServiceModel } from "./ai-service-catalog.mjs";
import { buildAskAiProposalMessages, proposalFromProviderText } from "./ai-proposal-cards.mjs";

const SECRET_PATTERN = /(bearer\s+)[a-z0-9._-]+/gi;
const MODEL_PATTERN = /^[A-Za-z0-9._:/-]+$/;

export function redactAiSecret(value) {
  return String(value ?? "").replace(SECRET_PATTERN, "$1[redacted]").replace(/(api[_-]?key|token|secret)=([^&\s]+)/gi, "$1=[redacted]");
}

export function resolveAiServiceEndpoint(service) {
  const preset = aiServicePreset(service.id);
  if (!preset.auth.includes(service.authMethod)) throw new Error("Choose a sign-in method that works with this service.");
  if (service.id === "gemini") return preset.endpoint;
  if (service.id === "grok") return service.authMethod === "openrouter-oauth" ? preset.openRouterEndpoint : preset.endpoint;
  const check = validateAiEndpoint(String(service.endpoint ?? "").trim());
  if (!check.valid) throw new Error(check.error);
  return check.url.toString().replace(/\/+$/, "");
}

export function aiServiceExpired(service, now = Date.now()) {
  if (service.authMethod !== "google-oauth") return false;
  const at = Date.parse(service.expiresAt || "");
  return Number.isFinite(at) ? at <= now : Date.parse(service.connectedAt) + 55 * 60000 <= now;
}

export function aiServiceProfile(service) {
  const preset = aiServicePreset(service.id);
  return {
    id: `service-${service.id}`,
    name: preset.name,
    kind: "openai-compatible",
    endpoint: resolveAiServiceEndpoint(service),
    model: normalizeAiServiceModel(service.id, service.authMethod, service.model),
    visionEnabled: service.id !== "muse",
    persistKey: service.persistKey === true,
    customHeaders: {},
  };
}

export function prepareAiServiceConnection(draft, secret, { native = false } = {}) {
  if (!draft?.id || !AI_SERVICE_IDS.includes(draft.id)) throw new Error("Choose Gemini, Grok or Muse.");
  const preset = aiServicePreset(draft.id);
  const authMethod = draft.authMethod || preset.auth[0];
  if (!preset.auth.includes(authMethod)) throw new Error(`That sign-in method isn't available for ${preset.name}.`);
  const model = normalizeAiServiceModel(draft.id, authMethod, draft.model);
  if (!String(model || "").trim()) throw new Error("Enter the model name.");
  if (model.length > 120 || !MODEL_PATTERN.test(model) || model.includes("..")) {
    throw new Error("Model names can use letters, numbers and . _ : / - only.");
  }
  const endpoint = resolveAiServiceEndpoint({ id: draft.id, authMethod, endpoint: draft.endpoint, model });
  if (draft.id === "muse") {
    const url = new URL(endpoint);
    if (url.search || url.hash) throw new Error("Remove anything after ? or # from the endpoint.");
    if (!native && url.protocol === "http:") {
      throw new Error("Browsers block plain http:// from this page. Use an https:// address, or use the iOS app for local models.");
    }
  }
  const trimmed = String(secret ?? "").trim();
  if (!trimmed && draft.id !== "muse") throw new Error("Enter a key or finish sign-in before connecting.");
  if (trimmed.length > 4096 || /[\r\n\0]/.test(String(secret ?? ""))) {
    throw new Error("That key has a line break in it. Paste it again without extra lines.");
  }
  const persistKey = native ? true : draft.persistKey === true;
  const service = {
    id: draft.id,
    name: draft.name || preset.name,
    endpoint,
    model,
    authMethod,
    oauthClientId: draft.oauthClientId || "",
    persistKey,
    persistConfirmed: true,
    connectedAt: draft.connectedAt || new Date().toISOString(),
    ...(draft.expiresAt ? { expiresAt: draft.expiresAt } : {}),
    keyStorageVersion: 2,
  };
  const profileInput = { ...aiServiceProfile(service), persistKey };
  normalizeAiProviderProfile(profileInput);
  return { service, profileInput, secret: trimmed };
}

function geminiNativeRequest(service, secret, messages, { maxTokens = 1800 } = {}) {
  const model = encodeURIComponent(normalizeAiServiceModel("gemini", service.authMethod, service.model));
  const url = `${aiServicePreset("gemini").nativeEndpoint}/models/${model}:generateContent`;
  const headers = { "content-type": "application/json" };
  if (service.authMethod === "google-oauth") headers.authorization = `Bearer ${secret}`;
  else headers["x-goog-api-key"] = secret;
  const system = messages.find((message) => message.role === "system")?.content ?? "";
  const contents = messages.filter((message) => message.role !== "system").map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
  const body = {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents,
    generationConfig: { temperature: 0, maxOutputTokens: maxTokens, responseMimeType: "application/json" },
  };
  return { url, init: { method: "POST", headers, body: JSON.stringify(body) }, bytes: new TextEncoder().encode(JSON.stringify(body)).length };
}

function geminiNativeText(payload, allowEmptyText = false) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const text = parts.map((part) => part?.text).filter((value) => typeof value === "string").join("\n");
    if (text) return text;
  }
  if (allowEmptyText) return "";
  throw new Error("The provider response did not contain text. Check the endpoint and model compatibility.");
}

async function sendGeminiNative(service, secret, messages, options, fetcher) {
  const request = geminiNativeRequest(service, secret, messages, options);
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 45000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(request.url, { ...request.init, signal: controller.signal, redirect: "error" });
    const textBody = await readBoundedBody(response, options.maxResponseBytes ?? 200000);
    let payload;
    try { payload = JSON.parse(textBody); }
    catch { throw new Error(`The provider returned a non-JSON response (${response.status}).`); }
    if (!response.ok) {
      const message = String(payload?.error?.message || payload?.message || `The provider request failed (${response.status}).`).slice(0, 300);
      throw new Error(message);
    }
    return {
      text: geminiNativeText(payload, options.allowEmptyText),
      requestBytes: request.bytes,
      responseBytes: new TextEncoder().encode(textBody).length,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`The AI provider did not answer within ${timeoutMs / 1000} seconds.`);
    throw new Error(redactAiSecret(error instanceof Error ? error.message : "The AI provider request failed."));
  } finally {
    clearTimeout(timeout);
  }
}

export async function callAiService(service, secret, messages, options = {}, fetcher = fetch) {
  if (!service?.id) throw new Error("Choose Gemini, Grok, or Muse.");
  if (!secret && service.id !== "muse") throw new Error("Connect this AI service before sending a request.");
  if (aiServiceExpired(service)) throw new Error(AI_SERVICE_COPY.signInEnded);
  if (!String(service.model || "").trim()) throw new Error("Enter the model name.");
  try {
    if (service.id === "gemini" && service.authMethod === "google-oauth") {
      return await sendGeminiNative(service, secret, messages, options, fetcher);
    }
    const profile = aiServiceProfile(service);
    return await sendAiProviderRequest(profile, aiProviderRequest(profile, secret, messages, { json: true, maxTokens: options.maxTokens ?? 1800 }), options, fetcher);
  } catch (error) {
    throw new Error(redactAiSecret(error instanceof Error ? error.message : "The AI provider request failed."));
  }
}

export async function testAiServiceConnection(service, secret, fetcher = fetch) {
  const messages = [
    { role: "system", content: "Reply with JSON only." },
    { role: "user", content: 'Return {"ok":true} and nothing else.' },
  ];
  const response = await callAiService(service, secret, messages, { maxTokens: 32, timeoutMs: 20000, allowEmptyText: true }, fetcher);
  if (response == null) throw new Error("The provider answered without a readable reply.");
  return { ok: true, preview: "Connected" };
}

export async function sendAiServiceProposal({ service, secret, budget, snapshot, prompt = "", fetcher = fetch }) {
  const request = buildAskAiProposalMessages(budget, snapshot, prompt);
  const response = await callAiService(service, secret, request.messages, { json: true, maxTokens: 1800 }, fetcher);
  return {
    ...proposalFromProviderText({
      budget,
      text: response.text,
      provider: aiServicePreset(service.id).name,
      model: aiServiceProfile(service).model,
      inputHash: request.inputHash,
    }),
    request,
    responseMetrics: {
      requestBytes: response.requestBytes,
      responseBytes: response.responseBytes,
    },
  };
}
