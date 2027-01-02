// Capture the Today screens of the running app as PNGs for CI to upload.
//
// Used by .github/workflows/ci.yml (visual-screenshots job). It expects the
// built app to already be served locally (vinext start) and imports chromium
// from the `playwright` package, which that job installs on its own.
//
// What it captures (each file name starts with the scenario):
//   today-{light|dark}-{390|768|1440}   Today with the 5 first nodes
//   today-{light|dark}-320              the narrowest phone
//   today-{light|dark}-390-largest-text text at twice the base size
//   arrange-resize-{light|dark}-{390|768|1440}  Arrange, with a corner drag held mid-resize
//   breakdown-{light|dark}-{390|768|1440}   the Left to spend breakdown stream
//   entry-focus-{light|dark}-{390|768|1440} one entry opened from the stream
//
// Every run uses a seeded book, a fixed clock, reduced motion and no network
// beyond BASE_URL, so two runs draw the same pixels.
//
// Environment:
//   BASE_URL         URL of the running app (default http://localhost:3000/)
//   SCREENSHOT_OUT   output directory for PNGs (default artifacts/screenshots)

import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { LIBRARY_KEY, changeLibrary, emptyLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { exampleBudget } from "../app/book/model.mjs";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000/";
const OUT_DIR = process.env.SCREENSHOT_OUT || "artifacts/screenshots";

// The instant every page believes it is. exampleBudget() is a November 2026 book.
const FIXED_NOW = new Date("2026-11-18T09:00:00");
const FIRST_FIVE = ["left_to_spend", "coming_up", "category", "income_month", "ai_inbox"];

const PHONE_HEIGHT = 844;
const SIZES = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: PHONE_HEIGHT },
];
const SCHEMES = ["light", "dark"];

// Poll the server until it answers, up to ~60s, before taking screenshots.
async function waitForServer(url, { attempts = 60, delayMs = 1000 } = {}) {
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { method: "GET" });
      if (res.ok) {
        console.log(`Server is ready at ${url} (HTTP ${res.status})`);
        return;
      }
      console.log(`Attempt ${i}/${attempts}: HTTP ${res.status}, retrying...`);
    } catch (err) {
      console.log(`Attempt ${i}/${attempts}: ${err.message}, retrying...`);
    }
    await sleep(delayMs);
  }
  throw new Error(`Server did not become ready at ${url} within ${attempts}s`);
}

// One saved book, so the run never depends on the first-run flow.
function seededLibrary() {
  const project = { ...exampleBudget(), name: "Our November", sample: false };
  return serializeLibrary(changeLibrary(emptyLibrary(), { type: "book", name: "Household", project }));
}

// A fresh browser context with the seeded book, a fixed clock and no motion.
// `problems` fills with page errors and console errors so each scenario can assert it stayed clean.
async function openToday(browser, { width, height, scheme = "light", largestText = false }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    reducedMotion: "reduce",
  });
  if (context.clock?.setFixedTime) await context.clock.setFixedTime(FIXED_NOW);
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  await page.addInitScript(([key, markdown]) => localStorage.setItem(key, markdown), [LIBRARY_KEY, seededLibrary()]);
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  if (largestText) await page.addStyleTag({ content: "html{font-size:200% !important}" });
  await page.locator(".tcn-grid").waitFor();
  await page.locator('.tcn-stage[data-measured="true"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { context, page, problems };
}

async function shoot(page, name, options = {}) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT_DIR}/${name}.png`, animations: "disabled", caret: "hide", ...options });
  console.log(`Captured ${name}`);
}

async function assertTodayLayout(page, label) {
  const kinds = await page.locator(".tcn-card").evaluateAll((cards) => cards.map((card) => card.getAttribute("data-kind")));
  for (const kind of FIRST_FIVE) assert.ok(kinds.includes(kind), `${label}: the ${kind} node is on Today (found ${kinds.join(", ")})`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no sideways scroll`);

  const boxes = await page.locator(".tcn-card").evaluateAll((cards) => cards.map((card) => {
    const r = card.getBoundingClientRect();
    return { id: card.getAttribute("data-node-id"), x: r.x, y: r.y, w: r.width, h: r.height };
  }));
  for (const a of boxes) for (const b of boxes) if (a.id < b.id) {
    const apart = a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1;
    assert.ok(apart, `${label}: nodes ${a.id} and ${b.id} overlap`);
  }

  const nav = page.getByRole("navigation", { name: "Main", exact: true });
  await nav.waitFor();
  assert.equal(await nav.getByRole("button", { name: /insights/i }).count(), 0, `${label}: the bottom bar has no Insights tab`);
  for (const name of ["Today", "Add a spend", "Plan"]) await nav.getByRole("button", { name, exact: true }).waitFor();
}

