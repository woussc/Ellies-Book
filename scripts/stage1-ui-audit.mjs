import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { exampleBudget } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000/";
const out = process.env.STAGE1_UI_OUT;
const widths = [[320, 700], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const stages = ["Planned", "Committed", "Paid"];
const libraryKey = "ellies-book:library:v1.md";
const fixture = serializeLibrary(changeLibrary(emptyLibrary(), { type: "book", name: "Household book", project: exampleBudget() }));
if (out) await mkdir(out, { recursive: true });

async function noOverlap(notice, context) {
  await notice.waitFor();
  const overlaps = await notice.evaluate(element => {
    const a = element.getBoundingClientRect();
    if (getComputedStyle(element).position !== "static") return ["Notification is not in normal flow"];
    const controls = document.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button]");
    return [...controls].filter(control => {
      if (element.contains(control) || getComputedStyle(control).visibility !== "visible") return false;
      const b = control.getBoundingClientRect();
      const x1 = Math.max(a.left, b.left, 0);
      const y1 = Math.max(a.top, b.top, 0);
      const x2 = Math.min(a.right, b.right, innerWidth);
      const y2 = Math.min(a.bottom, b.bottom, innerHeight);
      if (x2 <= x1 || y2 <= y1) return false;
      const stack = document.elementsFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
      const notificationIndex = stack.findIndex(node => element.contains(node));
      const controlIndex = stack.findIndex(node => control.contains(node));
      return notificationIndex !== -1 && controlIndex !== -1 && notificationIndex < controlIndex;
    }).map(control => control.getAttribute("aria-label") || control.textContent.trim());
  });
  assert.deepEqual(overlaps, [], context);
}

const browser = await chromium.launch();
try {
  for (const [width, height] of widths) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", hasTouch: width <= 1024 });
    const page = await context.newPage();
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: libraryKey, value: fixture });
    await page.goto(base);
    await page.locator(".board-card-category").first().waitFor();
    const button = name => page.getByRole("button", { name, exact: true });
    const openCategory = () => page.locator('[data-folio-content="category-0"] .folio-grid-open').click();
    const shot = async name => { if (out) await page.screenshot({ path: join(out, `${width}-${name}.png`) }); };
    const details = button("Category details");
    const scrollDetails = async () => {
      await details.evaluate(element => {
        window.scrollBy(0, element.getBoundingClientRect().top - (innerHeight - 129));
      });
      assert.ok(await page.evaluate(() => scrollY) > 0, `${width}: expected scrolled category workspace`);
    };

    await openCategory();
    await scrollDetails();
    await details.click();
    await button("Edit allocation").click();
    await button("Save allocations").click();
    const toast = page.locator(".toast-success").filter({ hasText: "Your category plan is saved." });
    await toast.waitFor();
    if (!await details.isVisible()) await openCategory();
    // Let the Board's navigation scroll settle without manually changing it.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const toastViewport = await toast.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return { scrollY, top: bounds.top, bottom: bounds.bottom, height: innerHeight };
    });
    assert.ok(toastViewport.top >= 0 && toastViewport.bottom <= toastViewport.height,
      `${width}: save confirmation should be in the viewport when returning from a scrolled Board: ${JSON.stringify(toastViewport)}`);
    await noOverlap(toast, `${width}: save toast after returning from a scrolled Board`);
    await shot("save-allocations-toast");
    await scrollDetails();
    await noOverlap(toast, `${width}: save toast while scrolling past Category details`);
    await toast.waitFor({ state: "detached" });
    await button("Back to project").click();
    await page.evaluate(() => window.scrollTo(0, 0));

    const evidenceWidth = width === 390 || width === 1440;
    for (const stage of evidenceWidth ? stages : ["Paid"]) {
      await button("Add a spend").click();
      const sheet = page.getByRole("dialog", { name: "Add a spend" });
      const picker = sheet.getByRole("group", { name: "Stage" });
      assert.equal(await picker.getByRole("button", { name: "Paid" }).getAttribute("aria-pressed"), "true");
      const selection = picker.getByRole("button", { name: stage, exact: true });
      for (const choice of await picker.getByRole("button").all()) {
        const box = await choice.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, `${width}: stage targets are at least 44px`);
      }
      if (stage !== "Paid") await selection.click();
      assert.equal(await selection.getAttribute("aria-pressed"), "true");
      await sheet.getByRole("button", { name: "9", exact: true }).click();
      const status = stage.toLowerCase();
      if (evidenceWidth) await shot(`quick-add-${status}-selected`);
      await sheet.locator(".quick-add-save").click();
      const snackbar = page.locator(".quick-add-snackbar");
      await noOverlap(snackbar, `${width}: Undo snackbar at top`);
      const stored = async () => activeBudget(parseLibrary(await page.evaluate(key => localStorage.getItem(key), libraryKey)));
      const saved = (await stored()).expenses.at(-1);
      assert.equal(saved.amount, 9);
      assert.equal(saved.status, status);
      assert.deepEqual(saved.history, [status]);
      await openCategory();
      await scrollDetails();
      await noOverlap(snackbar, `${width}: Undo snackbar while scrolling past Category details`);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (evidenceWidth) {
        await button("Entries").filter({ visible: true }).first().click();
        const row = page.getByRole("button", { name: `Edit ${saved.description}, $9.00, ${status}`, exact: true });
        await row.scrollIntoViewIfNeeded();
        await row.getByText(stage, { exact: true }).waitFor();
        await shot(`quick-add-${status}-saved`);
      }
      await snackbar.getByRole("button", { name: "Undo", exact: true }).click();
      assert.ok(!(await stored()).expenses.some(entry => entry.id === saved.id));
      if (evidenceWidth) await button("Board").filter({ visible: true }).first().click();
      if (await details.isVisible()) await button("Back to project").click();
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    console.log(`PASS ${width}px: stages, Undo, and no notification overlap before or during scroll`);
    await context.close();
  }
} finally {
  await browser.close();
}
