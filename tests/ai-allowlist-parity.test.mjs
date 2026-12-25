import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_ALLOWED_REQUEST_HEADERS } from "../app/book/ai-provider-model.mjs";

test("Swift allowedHeaders matches AI_ALLOWED_REQUEST_HEADERS", () => {
  const swift = readFileSync(new URL("../ios/App/App/FenuDirectSession.swift", import.meta.url), "utf8");
  const match = swift.match(/allowedHeaders: Set<String> = \[([\s\S]*?)\]/);
  assert.ok(match, "allowedHeaders literal");
  const headers = [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]).sort();
  assert.deepEqual(headers, [...AI_ALLOWED_REQUEST_HEADERS].sort());
});