// Today with the five first nodes, light and dark, at the reviewed widths plus 320px and the largest text.
async function captureToday(browser) {
  const runs = [];
  for (const scheme of SCHEMES) {
    for (const size of SIZES) runs.push({ ...size, scheme, name: `today-${scheme}-${size.width}` });
    runs.push({ width: 320, height: PHONE_HEIGHT, scheme, name: `today-${scheme}-320` });
    runs.push({ width: 390, height: PHONE_HEIGHT, scheme, largestText: true, name: `today-${scheme}-390-largest-text` });
  }
  for (const run of runs) {
    const { context, page, problems } = await openToday(browser, run);
    try {
      await assertTodayLayout(page, run.name);
      await shoot(page, run.name, { fullPage: true });
      assert.deepEqual(problems, [], `${run.name}: page and console errors`);
    } finally {
      await context.close();
    }
  }
}

// Arrange, with the corner of the category node held part of the way through a resize.
async function captureArrangeResize(browser) {
  const runs = SCHEMES.flatMap((scheme) => SIZES.map((size) => ({ ...size, scheme })));
  for (const run of runs) {
    const name = `arrange-resize-${run.scheme}-${run.width}`;
    const { context, page, problems } = await openToday(browser, run);
    try {
      await page.getByRole("button", { name: "Arrange", exact: true }).click();
      await page.getByRole("toolbar", { name: "Arrange nodes" }).waitFor();
      const card = page.locator('.tcn-card[data-kind="category"]');
      const handle = card.locator("[data-resize-handle]");
      await handle.scrollIntoViewIfNeeded();
      const before = await card.getAttribute("data-size");
      const from = await handle.boundingBox();
      assert.ok(from, `${name}: the corner handle is on screen`);
      const startX = from.x + from.width / 2;
      const startY = from.y + from.height / 2;
      // Measure the drag in grid pitch (cell + gap), which is ~84px at 390 and ~171px at 768 and 1440.
      // 1.1 pitch to the right is past the halfway point between s2x2 and m4x2 at every width.
      const pitch = await page.locator(".tcn-stage").evaluate((stage) => parseFloat(getComputedStyle(stage).getPropertyValue("--tcn-pitch")));
      assert.ok(pitch > 0, `${name}: the grid pitch is measured`);
      const dx = pitch * 1.1;
      const room = await page.evaluate(() => window.innerWidth);
      assert.ok(startX + dx < room, `${name}: a ${Math.round(dx)}px drag fits in the ${room}px viewport`);

      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + dx / 2, startY + pitch * 0.1, { steps: 6 });
      await page.mouse.move(startX + dx, startY + pitch * 0.2, { steps: 6 });
      assert.equal(await card.getAttribute("data-resizing"), "true", `${name}: the node shows it is being resized`);
      await shoot(page, name, { fullPage: false });
      await page.mouse.up();
      assert.equal(await card.getAttribute("data-resizing"), null, `${name}: the resize ends on release`);
      const after = await card.getAttribute("data-size");
      console.log(`${name}: category node ${before} -> ${after}`);
      assert.notEqual(after, before, `${name}: the corner drag changed the category node size`);

      await page.getByRole("button", { name: "Done", exact: true }).click();
      await assertTodayLayout(page, name);
      assert.deepEqual(problems, [], `${name}: page and console errors`);
    } finally {
      await context.close();
    }
  }
}

// Left to spend opens the breakdown stream. One entry opens the focus card.
async function captureBreakdown(browser) {
  const runs = SCHEMES.flatMap((scheme) => SIZES.map((size) => ({ ...size, scheme })));
  for (const run of runs) {
    const suffix = `${run.scheme}-${run.width}`;
    const { context, page, problems } = await openToday(browser, run);
    try {
      await page.locator('.tcn-card[data-kind="left_to_spend"] .tcn-node-main').click();
      const stream = page.locator(".tc-bd");
      await stream.waitFor();
      assert.ok(await stream.locator(".tc-bd-row").count() > 0, `breakdown-${suffix}: the stream lists entries`);
      await shoot(page, `breakdown-${suffix}`, { fullPage: true });

      await stream.locator(".tc-bd-row").first().click();
      const focus = page.getByRole("dialog", { name: "Entry detail" });
      await focus.waitFor();
      await shoot(page, `entry-focus-${suffix}`, { fullPage: false });
      await focus.getByRole("button", { name: "Close", exact: true }).first().click();
      await focus.waitFor({ state: "detached" });
      assert.deepEqual(problems, [], `breakdown-${suffix}: page and console errors`);
    } finally {
      await context.close();
    }
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await waitForServer(BASE_URL);

  const browser = await chromium.launch();
  try {
    await captureToday(browser);
    await captureArrangeResize(browser);
    await captureBreakdown(browser);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
