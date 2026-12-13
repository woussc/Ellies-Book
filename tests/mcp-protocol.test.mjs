import test from "node:test";
import assert from "node:assert/strict";
import { createMcpRequestHandler } from "../app/book/mcp-protocol.mjs";
import { exampleBudget, reportText, totals } from "../app/book/model.mjs";
import { buildAiReadyPack } from "../app/book/ai-portal.mjs";

const request = (id, method, params = {}) => JSON.stringify({ jsonrpc: "2.0", id, method, params });

test("MCP protocol initializes and exposes read-only tools and resources", () => {
  const book = exampleBudget();
  const handle = createMcpRequestHandler(() => book);
  const initialize = JSON.parse(handle(request(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })));
  assert.equal(initialize.result.protocolVersion, "2025-06-18");
  assert.equal(initialize.result.serverInfo.name, "fenu");
  assert.deepEqual(Object.keys(initialize.result.capabilities), ["tools", "resources"]);
  const tools = JSON.parse(handle(request(2, "tools/list")));
  assert.equal(tools.result.tools.length, 8);
  assert.ok(tools.result.tools.some((tool) => tool.name === "list_income"));
  assert.ok(tools.result.tools.some((tool) => tool.name === "get_balance_profile"));
  const summary = JSON.parse(handle(request(3, "tools/call", { name: "get_book_summary", arguments: {} })));
  assert.equal(summary.result.structuredContent.remaining, totals(book).left);
  const resources = JSON.parse(handle(request(4, "resources/list")));
  assert.deepEqual(resources.result.resources.map((r) => r.uri), ["fenu://book/current", "fenu://book/report"]);
  const current = JSON.parse(handle(request(5, "resources/read", { uri: "fenu://book/current" })));
  assert.equal(current.result.contents[0].text, buildAiReadyPack(book));
  const report = JSON.parse(handle(request(6, "resources/read", { uri: "fenu://book/report" })));
  assert.equal(report.result.contents[0].text, reportText(book));
  assert.equal(handle(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })), null);
});

test("MCP protocol validates input without mutating the book", () => {
  const book = exampleBudget();
  const before = structuredClone(book);
  const handle = createMcpRequestHandler(() => book);
  assert.equal(JSON.parse(handle("not-json")).error.code, -32700);
  assert.equal(JSON.parse(handle("{}")).error.code, -32600);
  assert.equal(JSON.parse(handle(request(7, "write"))).error.code, -32601);
  assert.equal(JSON.parse(handle(request(8, "tools/call", { name: "delete_book" }))).error.code, -32602);
  assert.equal(JSON.parse(handle(request(9, "resources/read", { uri: "fenu://book/write" }))).error.code, -32602);
  assert.deepEqual(book, before);
});

test("MCP protocol answers valid JSON-RPC batches and omits notifications", () => {
  const handle = createMcpRequestHandler(() => exampleBudget());
  const batch = JSON.stringify([
    { jsonrpc: "2.0", id: 1, method: "ping", params: {} },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
  ]);
  const responses = JSON.parse(handle(batch));
  assert.deepEqual(responses.map((response) => response.id), [1, 2]);
  assert.deepEqual(responses[0].result, {});
  assert.equal(responses[1].result.tools.length, 8);
  assert.equal(JSON.parse(handle("[]")).error.code, -32600);
  assert.equal(handle(JSON.stringify([{ jsonrpc: "2.0", method: "notifications/initialized" }])), null);
});
