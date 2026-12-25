import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("AI services copy includes Remember on this browser and shared-origin warning", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  assert.match(sheet, /Remember on this browser/);
  assert.match(sheet, /woussc\.github\.io/);
  assert.doesNotMatch(sheet, /stores the returned key on this device/);
});
