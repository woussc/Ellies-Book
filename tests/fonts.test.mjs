import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { FONT_FILES, TARGET_DIRS } from "../scripts/copy-fonts.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const FONT_EXTENSIONS = new Set([".otf", ".ttf", ".woff", ".woff2", ".eot"]);
// Where a font binary may live: the README folder, the web folder served as /fonts/, and the iOS bundle.
const FONT_HOMES = ["fonts/", "public/fonts/", "ios/App/App/Fonts/"];
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "dist-pages", "dist-ios", "out", ".wrangler"]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && path.relative(ROOT, full) !== "ios/App/App/public") walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

test("the TT Norms and Montreux Grotesk files exist in the web folder and the iOS bundle", () => {
  assert.equal(FONT_FILES.length, 7);
  assert.deepEqual([...TARGET_DIRS], ["public/fonts", "ios/App/App/Fonts"]);
  for (const dir of TARGET_DIRS) {
    for (const name of FONT_FILES) {
      const stat = fs.statSync(path.join(ROOT, dir, name), { throwIfNoEntry: false });
      assert.ok(stat?.isFile() && stat.size > 0, `${dir}/${name} is missing or empty`);
    }
  }
  for (const name of FONT_FILES) {
    const sizes = TARGET_DIRS.map((dir) => fs.statSync(path.join(ROOT, dir, name)).size);
    assert.equal(sizes[0], sizes[1], `${name} differs between the web folder and the iOS bundle`);
  }
});

test("fonts/README.md records the owner's 2 Jan 2027 licence confirmation and the AGPL exclusion", () => {
  const readme = read("fonts/README.md");
  assert.match(readme, /owner confirmed on 2 Jan 2027/i);
  assert.match(readme, /public sharing and web use/i);
  assert.match(readme, /not\*\* covered by the repository's AGPL-3\.0/i);
  assert.match(readme, /TT Norms/);
  assert.match(readme, /Montreux Grotesk/);
});

test("no font binary sits outside fonts/, public/fonts/ and the iOS font bundle", () => {
  const strays = walk(ROOT)
    .filter((file) => FONT_EXTENSIONS.has(path.extname(file).toLowerCase()))
    .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
    .filter((rel) => !FONT_HOMES.some((home) => rel.startsWith(home)));
  assert.deepEqual(strays, []);
});

test("every bundled TT Norms and Montreux Grotesk file is declared with @font-face and font-display: swap", () => {
  const css = read("app/book/tabcheck-tokens.css");
  const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
  assert.equal(faces.length, FONT_FILES.length);
  for (const face of faces) {
    assert.match(face, /font-display:\s*swap/);
    assert.match(face, /font-family:\s*'(TT Norms|Montreux Grotesk)'/);
    const url = face.match(/url\('\/fonts\/([^']+)'\)/)?.[1];
    assert.ok(url && FONT_FILES.includes(url), `unexpected font url in ${face}`);
    assert.match(face, /format\('opentype'\)/);
  }
  for (const name of FONT_FILES) assert.ok(css.includes(`/fonts/${name}`), `${name} has no @font-face`);
});

test("TT Norms covers 400, 500 and 700 and Montreux Grotesk covers 500 for the hero numerals", () => {
  const css = read("app/book/tabcheck-tokens.css");
  const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
  const weights = (family) => faces
    .filter((face) => face.includes(`'${family}'`))
    .map((face) => face.match(/font-weight:\s*([\d ]+);/)[1].trim());
  assert.deepEqual(weights("TT Norms"), ["400", "500", "700"]);
  assert.ok(weights("Montreux Grotesk").includes("400 500"), "Montreux Grotesk has no Medium cut, so Regular covers 500");
});
