import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { exampleBudget } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000/";
const out = process.env.STAGE1_UI_OUT;
const widths = [[320, 700], [390, 844], [430, 932], [768, 1024], [1440, 900]];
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

async function snackbarAtBottom(snackbar, context) {
  await snackbar.waitFor();
  const info = await snackbar.evaluate(element => {
    const dock = element.closest(".quick-add-snackbar-dock") ?? element;
    const bounds = dock.getBoundingClientRect();
    const nav = document.querySelector(".mobile-nav");
    const navVisible = nav && getComputedStyle(nav).display !== "none";
    const undo = element.querySelector(".quick-add-undo");
    const undoBox = undo?.getBoundingClientRect();
    const undoTop = undoBox ? document.elementFromPoint(undoBox.left + undoBox.width / 2, undoBox.top + undoBox.height / 2) : null;
    return {
      position: getComputedStyle(dock).position,
      top: bounds.top,
      bottom: bounds.bottom,
      height: innerHeight,
      navTop: navVisible ? nav.getBoundingClientRect().top : null,
      undoClickable: Boolean(undo && undoTop && undo.contains(undoTop)),
    };
  });
  assert.equal(info.position, "fixed", `${context}: snackbar dock is fixed`);
  assert.ok(info.top > info.height / 2, `${context}: snackbar sits in the lower half (${JSON.stringify(info)})`);
  assert.ok(info.bottom <= info.height + 1, `${context}: snackbar stays in the viewport`);
  if (info.navTop != null) assert.ok(info.bottom <= info.navTop + 1, `${context}: snackbar sits above the bottom nav`);
  assert.equal(info.undoClickable, true, `${context}: Undo stays tappable`);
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
    const toastViewport = await toast.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return { top: bounds.top, bottom: bounds.bottom, height: innerHeight };
    });
    assert.ok(toastViewport.top >= 0 && toastViewport.bottom <= toastViewport.height,
      `${width}: save confirmation should be in the Plan viewport after closing the allocations sheet: ${JSON.stringify(toastViewport)}`);
    await noOverlap(toast, `${width}: save toast on Plan`);
    await shot("save-allocations-toast");
    await button("Today").filter({ visible: true }).first().click();
    if (!await details.isVisible()) await openCategory();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await scrollDetails();
    await noOverlap(toast, `${width}: save toast while scrolling past Category details`);
    await toast.waitFor({ state: "detached" });
    await button("Back to project").click();
    await page.evaluate(() => window.scrollTo(0, 0));

    const evidenceWidth = width === 390 || width === 1440;
    await button("Add a spend").click();
    const sheet = page.getByRole("dialog", { name: "Add a spend" });
    assert.equal(await sheet.getByRole("group", { name: "Stage" }).count(), 0, `${width}: Quick Add has no stage picker`);
    assert.equal(await sheet.getByRole("group", { name: "Income stage" }).count(), 0, `${width}: Quick Add has no income stage`);
    assert.equal(await sheet.getByRole("group", { name: "Record type" }).count(), 0, `${width}: Quick Add has no Spend/Income toggle`);
    for (const name of ["Planned", "Committed", "Paid", "Spend", "Income", "Expected", "Received"]) {
      assert.equal(await sheet.getByRole("button", { name, exact: true }).count(), 0, `${width}: Quick Add has no ${name} control`);
    }
    await sheet.getByRole("group", { name: "Capture instead" }).waitFor();
    const category = sheet.getByRole("button", { name: "Getting around", exact: true });
    await category.scrollIntoViewIfNeeded();
    await category.click();
    assert.equal(await category.getAttribute("aria-pressed"), "true");
    await sheet.getByRole("button", { name: "9", exact: true }).click();
    if (evidenceWidth) await shot("quick-add-paid");
    await sheet.locator(".quick-add-save").click();
    const snackbar = page.locator(".quick-add-snackbar");
    await snackbarAtBottom(snackbar, `${width}: Undo snackbar at bottom`);
    const stored = async () => activeBudget(parseLibrary(await page.evaluate(key => localStorage.getItem(key), libraryKey)));
    const saved = (await stored()).expenses.at(-1);
    assert.equal(saved.amount, 9);
    assert.equal(saved.categoryId, "category-2");
    assert.equal(saved.description, "Getting around");
    assert.equal(saved.status, "paid");
    assert.deepEqual(saved.history, ["paid"]);
    await openCategory();
    await scrollDetails();
    await snackbarAtBottom(snackbar, `${width}: Undo snackbar while scrolling past Category details`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await snackbar.getByRole("button", { name: "Undo", exact: true }).click();
    assert.ok(!(await stored()).expenses.some(entry => entry.id === saved.id));
    if (evidenceWidth) {
      await button("Insights").filter({ visible: true }).first().click();
      await shot("quick-add-paid-undone");
      await button("Today").filter({ visible: true }).first().click();
    }
    if (await details.isVisible()) await button("Back to project").click();
    await page.evaluate(() => window.scrollTo(0, 0));
    console.log(`PASS ${width}px: paid Quick Add, bottom Undo, and no toast overlap before or during scroll`);
    await context.close();
  }
} finally {
  await browser.close();
}
