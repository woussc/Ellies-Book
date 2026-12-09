import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";

let native = false;
const pluginCalls = [];
const nativeSecrets = new Map();
mock.module("@capacitor/core", { namedExports: {
  Capacitor: { isNativePlatform: () => native },
  registerPlugin: () => ({
    saveSecret: async ({ id, secret }) => { pluginCalls.push(["saveSecret", id]); nativeSecrets.set(id, secret); },
    deleteSecret: async ({ id }) => { pluginCalls.push(["deleteSecret", id]); nativeSecrets.delete(id); },
    request: async (options) => {
      pluginCalls.push(["request", options]);
      const secret = nativeSecrets.get(options.secretId);
      assert.equal(secret, "native-key");
      assert.equal(options.body.includes("native-key"), false);
      return { status: 200, body: JSON.stringify({ choices: [{ message: { content: "Native answer" } }] }) };
    },
  }),
} });

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
    values,
  };
}

const local = storage();
const session = storage();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: local });
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: session });
const {
  askProvider,
  loadProviderConnections,
  removeProviderConnection,
  saveProviderConnection,
} = await import("../app/book/ai-provider.ts");

test("web provider connections keep keys out of persistent budget data and send explicit requests", async () => {
  local.clear(); session.clear(); pluginCalls.length = 0; native = false;
  const connection = await saveProviderConnection({ name: "Router", kind: "openai-compatible", endpoint: "https://openrouter.ai/api/v1", model: "openai/gpt" }, "web-key");
  assert.equal(loadProviderConnections().length, 1);
  assert.equal(loadProviderConnections()[0].usesKey, true);
  assert.equal(local.values.get("ellies-book:ai-provider-connections").includes("web-key"), false);
  assert.equal(session.values.get("ellies-book:ai-provider-secret:" + connection.id), "web-key");
  const originalFetch = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, options) => {
    seen = { url, options };
    return new Response(JSON.stringify({ choices: [{ message: { content: "Web answer" } }] }), { status: 200 });
  };
  try {
    assert.equal(await askProvider(connection, "What is left?", "# pack"), "Web answer");
    assert.equal(seen.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(seen.options.headers.Authorization, "Bearer web-key");
    assert.equal(JSON.parse(seen.options.body).model, "openai/gpt");
    assert.equal(await askProvider(connection, "What is left?", "# pack", "renewed-key"), "Web answer");
    assert.equal(seen.options.headers.Authorization, "Bearer renewed-key", "a re-entered browser-session key must replace the missing expired-session secret");
  } finally {
    globalThis.fetch = originalFetch;
  }
  const localConnection = await saveProviderConnection({ name: "Local", kind: "openai-compatible", endpoint: "http://localhost:11434/v1", model: "llama" }, "");
  assert.equal(localConnection.usesKey, false, "keyless local connections must not demand a browser-session key");
  await removeProviderConnection(localConnection.id);
  await removeProviderConnection(connection.id);
  assert.equal(loadProviderConnections().length, 0);
  assert.equal(session.values.has("ellies-book:ai-provider-secret:" + connection.id), false);
});

test("native provider requests use the Keychain-backed plugin instead of exposing secrets", async () => {
  local.clear(); session.clear(); pluginCalls.length = 0; nativeSecrets.clear(); native = true;
  const connection = await saveProviderConnection({ name: "Mine", kind: "openai-compatible", endpoint: "https://api.example/v1", model: "model" }, "native-key");
  assert.deepEqual(pluginCalls[0], ["saveSecret", connection.id]);
  assert.equal(session.values.has("ellies-book:ai-provider-secret:" + connection.id), false);
  assert.equal(await askProvider(connection, "Where am I overspending?", "# pack"), "Native answer");
  const request = pluginCalls.at(-1)[1];
  assert.equal(request.url, "https://api.example/v1/chat/completions");
  assert.equal(request.secretId, connection.id);
  assert.equal(request.authHeader, "Authorization");
  assert.equal(request.authPrefix, "Bearer ");
  await removeProviderConnection(connection.id);
  assert.deepEqual(pluginCalls.at(-1), ["deleteSecret", connection.id]);
  native = false;
});
