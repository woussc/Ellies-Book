#!/usr/bin/env node
// Decide whether the Playwright visual-screenshots CI job should run for a
// list of changed paths. Prints "true" or "false". Empty input or any error
// fails open to true so visual checks are not skipped by accident.
//
// Skip visuals only when every changed path is clearly non-visual: docs,
// markdown, native iOS, unit tests, .gitignore, or LICENSE*. Anything else
// (UI, styles, scripts, workflows, package files, configs, unknown paths)
// runs the visual job.

import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function normalizePath(filePath) {
  return String(filePath ?? "")
    .trim()
    .replaceAll("\\", "/")
    .replace(/^\.\//, "");
}

function isClearlyNonVisual(filePath) {
  const normalized = normalizePath(filePath);
  if (!normalized) return false;

  const base = normalized.split("/").pop() ?? "";
  if (normalized === ".gitignore") return true;
  if (base.startsWith("LICENSE")) return true;
  if (normalized.endsWith(".md")) return true;
  if (normalized === "docs" || normalized.startsWith("docs/")) return true;
  if (normalized === "ios" || normalized.startsWith("ios/")) return true;
  if (normalized === "tests" || normalized.startsWith("tests/")) return true;
  return false;
}

export function shouldRunVisualCi(changedPaths) {
  try {
    if (!Array.isArray(changedPaths)) return true;
    const paths = changedPaths.map(normalizePath).filter(Boolean);
    if (paths.length === 0) return true;
    return !paths.every(isClearlyNonVisual);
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
