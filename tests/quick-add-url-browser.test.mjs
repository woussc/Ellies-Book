import assert from "node:assert/strict";
import test from "node:test";
import { blankBudget } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, LIBRARY_KEY, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";

function resolveAppUrl(path, base = process.env.BASE_URL) {
  const root = String(base ?? "").endsWith("/") ? String(base) : `${base}/`;
  return new URL(String(path).replace(/^\//, ""), root).href;
}

function seedLibrary() {
  const project = {
    ...blankBudget("Household"),
    name: "December live test",
    created: true,
    total: 5000,
    period: "2026-12",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    categories: blankBudget("Household").categories.map((category, index) => ({
      ...category,
      amount: [2000, 900, 450, 650, 500][index],
    })),
  };
  return serializeLibrary(changeLibrary(emptyLibrary(), { type: "book", name: project.name, project }));
}

async function coffeeExpenses(page) {
  const markdown = await page.evaluate((key) => localStorage.getItem(key) ?? "", LIBRARY_KEY);
  const budget = activeBudget(parseLibrary(markdown));
  return (budget?.expenses ?? []).filter((entry) => entry.description === "Coffee");
}

test("Quick Add browser launches keep a GitHub Pages sub-path", () => {
  assert.equal(
    resolveAppUrl("/?quickAdd=1&amount=12.50&note=Coffee", "https://woussc.github.io/Ellies-Book/"),
    "https://woussc.github.io/Ellies-Book/?quickAdd=1&amount=12.50&note=Coffee",
  );
  assert.equal(
    resolveAppUrl("/?quickAdd=1", "http://localhost:3000/"),
    "http://localhost:3000/?quickAdd=1",
  );
});

test("URL Quick Add prefills, strips the query, dismisses without saving, and saves on confirm", { skip: !process.env.BASE_URL }, async () => {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  const markdown = seedLibrary();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [LIBRARY_KEY, markdown]);
    const page = await context.newPage();
    const launch = resolveAppUrl("/?quickAdd=1&amount=12.50&note=Coffee&keep=1#board");
    await page.goto(launch, { waitUntil: "networkidle" });
    const dialog = page.getByRole("dialog", { name: "Add a spend" });
    await dialog.waitFor();
    assert.equal(await dialog.getByText("12.50", { exact: true }).count() > 0, true);
    assert.equal(await dialog.getByRole("textbox", { name: "Note" }).inputValue(), "Coffee");
    assert.equal(await dialog.getByRole("button", { name: /Planned|Committed|Income/ }).count(), 0);
    const cleaned = new URL(page.url());
    assert.equal(cleaned.searchParams.get("quickAdd"), null);
    assert.equal(cleaned.searchParams.get("amount"), null);
    assert.equal(cleaned.searchParams.get("note"), null);
    assert.equal(cleaned.searchParams.get("keep"), "1");
    assert.equal(cleaned.hash, "#board");
    await dialog.getByRole("button", { name: "Close add a spend" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal((await coffeeExpenses(page)).length, 0, "dismissing URL Quick Add must not save");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.getByRole("dialog", { name: "Add a spend" }).count(), 0, "refresh must not reopen Quick Add");

    await page.goto(resolveAppUrl("/?quickAdd=1&amount=12.50&note=Coffee"), { waitUntil: "networkidle" });
    const again = page.getByRole("dialog", { name: "Add a spend" });
    await again.waitFor();
    const save = again.getByRole("button", { name: /^Save \$12\.50 to / });
    await save.click();
    await again.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Undo" }).waitFor();
    const saved = await coffeeExpenses(page);
    assert.equal(saved.length, 1, "explicit Save logs the prefilled spend once");
    assert.equal(saved[0].amount, 12.5);
    assert.equal(saved[0].status, "paid");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("first-run Quick Add URL waits for budget setup, then opens prefilled and saves", { skip: !process.env.BASE_URL }, async () => {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(resolveAppUrl("/?quickAdd=1&amount=12.50&note=Coffee"), { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: /What's your budget for/ }).waitFor();
    assert.equal(await page.getByRole("dialog", { name: "Add a spend" }).count(), 0, "Quick Add stays closed during first-run");
    const cleaned = new URL(page.url());
    assert.equal(cleaned.searchParams.get("quickAdd"), null);
    assert.equal(cleaned.searchParams.get("amount"), null);
    assert.equal(cleaned.searchParams.get("note"), null);

    await page.getByLabel("Monthly budget").fill("2400");
    await page.getByRole("button", { name: "Open my board" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a spend" });
    await dialog.waitFor();
    assert.equal(await dialog.getByText("12.50", { exact: true }).count() > 0, true);
    assert.equal(await dialog.getByRole("textbox", { name: "Note" }).inputValue(), "Coffee");
    await dialog.getByRole("button", { name: /^Save \$12\.50 to / }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Undo" }).waitFor();
    const saved = await coffeeExpenses(page);
    assert.equal(saved.length, 1, "saving after first-run logs the held spend once");
    assert.equal(saved[0].amount, 12.5);
    assert.equal(saved[0].status, "paid");
    await page.waitForFunction(() => {
      const text = document.querySelector("[data-testid='board-hero'] .board-hero-value")?.textContent ?? "";
      return text.replace(/\s+/g, "") === "$2,387.50";
    });
    const left = await page.locator("[data-testid='board-hero'] .board-hero-value").innerText();
    assert.equal(left.replace(/\s+/g, ""), "$2,387.50");
    await context.close();
  } finally {
    await browser.close();
  }
});
