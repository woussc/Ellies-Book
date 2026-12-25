#!/usr/bin/env node
// Auto-discover tests/*.test.mjs so adding a unit test does not require
// editing package.json or .github/workflows/ci.yml.
//
// Four suites stay on dedicated scripts because they need a prior build or
// extra Node flags:
//   rendered-html.test.mjs     — pnpm run build, then node --test
//   stage1-harness.test.mjs    — pnpm run stage1:harness
//   platform.test.mjs          — pnpm run test:native
//   receipt-storage.test.mjs   — pnpm run test:native

import { spawn } from "node:child_process";
import { readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS_DIR = path.join(ROOT, "tests");

export const EXCLUDED_UNIT_TEST_FILES = [
  "rendered-html.test.mjs",
  "stage1-harness.test.mjs",
  "platform.test.mjs",
  "receipt-storage.test.mjs",
];

export function discoverUnitTests(testsDir = TESTS_DIR) {
  const entries = readdirSync(testsDir, { withFileTypes: true });
  const names = new Set(entries.map((entry) => entry.name));

  for (const excluded of EXCLUDED_UNIT_TEST_FILES) {
    if (!names.has(excluded)) {
      throw new Error(
        `Excluded unit-test file tests/${excluded} is missing. Update the exclusion list in scripts/run-unit-tests.mjs.`,
      );
    }
  }

  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => entry.name)
    .filter((name) => !EXCLUDED_UNIT_TEST_FILES.includes(name))
    .sort()
    .map((name) => `tests/${name}`);

  if (files.length === 0) {
    throw new Error("No unit tests discovered in tests/*.test.mjs after applying exclusions.");
  }

  return files;
}

function resolvedPath(filePath) {
  try {
    return realpathSync(filePath);
  } catch {
    return path.resolve(filePath);
  }
}

function isDirectRun() {
  const invoked = process.argv[1];
  if (!invoked) return false;
  return resolvedPath(invoked) === resolvedPath(fileURLToPath(import.meta.url));
}

function main() {
  let files;
  try {
    files = discoverUnitTests();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  if (process.argv.includes("--list")) {
    for (const file of files) {
      console.log(file);
    }
    process.exit(0);
  }

  const child = spawn(process.execPath, ["--experimental-strip-types", "--import", "./tests/register-ts.mjs", "--test", ...files], {
    cwd: ROOT,
    stdio: "inherit",
  });

  child.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.exit(1);
    }
    process.exit(code ?? 1);
  });
}

if (isDirectRun()) {
  main();
}
