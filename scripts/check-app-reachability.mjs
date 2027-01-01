#!/usr/bin/env node
// Fail when an app source file cannot be reached from a production entry.
// Held files stay on an explicit allow-list with a reason. Companion .d.mts
// files count as reachable when their .mjs module is reachable.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const ROOTS = [
  "pages-preview/entry-client.tsx",
  "app/page.tsx",
  "app/layout.tsx",
  "worker/index.ts",
  "app/api/sync/route.ts",
];

// Files kept on purpose even though production entries do not import them.
export const ALLOWLIST = {
  "app/book/canvas-model.mjs": "Saved books still carry board.canvas; graph-like node visuals are not settled.",
  "app/book/canvas-model.d.mts": "Types for the held canvas-model module.",
  "app/book/board-cards.tsx": "Held rearrange editor for a rearrangeable Today.",
  "app/book/folio-canvas.tsx": "Held rearrange editor canvas used by board-cards.",
  "app/book/use-folio-drag.ts": "Held drag helper used by folio-canvas.",
  "app/book/board-grid.mjs": "Held board packing used by the rearrange editor.",
  "app/book/board-grid.d.mts": "Types for the held board-grid module.",
  "app/book/board-grid.css": "Held rearrange-editor styles imported by board-cards.",
  "app/book/folio-layout.mjs": "Held folio layout helpers used by folio-canvas.",
  "app/book/folio-layout.d.mts": "Types for the held folio-layout module.",
  "app/book/signal-objects.tsx": "Held folio-canvas still imports SignalCard and SignalPlanned.",
};

const SOURCE_EXT = new Set([".ts", ".tsx", ".mjs", ".css", ".js"]);

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function resolveSpec(fromFile, spec) {
  if (!spec.startsWith(".") && !spec.startsWith("@/")) return null;
  const base = spec.startsWith("@/") ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(fromFile), spec);
  const candidates = path.extname(spec)
    ? [base]
    : [`${base}.tsx`, `${base}.ts`, `${base}.mjs`, `${base}.css`, `${base}.js`, path.join(base, "index.tsx"), path.join(base, "index.ts"), path.join(base, "index.mjs")];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return path.resolve(candidate);
  }
  return null;
}

function importsOf(file) {
  if (file.endsWith(".css")) return [];
  const text = fs.readFileSync(file, "utf8");
  const pre = ts.preProcessFile(text, true, true);
  const specs = [...pre.importedFiles, ...pre.referencedFiles].map((item) => item.fileName);
  for (const match of text.matchAll(/import\s+['"]([^'"]+)['"]/g)) specs.push(match[1]);
  const resolved = new Set();
  for (const spec of specs) {
    const target = resolveSpec(file, spec);
    if (target) resolved.add(target);
  }
  return [...resolved];
}

function reachableFrom(starts) {
  const seen = new Set();
  const stack = starts.map((rel) => path.join(ROOT, rel)).filter((file) => fs.existsSync(file));
  while (stack.length) {
    const current = stack.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of importsOf(current)) {
      if (!seen.has(next)) stack.push(next);
    }
  }
  return seen;
}

export function listAppFiles() {
  return walk(path.join(ROOT, "app")).filter((file) => SOURCE_EXT.has(path.extname(file)) || file.endsWith(".d.mts"));
}

export function findUnreachableAppFiles() {
  const seen = reachableFrom([...ROOTS, ...Object.keys(ALLOWLIST)]);
  const unreachable = [];
  for (const file of listAppFiles().sort()) {
    const rel = path.relative(ROOT, file).replaceAll("\\", "/");
    if (rel in ALLOWLIST) continue;
    if (file.endsWith(".d.mts")) {
      const companion = file.replace(/\.d\.mts$/, ".mjs");
      if (seen.has(path.resolve(companion)) || seen.has(path.resolve(file))) continue;
      unreachable.push(rel);
      continue;
    }
    if (!seen.has(path.resolve(file))) unreachable.push(rel);
  }
  return unreachable;
}

function isDirectRun() {
  const invoked = process.argv[1];
  if (!invoked) return false;
  try {
    return fs.realpathSync(invoked) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(invoked) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isDirectRun()) {
  const unreachable = findUnreachableAppFiles();
  if (unreachable.length) {
    console.error("Unreachable app files:");
    for (const file of unreachable) console.error(`  ${file}`);
    process.exit(1);
  }
  console.log(`All app files are reachable or allow-listed (${Object.keys(ALLOWLIST).length} held).`);
}
