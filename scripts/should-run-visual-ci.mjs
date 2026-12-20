#!/usr/bin/env node
// Decide whether the Playwright visual-screenshots CI job should run for a
// list of changed paths. Prints "true" or "false". Empty input or any error
// fails open to true so visual checks are not skipped by accident.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PREFIXES = ["app/", "public/", "scripts/"];
const EXACT_PATHS = new Set([
  ".github/workflows/ci.yml",
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "index.html",
]);
const ROOT_CONFIG_PATTERNS = [
  /^vite\.config\./,
  /^next\.config\./,
  /^postcss\.config\./,
  /^tailwind\.config\./,
];

function normalizePath(filePath) {
  return String(filePath ?? "")
    .trim()
    .replaceAll("\\", "/")
    .replace(/^\.\//, "");
}

function pathNeedsVisualCi(filePath) {
  const normalized = normalizePath(filePath);
  if (!normalized) return false;
  if (PREFIXES.some((prefix) => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix))) {
    return true;
  }
  if (EXACT_PATHS.has(normalized)) return true;
  if (!normalized.includes("/") && ROOT_CONFIG_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return true;
  }
  return false;
}

export function shouldRunVisualCi(changedPaths) {
  try {
    if (!Array.isArray(changedPaths)) return true;
    const paths = changedPaths.map(normalizePath).filter(Boolean);
    if (paths.length === 0) return true;
    return paths.some(pathNeedsVisualCi);
  } catch {
    return true;
  }
}

function readChangedPaths(argv) {
  if (argv.length > 0) return argv;
  if (process.stdin.isTTY) return [];
  const text = readFileSync(0, "utf8");
  return text.split(/\r?\n/);
}

function isDirectRun() {
  const invoked = process.argv[1];
  if (!invoked) return false;
  return path.resolve(invoked) === fileURLToPath(import.meta.url);
}

function main() {
  try {
    const paths = readChangedPaths(process.argv.slice(2));
    process.stdout.write(`${shouldRunVisualCi(paths) ? "true" : "false"}\n`);
    process.exit(0);
  } catch {
    process.stdout.write("true\n");
    process.exit(0);
  }
}

if (isDirectRun()) {
  main();
}
