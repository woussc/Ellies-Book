#!/usr/bin/env node
// Plain local copy of the licensed TabCheck fonts (TT Norms, Montreux Grotesk)
// from a local source directory into the web and iOS font folders.
// No conversion and no network. Usage:
//   node scripts/copy-fonts.mjs [source-dir]
// The default source directory is the owner's local style-guide folder.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_SOURCE = "/workspace/tabcheck-style-guide/v5/fonts-local";
export const FONT_FILES = Object.freeze([
  "tt-norms-regular.otf",
  "tt-norms-medium.otf",
  "tt-norms-bold.otf",
  "montreux-grotesk-book.otf",
  "montreux-grotesk-regular.otf",
  "montreux-grotesk-demibold.otf",
  "montreux-grotesk-bold.otf",
]);
export const TARGET_DIRS = Object.freeze(["public/fonts", "ios/App/App/Fonts"]);

function main() {
  const source = path.resolve(process.argv[2] ?? DEFAULT_SOURCE);
  const missing = FONT_FILES.filter((name) => !fs.existsSync(path.join(source, name)));
  if (missing.length > 0) {
    console.error(`Missing in ${source}: ${missing.join(", ")}`);
    process.exit(1);
  }
  for (const target of TARGET_DIRS) {
    const dir = path.join(ROOT, target);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of FONT_FILES) fs.copyFileSync(path.join(source, name), path.join(dir, name));
    console.log(`Copied ${FONT_FILES.length} fonts to ${target}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
