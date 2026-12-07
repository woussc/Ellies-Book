import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { usableCardColor } from "../app/book/signal-model.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

function listFiles(dir, predicate) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

test("pure domain models have no browser DOM, React, or Capacitor dependencies", () => {
  const modelFiles = [
    path.join(ROOT, "app/budget-domain.mjs"),
    path.join(ROOT, "app/book/model.mjs"),
    ...listFiles(path.join(ROOT, "app/book"), (f) => f.endsWith("-model.mjs")),
  ];

  const forbidden = [
    /\bfrom\s+["'](react|react-dom|next\/|@capacitor\/)/,
    /\b(?:window|document)\s*\.\s*[a-zA-Z_$]/,
    /\b(?:localStorage|sessionStorage)\b/,
  ];

  for (const file of modelFiles) {
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    for (const pattern of forbidden) {
      assert.doesNotMatch(
        source,
        pattern,
        `${rel} must stay pure (matched forbidden pattern ${pattern})`,
      );
    }
  }
});

test("every pure model module in app/book has a sibling .d.mts type declaration", () => {
  const modelFiles = [
    path.join(ROOT, "app/book/model.mjs"),
    ...listFiles(path.join(ROOT, "app/book"), (f) => f.endsWith("-model.mjs")),
  ];
  for (const file of modelFiles) {
    const dts = file.replace(/\.mjs$/, ".d.mts");
    assert.ok(
      fs.existsSync(dts),
      `Missing TypeScript declaration file ${path.relative(ROOT, dts)} for ${path.relative(ROOT, file)}`,
    );
  }
});

test("iOS deployment target stays at 15.4 in SPM manifest and Xcode project", () => {
  const spmPath = path.join(ROOT, "ios/App/CapApp-SPM/Package.swift");
  const spm = fs.readFileSync(spmPath, "utf8");
  assert.match(
    spm,
    /platforms:\s*\[\.iOS\("15\.4"\)\]/,
    "ios/App/CapApp-SPM/Package.swift must keep platforms: [.iOS(\"15.4\")] (cap sync resets it to 15.0)",
  );

  const pbxPath = path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj");
  const pbx = fs.readFileSync(pbxPath, "utf8");
  const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(targets.length > 0, "Expected IPHONEOS_DEPLOYMENT_TARGET entries in project.pbxproj");
  for (const target of targets) {
    assert.equal(target, "15.4", `Expected IPHONEOS_DEPLOYMENT_TARGET = 15.4, got ${target}`);
  }
});

test("Fenu Clear Signal tokens and visual guardrails hold across app CSS", () => {
  const globals = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
  assert.match(globals, /color-scheme:\s*light;/, "App must stay light-mode only");
  assert.match(globals, /--font:\s*"Manrope"/, "Primary font token must lead with Manrope");

  const requiredTokens = [
    "--primary-action",
    "--danger",
    "--signal-confirmed",
    "--signal-planned",
    "--signal-committed",
    "--signal-paid",
    "--signal-left",
    "--signal-warning-fg",
    "--outline-pressed-fg",
  ];
  for (const token of requiredTokens) {
    assert.ok(globals.includes(`${token}:`), `app/globals.css must define Clear Signal token ${token}`);
  }

  const cssFiles = listFiles(path.join(ROOT, "app"), (f) => f.endsWith(".css"));
  const bannedPatterns = [
    { name: "glass/backdrop-filter", re: /backdrop-filter\s*:/i },
    { name: "CSS gradient", re: /\b(?:linear|radial|conic)-gradient\s*\(/i },
    { name: "infinite ambient animation", re: /animation[^;]*\binfinite\b/i },
    { name: "legacy DM Sans / Lora font", re: /\b(?:DM Sans|Lora)\b/i },
  ];

  const chipFade = /\.quick-add-chips-wrap::after\s*\{[^}]*linear-gradient\(to right, transparent, var\(--surface\)\)[^}]*\}/;
  for (const file of cssFiles) {
    const css = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    // The phone category chips keep one short edge fade so the last chip can scroll out of view.
    const checked = rel === "app/book/quick-add.css" ? css.replace(chipFade, "") : css;
    if (rel === "app/book/quick-add.css") assert.match(css, chipFade);
    for (const { name, re } of bannedPatterns) {
      assert.doesNotMatch(checked, re, `${rel} violates visual guardrail: no ${name}`);
    }
  }
});

test("Clear Signal category colors exclude action orange, warning red, and confirmed green", () => {
  assert.equal(usableCardColor("#f47932"), false, "Action orange must not be usable as a category color");
  assert.equal(usableCardColor("#b84509"), false, "Accent orange must not be usable as a category color");
  assert.equal(usableCardColor("#b62d38"), false, "Warning red must not be usable as a category color");
  assert.equal(usableCardColor("#287447"), false, "Confirmed green must not be usable as a category color");

  assert.equal(usableCardColor("#b1a0eb"), true, "Calm violet should be usable as a category color");
  assert.equal(usableCardColor("#61c6d0"), true, "Calm teal should be usable as a category color");
  assert.equal(usableCardColor("#cbd2e6"), true, "Calm slate-blue should be usable as a category color");
});

test("app modules do not call crypto.randomUUID() at module top level (Workerd safety)", () => {
  const codeFiles = listFiles(
    path.join(ROOT, "app"),
    (f) => /\.(mjs|ts|tsx)$/.test(f) && !f.endsWith(".d.mts"),
  );
  for (const file of codeFiles) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    const rel = path.relative(ROOT, file);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^(?:export\s+)?(?:const|let|var)\s+\w+\s*=\s*crypto\.randomUUID\(/.test(line)) {
        assert.fail(`${rel}:${i + 1} calls crypto.randomUUID() at module top level`);
      }
    }
  }
});

test("operating docs name the product Fenu", () => {
  for (const rel of ["CLAUDE.md", "GLOSSARY.md", "docs/adr/0009-look-a-five-flow-app.md"]) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(text, /\bFenu\b/, `${rel} should name the product Fenu`);
  }
});

test("pruned agent scratch and vendored skill directories do not creep back into the repo", () => {
  for (const rel of [".scratch", ".agent", ".agents", ".taste-skill", "skills-lock.json"]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, rel)),
      false,
      `${rel} was pruned by the ablation eval and should not be re-introduced`,
    );
  }
});

