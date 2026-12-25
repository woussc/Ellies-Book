// Shared Gemini / Grok / Muse client. One typed contract, no duplicated transport.

import { aiProviderRequest, sendAiProviderRequest } from "./ai-provider-model.mjs";
import { aiServicePreset } from "./ai-service-catalog.mjs";
import { buildAskAiProposalMessages, proposalFromProviderText } from "./ai-proposal-cards.mjs";

const SECRET_PATTERN = /(bearer\s+)[a-z0-9._-]+/gi;

export function redactAiSecret(value) {
  return String(value ?? "").replace(SECRET_PATTERN, "$1[redacted]").replace(/(api[_-]?key|token|secret)=([^&\s]+)/gi, "$1=[redacted]");
}

export function aiServiceProfile(service) {
  const preset = aiServicePreset(service.id);
  const openRouter = service.authMethod === "openrouter-oauth";
  return {
    id: `service-${service.id}`,
    name: preset.name,
    kind: "openai-compatible",
    endpoint: (openRouter ? preset.openRouterEndpoint : service.endpoint || preset.endpoint).replace(/\/+$/, ""),
    model: service.model || (openRouter ? preset.openRouterModel : preset.model),
    visionEnabled: service.id !== "muse",
    persistKey: service.persistKey !== false,
    customHeaders: {},
  };
}

function geminiNativeRequest(service, secret, messages, { maxTokens = 1800 } = {}) {
  const model = encodeURIComponent(service.model || aiServicePreset("gemini").model);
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

function geminiNativeText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const text = parts.map((part) => part?.text).filter((value) => typeof value === "string").join("\n");
    if (text) return text;
  }
  throw new Error("The provider response did not contain text. Check the endpoint and model compatibility.");
}

async function sendGeminiNative(service, secret, messages, options, fetcher) {
  const request = geminiNativeRequest(service, secret, messages, options);
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 45000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(request.url, { ...request.init, signal: controller.signal, redirect: "error" });
    const textBody = await response.text();
    let payload;
    try { payload = JSON.parse(textBody); }
    catch { throw new Error(`The provider returned a non-JSON response (${response.status}).`); }
    if (!response.ok) throw new Error(payload?.error?.message || payload?.message || `The provider request failed (${response.status}).`);
    return {
      text: geminiNativeText(payload),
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
  const response = await callAiService(service, secret, messages, { maxTokens: 32, timeoutMs: 20000 }, fetcher);
  if (!response?.text) throw new Error("The provider answered without text.");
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
