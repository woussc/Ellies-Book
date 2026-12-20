import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { shouldRunVisualCi } from "../scripts/should-run-visual-ci.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXCLUDED = [
  "tests/rendered-html.test.mjs",
  "tests/stage1-harness.test.mjs",
  "tests/platform.test.mjs",
  "tests/receipt-storage.test.mjs",
];

function listDiscoveredUnitTests() {
  const result = spawnSync(process.execPath, ["scripts/run-unit-tests.mjs", "--list"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || "run-unit-tests.mjs --list failed");
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

test("run-unit-tests --list auto-discovers unit files and skips dedicated suites", () => {
  const listed = listDiscoveredUnitTests();

  for (const excluded of EXCLUDED) {
    assert.equal(listed.includes(excluded), false, `${excluded} must stay on its dedicated script`);
  }

  for (const required of [
    "tests/ci-housekeeping.test.mjs",
    "tests/book-persistence.test.mjs",
    "tests/quick-add-url.test.mjs",
    "tests/ai-snapshot.test.mjs",
  ]) {
    assert.equal(listed.includes(required), true, `${required} must be auto-discovered`);
  }

  assert.equal(
    listed.some((file) => file === "tests/fixtures" || file.startsWith("tests/fixtures/")),
    false,
    "discovery must ignore directories such as tests/fixtures",
  );
  assert.equal(
    listed.every((file) => /^tests\/[^/]+\.test\.mjs$/.test(file)),
    true,
    "discovery must print regular tests/*.test.mjs files only",
  );
});

test("shouldRunVisualCi skips docs and iOS-only changes and fail-opens otherwise", () => {
  assert.equal(shouldRunVisualCi(["README.md", "docs/guide.md"]), false);
  assert.equal(shouldRunVisualCi(["ios/App/App/Fenu.swift"]), false);
  assert.equal(shouldRunVisualCi(["app/globals.css"]), true);
  assert.equal(shouldRunVisualCi(["scripts/spacing-audit.mjs"]), true);
  assert.equal(shouldRunVisualCi(["package.json"]), true);
  assert.equal(shouldRunVisualCi([".github/workflows/ci.yml"]), true);
  assert.equal(shouldRunVisualCi([]), true);
});
