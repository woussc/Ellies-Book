import { Capacitor } from "@capacitor/core";
import { FenuNative } from "./native-plugin.mjs";
import {
  buildProviderRequest,
  normalizeProviderConnection,
  parseProviderResponse,
  providerErrorMessage,
  type AiProviderConnection,
} from "./ai-provider-model.mjs";

const storageKey = "ellies-book:ai-provider-connections";
const secretPrefix = "ellies-book:ai-provider-secret:";
const memorySecrets = new Map<string, string>();

function canUseStorage() {
  try {
    return typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}

function validStoredConnection(value: unknown): value is AiProviderConnection {
  const connection = value as AiProviderConnection;
  return !!connection && typeof connection.id === "string" && typeof connection.name === "string"
    && typeof connection.kind === "string" && typeof connection.endpoint === "string"
    && typeof connection.model === "string" && typeof connection.createdAt === "string";
}

export function loadProviderConnections(): AiProviderConnection[] {
  if (!canUseStorage()) return [];
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(stored) ? stored.filter(validStoredConnection) : [];
  } catch {
    return [];
  }
}

function storeProviderConnections(connections: AiProviderConnection[]) {
  if (!canUseStorage()) throw new Error("Connection settings are not available in this browser.");
  localStorage.setItem(storageKey, JSON.stringify(connections));
}

function sessionSecret(id: string) {
  try {
    return sessionStorage.getItem(secretPrefix + id) || memorySecrets.get(id) || "";
  } catch {
    return memorySecrets.get(id) || "";
  }
}

export async function saveProviderSecret(id: string, secret: string) {
  if (!secret.trim()) return;
  await saveSecret(id, secret.trim());
}

async function saveSecret(id: string, secret: string) {
  if (!secret) return;
  if (Capacitor.isNativePlatform()) {
    await FenuNative.saveSecret({ id, secret });
    return;
  }
  memorySecrets.set(id, secret);
  try {
    sessionStorage.setItem(secretPrefix + id, secret);
  } catch {
    // Memory-only storage still keeps the key out of persistent web storage.
  }
}

async function deleteSecret(id: string) {
  memorySecrets.delete(id);
  try {
    sessionStorage.removeItem(secretPrefix + id);
  } catch {
    // Ignore unavailable storage; native deletion below is the durable path.
  }
  if (Capacitor.isNativePlatform()) await FenuNative.deleteSecret({ id });
}

export async function saveProviderConnection(
  input: { name: string; kind: string; endpoint: string; model: string },
  secret: string,
) {
  const connections = loadProviderConnections();
  const connection = { ...normalizeProviderConnection(input, connections), usesKey: !!secret.trim() };
  await saveSecret(connection.id, secret.trim());
  storeProviderConnections([...connections, connection]);
  return connection;
}

export async function removeProviderConnection(id: string) {
  await deleteSecret(id);
  storeProviderConnections(loadProviderConnections().filter((connection) => connection.id !== id));
}

export async function hasProviderSecret(id: string) {
  if (Capacitor.isNativePlatform()) return true;
  return !!sessionSecret(id);
}

export async function askProvider(connection: AiProviderConnection, question: string, pack: string, secretOverride = "") {
  const request = buildProviderRequest(connection, question, pack);
  if (Capacitor.isNativePlatform()) {
    const response = await FenuNative.request({
      ...request,
      secretId: connection.id,
      authHeader: request.auth.header,
      authPrefix: request.auth.prefix,
    });
    if (response.status < 200 || response.status >= 300) throw new Error(providerErrorMessage(response.status, response.body));
    return parseProviderResponse(connection.kind, response.body);
  }
  const secret = secretOverride.trim() || sessionSecret(connection.id);
  const headers = { ...request.headers };
  if (secret) headers[request.auth.header] = `${request.auth.prefix}${secret}`;
  let response: Response;
  try {
    response = await fetch(request.url, { method: "POST", headers, body: request.body });
  } catch {
    throw new Error("Could not reach this provider. Check the endpoint, network and browser sharing permission.");
  }
  const body = await response.text();
  if (!response.ok) throw new Error(providerErrorMessage(response.status, body));
  return parseProviderResponse(connection.kind, body);
}
