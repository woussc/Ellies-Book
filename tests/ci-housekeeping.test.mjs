import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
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

test("run-unit-tests --list still discovers tests when invoked through a symlink", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fenu-unit-tests-"));
  const link = path.join(dir, "run-unit-tests.mjs");
  try {
    symlinkSync(path.join(ROOT, "scripts/run-unit-tests.mjs"), link);
    const result = spawnSync(process.execPath, [link, "--list"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || "symlink invocation of run-unit-tests.mjs failed");
    const listed = result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    assert.ok(listed.length > 0, "symlink invocation must not silently exit without listing tests");
    assert.equal(listed.includes("tests/ci-housekeeping.test.mjs"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("visual CI fails loudly when BASE_URL is empty", () => {
  const workflow = readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
  assert.match(workflow, /if \[ -z "\$\{BASE_URL:-\}" \]; then/);
  assert.match(workflow, /BASE_URL is empty; browser tests cannot run/);
  assert.match(workflow, /CAPTURE_FAILED=1/);
});

test("shouldRunVisualCi skips only clearly non-visual denylist paths and fail-opens otherwise", () => {
  assert.equal(shouldRunVisualCi(["README.md", "docs/guide.md"]), false);
  assert.equal(shouldRunVisualCi(["ios/App/App/Fenu.swift"]), false);
  assert.equal(shouldRunVisualCi(["README.md", "ios/App/App/Fenu.swift", "tests/foo.test.mjs"]), false);
  assert.equal(shouldRunVisualCi([".gitignore", "LICENSE", "docs/ios.md"]), false);
  assert.equal(shouldRunVisualCi(["app/globals.css"]), true);
  assert.equal(shouldRunVisualCi(["scripts/spacing-audit.mjs"]), true);
  assert.equal(shouldRunVisualCi(["package.json"]), true);
  assert.equal(shouldRunVisualCi([".github/workflows/ci.yml"]), true);
  assert.equal(shouldRunVisualCi(["lib/foo.ts"]), true);
  assert.equal(shouldRunVisualCi(["styles/foo.css"]), true);
  assert.equal(shouldRunVisualCi(["README.md", "app/globals.css"]), true);
  assert.equal(shouldRunVisualCi([]), true);
});
