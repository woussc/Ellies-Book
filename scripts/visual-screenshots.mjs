// Capture full-page screenshots of the running app at desktop, tablet, and
// phone breakpoints and write them as PNGs for CI to upload as artifacts.
//
// Used by .github/workflows/ci.yml (visual-screenshots job). It expects the
// built app to already be served locally (vinext start). It is intentionally
// dependency-light: it imports chromium from the `playwright` package, which
// the workflow installs for this job only.
//
// Environment:
//   BASE_URL         URL of the running app (default http://localhost:3000/)
//   SCREENSHOT_OUT   output directory for PNGs (default artifacts/screenshots)

import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { LIBRARY_KEY, activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { balanceProfile, blankBudget, money, serializeBook, totals } from "../app/book/model.mjs";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000/";
const OUT_DIR = process.env.SCREENSHOT_OUT || "artifacts/screenshots";

// The three breakpoints the project reviews (see AGENTS.md / ADR 0002).
const VIEWPORTS = [
  { label: "desktop-1440", width: 1440, height: 900 },
  { label: "tablet-768", width: 768, height: 1024 },
  { label: "phone-390", width: 390, height: 844 },
];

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

async function openProjectTool(page,name) {
  if(name==='Open budget details'){
    const details=page.getByRole('button',{name:'Budget details & settings',exact:true});
    if(!await details.isVisible())await page.locator('[data-folio-content="budget"] .folio-grid-open').click();
    await details.click();
  }else await page.getByRole('button',{name,exact:true}).click();
}

async function visibleNavigation(page) {
  const mobile = page.getByRole("navigation", { name: "Mobile navigation", exact: true });
  if (await mobile.isVisible()) return mobile;
  return page.getByRole("navigation", { name: "Main navigation", exact: true });
}

async function navigate(page, desktop, mobile) {
  if(mobile==="Books"){
    if(await page.locator('.library-page:not(.setup-page)').isVisible())return;
    const empty=page.getByRole('button',{name:'Browse books',exact:true});
    if(await empty.isVisible())await empty.click();
    else {
      await page.getByRole('button',{name:/^Switch book or project:/}).click();
      await page.getByRole('button',{name:'Manage books',exact:true}).click();
    }
    await page.waitForFunction(()=>document.activeElement?.tagName==="H1");
    return;
  }
  if (desktop === "Activity" || mobile === "Activity") {
    await page.getByRole("button", { name: "Open your profile", exact: true }).click();
    await page.locator("#main").getByRole("button", { name: "Activity", exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.tagName === "H1");
    return;
  }
  const navigation=[desktop,mobile].some(name=>['Today','Insights','Books','Plan'].includes(name))?await visibleNavigation(page):page;
  const button = navigation.getByRole("button", { name: desktop, exact: true });
  await (await button.isVisible()
    ? button
    : navigation.getByRole("button", { name: mobile, exact: true })
  ).click();
  // Navigation deliberately moves focus to the new heading on the next task.
  // Wait for that handoff before editing; otherwise it can blur a just-cleared
  // amount and turn one simulated edit into two commits on a fast CI runner.
  await page.waitForFunction(() => document.activeElement?.tagName === "H1");
}

async function checkSkipLink(page) {
  const skip = page.getByRole("link", { name: "Skip to content", exact: true });
  const layout = () => page.locator(".sidebar, .main-column").evaluateAll((elements) =>
    elements.map((element) => {
      const { top, left, width, height } = element.getBoundingClientRect();
      return { top, left, width, height };
    }),
  );
  const before = await layout();
  assert.equal(await skip.evaluate((element) => getComputedStyle(element).position), "fixed");
  assert.equal(await skip.evaluate((element) => getComputedStyle(element).clipPath), "inset(50%)");
  // First-run focuses the monthly amount after load. Chromium keeps that field
  // as the sequential Tab start even after blur, so return focus to the
  // document before proving Skip to content is the first keyboard stop.
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    document.body.tabIndex = -1;
    document.body.focus();
  });
  await page.keyboard.press("Tab");
  assert.equal(await skip.evaluate((element) => element.matches(":focus-visible")), true);
  assert.equal(await skip.evaluate((element) => getComputedStyle(element).clipPath), "none");
  assert.deepEqual(await layout(), before);
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "main");
  await page.getByRole("heading", { level: 1 }).first().click();
  assert.equal(await skip.evaluate((element) => getComputedStyle(element).clipPath), "inset(50%)");
}

// Exercise the public editing/activity seam in each reviewed viewport. Typing
// the final amount must not turn its intermediate digits into audit events.
async function openSampleBook(page) {
  await page.getByRole("button", { name: "Try sample book", exact: true }).click();
}

async function checkCategoryEdit(page) {
  await openSampleBook(page);
  await navigate(page, "Activity", "Activity");
  await page.getByText("No changes recorded yet.", { exact: true }).waitFor();
  await openAllocations(page);
  const amount = page.getByRole("spinbutton", {
    name: "Home & bills allocation", exact: true,
  });
  await amount.fill("");
  await amount.pressSequentially("375");
  await amount.press("Enter");
  await closeAllocations(page);
  const changes = (category) => page.locator(".activity-timeline li").filter({ has: page.getByRole("heading", { level: 3, name: new RegExp(` changed: ${category} allocation$`) }) })
    .locator(".activity-delta span").allTextContents();
  const expected = ["Home & bills · $2,000.00", "Home & bills · $375.00"];
  await navigate(page, "Activity", "Activity");
  assert.deepEqual(await changes("Home & bills"), expected);
  await page.reload({ waitUntil: "networkidle" });
  await navigate(page, "Activity", "Activity");
  assert.deepEqual(await changes("Home & bills"), expected, "Saved activity must survive reload");

  await openAllocations(page);
  const zeroAmount = page.getByRole("spinbutton", {
    name: "Food & groceries allocation", exact: true,
  });
  await zeroAmount.fill("0");
  await zeroAmount.press("Tab");
  assert.equal(await zeroAmount.inputValue(), "");
  for (const [value, key] of [["-5", "Tab"], ["", "Enter"], ["0.001", "Tab"]]) {
    await zeroAmount.fill("");
    await zeroAmount.pressSequentially(value);
    assert.equal(await zeroAmount.inputValue(), value, "Precondition: the actual draft is present before commit");
    await zeroAmount.press(key);
    assert.equal(await zeroAmount.inputValue(), "", "Normalized zero must replace the finished draft");
  }
  await amount.fill("");
  await amount.pressSequentially("375.001");
  assert.equal(await amount.inputValue(), "375.001");
  await amount.press("Enter");
  assert.equal(await amount.inputValue(), "375", "Unchanged rounded amounts must replace the draft");
  await page.reload({ waitUntil: "networkidle" });
  await openAllocations(page);
  assert.equal(await amount.inputValue(), "375");
  assert.equal(await zeroAmount.inputValue(), "");
  await closeAllocations(page);
  await navigate(page, "Activity", "Activity");
  assert.deepEqual(await changes("Home & bills"), expected);
  assert.deepEqual(await changes("Food & groceries"), ["Food & groceries · $900.00", "Food & groceries · $0.00"], "Normalized no-ops must not create audit events");
}

async function openAllocations(page) {
  await navigate(page, "Plan", "Plan");
  await page.getByRole("button", {name: "Edit allocations", exact: true}).click();
  await page.getByRole("heading", {name: "Category allocations", exact: true}).waitFor();
}

async function closeAllocations(page) {
  await page.getByRole("dialog", {name: "Category allocations", exact: true})
    .getByRole("button", {name: "Close", exact: true}).click();
}

async function checkNoteModes(page) {
  const note = "# Home repairs\nKeep this edit. [[Home & bills]]";
  await navigate(page, "Insights", "Insights");
  await page.getByRole("button", {name: /^Edit November rent,/}).click();
  // The entry editor hands focus to its first input on the next animation
  // frame. Let that finish before filling a different field.
  await page.waitForFunction(() => document.activeElement === document.querySelector('.spending-form input'));
  const editor = page.getByRole("textbox", {name: "Entry note (Markdown)", exact: true});
  await editor.fill(note);
  assert.equal(await editor.inputValue(), note);
  await page.getByRole("button", {name: "Save changes", exact: true}).click();
  // Save returns focus to the entry card asynchronously. Navigating before
  // that handoff finishes can race the next Board interaction on a fast runner.
  await page.waitForFunction(() => document.activeElement?.classList.contains('expense-edit'));
  const saved = activeBudget(parseLibrary(await page.evaluate(() => localStorage.getItem('ellies-book:library:v1.md'))));
  assert.equal(saved.expenses.find(entry => entry.id === 'rent').notes, note, 'The note must be committed before leaving Insights');
  await navigate(page, "Today", "Today");
  // Narrow overview cards are intentionally summary-only. Open the original
  // through the category's Entries tile at every width.
  await page.locator('[data-folio-content="category-0"] .folio-grid-open').click();
  await page.locator(".folio-category-entries .folio-record").filter({hasText:"November rent"}).click();
  const detail = page.locator(".garden-dialog");
  await detail.getByRole("heading", {name:"Home repairs",exact:true}).waitFor({state:"visible"});
  await detail.getByRole("button", {name:"[[Home & bills]]",exact:true}).click();
  await detail.getByRole("heading", {name:"Home & bills",exact:true}).waitFor({state:"visible"});
  await detail.getByRole("button", {name:"Close",exact:true}).click();
  await navigate(page, "Insights", "Insights");
  await page.getByRole("button", {name:/^Edit November rent,/}).click();
  assert.equal(await editor.inputValue(),note);
  await page.locator(".spending-form").getByRole("button", {name:"Cancel",exact:true}).click();
  await navigate(page, "Today", "Today");
  await page.getByRole('button',{name:'Back to project',exact:true}).click();
}


async function openInsightsFilters(page) {
  const filters = page.getByRole("button", { name: /^Filters/ });
  if (await filters.getAttribute("aria-expanded") !== "true") await filters.click();
}

async function checkEntriesTimeline(page, viewport) {
  const stored = async () => activeBudget(parseLibrary(await page.evaluate(() => localStorage.getItem('ellies-book:library:v1.md'))));
  await navigate(page, "Insights", "Insights");
  const firstEntry = page.locator(".expense-row").first();
  await firstEntry.waitFor();
  if (viewport.width === 390) {
    const box = await firstEntry.boundingBox();
    assert.ok(box && box.y + 24 < 844, "Insights history must be visible above the fold at 390×844");
  }
  await openInsightsFilters(page);
  const before = await stored();
  assert.equal(before.incomeEntries?.length ?? 0, 0, "The example period has spending and no income");
  const balance = balanceProfile(before);
  assert.ok(balance.projectedPosition < balance.cashPosition && balance.cashPosition < 0);
  const segments = page.getByRole("group", { name: "Entry type" });
  await segments.getByRole("button", { name: "Income", exact: true }).click();
  const summary = page.locator(".income-summary");
  await summary.waitFor();
  for (const [label, amount] of [["Cash position", balance.cashPosition], ["Projected position", balance.projectedPosition]]) {
    assert.equal(await summary.locator("div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd").innerText(), money(amount));
  }
  const balanceButton = page.getByRole("button", { name: "Full balance", exact: true });
  const balanceSpacing = await balanceButton.evaluate(button => ({
    padding: parseFloat(getComputedStyle(button).paddingInlineStart),
    clearance: button.parentElement.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom,
  }));
  assert.ok(balanceSpacing.padding >= 12 && balanceSpacing.clearance >= 12);
  await balanceButton.click();
  const fullBalance = page.getByRole("dialog", { name: "Full balance", exact: true });
  assert.deepEqual(await fullBalance.locator("dd").allInnerTexts(), [
    balance.receivedIncome, balance.expectedIncome, balance.approvedBudget, balance.allocatedBudget,
    balance.paidSpend, balance.committedSpend, balance.plannedSpend, balance.budgetRoom,
    balance.cashPosition, balance.projectedPosition,
  ].map(value => value === null ? "Not set" : money(value)));
  await fullBalance.getByRole("button", { name: "Close", exact: true }).click();
  await segments.getByRole("button", { name: "All", exact: true }).click();
  const timeline = page.locator('.spending-timeline');
  await timeline.waitFor();
  assert.equal(await page.getByRole('button',{name:/^Viewing period:/}).count(),0,'Insights must not repeat the Plan period switcher');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'Insights timeline must not create horizontal page overflow');
  await timeline.getByRole('button',{name:/Nov 1, 2026: 1 entry/}).click();
  assert.equal(await page.locator('.expense-row').count(),1,'Timeline day selection filters the accessible entry list');
  assert.match(await page.locator('.expense-row').first().innerText(),/November rent/);
  assert.match(await page.locator('.section-heading span').innerText(),/^1 of 4 entries/);
  await timeline.getByRole('button',{name:/Clear Nov 1/}).click();
  assert.equal(await page.locator('.expense-row').count(),4,'Clearing the timeline date restores every entry');
  await timeline.getByRole('button',{name:'Calendar',exact:true}).click();
  await page.locator('.timeline-calendar-grid').waitFor();
  await timeline.getByRole('button',{name:/Nov 20, 2026: 1 entry/}).click();
  assert.equal(await page.locator('.expense-row').count(),1,'Calendar day selection filters the same entry list');
  assert.match(await page.locator('.expense-row').first().innerText(),/Internet bill/);
  await page.waitForFunction(() => {
    const selected = document.querySelector('.timeline-calendar-cell.selected');
    return selected && getComputedStyle(selected).backgroundColor !== 'rgb(255, 255, 255)';
  });
  await page.screenshot({ path: `${OUT_DIR}/${viewport.label}-insights-calendar.png`, fullPage: true });
  await timeline.getByRole('button',{name:/Clear Nov 20/}).click();

  await page.getByRole('button',{name:'Add entry',exact:true}).click();
  await page.waitForFunction(() => document.activeElement === document.querySelector('.spending-form input'));
  await page.getByRole('textbox',{name:'What’s it for?',exact:true}).fill('Internet bill copy');
  await page.getByRole('spinbutton',{name:'Spending amount',exact:true}).fill('65');
  await page.getByRole('textbox',{name:'Date',exact:true}).fill('2026-11-21');
  await page.locator('.reconciliation-notice').waitFor();
  await page.getByRole('button',{name:/Review “Internet bill”/}).click();
  await page.getByRole('heading',{name:'Edit entry',exact:true}).waitFor();
  await page.locator('.spending-form').getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('heading',{name:'Add entry',exact:true}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'What’s it for?',exact:true}).inputValue(),'Internet bill copy','Reviewing a possible match must preserve the unfinished entry draft');
  await page.locator('.spending-form').getByRole('button',{name:'Cancel',exact:true}).click();
  assert.deepEqual(await stored(),before,'Timeline, calendar and reconciliation review must not change records or money');
}

async function checkRemovedCategory(page, viewport) {
  await page.locator('[data-folio-content="category-4"] .folio-grid-open').click();
  await page.getByRole("heading", { level: 1, name: "A little extra", exact: true }).waitFor();
  await page.getByRole("button", { name: "Category details", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit allocation", exact: true }).click();
  await page.getByRole("heading", { name: "Category allocations", exact: true }).waitFor();
  await page.getByRole("button", { name: "Remove A little extra", exact: true }).click();
  await page.getByRole("button", {name: "Save allocations", exact: true}).click();
  await navigate(page, "Today", "Today");
  assert.equal(await page.getByRole("button", { name: "Back to project", exact: true }).isVisible(), false, "Saving after removing the open category must return directly to Today");
  await page.locator('[data-folio-content="category-0"] .folio-grid-open').waitFor();
  assert.equal(await page.locator('[data-folio-content="category-4"]').count(),0);
  await page.screenshot({ path: `${OUT_DIR}/${viewport.label}-selected-category-removed.png`, fullPage: true });
  await page.locator('[data-folio-content="category-0"] .folio-grid-open').click();
  assert.equal(await page.locator(".folio-category-entries .folio-record").filter({hasText:"November rent"}).count(),1);
  await page.getByRole('button',{name:'Category details',exact:true}).click();
  assert.match(await page.locator(".garden-detail-metrics").innerText(), /\$375\.00/);
  await page.locator(".garden-dialog").getByRole("button", {name:"Close",exact:true}).click();
  await page.getByRole('button',{name:'Back to project',exact:true}).click();
}

async function checkReportAndAudit(page) {
  const budget=activeBudget(parseLibrary(await page.evaluate(()=>localStorage.getItem("ellies-book:library:v1.md"))));
  await navigate(page, "Books", "Books");
  await page.getByRole("button", {name: "Exports", exact: true}).click();
  await navigate(page, "Report", "Report");
  assert.ok((await page.locator(".report-period").innerText()).includes(budget.startDate));
  assert.ok((await page.locator(".report-period").innerText()).includes(budget.endDate));
  assert.match(await page.locator(".report-entry-notes").innerText(),/November rent[\s\S]*Home repairs[\s\S]*Keep this edit/);
  assert.equal(await page.getByRole("button",{name:/^Viewing period:/}).count(),0,"Only Plan should have a period switcher");
  await page.emulateMedia({media:"print"});
  assert.equal(await page.locator(".report-entry-notes").isVisible(),true);
  assert.equal(await page.locator(".report-period").isVisible(),true);
  for (const selector of [".product-topbar", ".mobile-nav", ".page-heading", ".period-switcher", ".report-actions"]) {
    assert.equal(await page.locator(selector).isVisible(), false, `${selector} must not consume space on the first printed page`);
  }
  await page.emulateMedia({media:"screen"});
  await page.getByRole("button",{name:"AI services",exact:true}).click();
  await page.getByText("Share a read-only copy manually",{exact:true}).click();
  const entryNoteCount=budget.expenses.filter(entry=>entry.notes).length;
  assert.equal(await page.locator(".connect-page").getByText(`${entryNoteCount} entry ${entryNoteCount===1?"note":"notes"}`).count(),1,"Sharing disclosure must count entry-owned notes, not only project notes");
  await page.getByText("See exactly what’s shared",{exact:true}).click();
  assert.match(await page.getByRole("textbox",{name:"Exact copy",exact:true}).inputValue(),/Home repairs[\s\S]*Keep this edit/);
  const connectBack = page.getByRole("button", { name: /^(Today|Settings)$/ });
  await connectBack.click();
  await navigate(page,"Activity","Activity");
  const mobileNav=page.locator(".mobile-nav");
  if(await mobileNav.isVisible()) {
    await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
    const event=await page.locator(".activity-timeline li").last().boundingBox(),nav=await mobileNav.boundingBox();
    assert.ok(event&&nav&&event.y+event.height<=nav.y+1,"The latest visible audit content must clear the fixed navigation");
  }
}

async function checkBoardLayout(page) {
  await page.locator('.folio-grid').waitFor();
  const stored = async () => activeBudget(parseLibrary(await page.evaluate(() => localStorage.getItem('ellies-book:library:v1.md'))));
  const before = await stored();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.locator('.garden-links').count(),0,'Board is line-free');
  await page.getByRole('button',{name:'More tools',exact:true}).click();
  await page.getByRole('button',{name:'Edit layout',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:/^(Move left|Wider|Earlier|Later)$/}).count(),0);
  assert.equal(await page.locator('.folio-edge').count(),0,'Cards have one corner handle, not edge handles');
  const frames=()=>page.locator('.board-card').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {id:el.dataset.boardCard,size:el.dataset.boardSize,x:r.x,y:r.y,w:r.width,h:r.height};}));
  const settled=()=>page.waitForTimeout(350);
  const checkFrames=async label=>{
    await settled();const all=await frames(),spans={icon:[1,1],pill:[2,1],small:[2,2],medium:[4,2],large:[4,4]};
    assert.ok(all.length,`${label}: the Board shows cards`);
    const rows=spans[all[0].size][1],unit=(all[0].h-(rows-1)*16)/rows;
    for(const f of all){
      const [cw,ch]=spans[f.size];
      assert.ok(Math.abs(f.w-(cw*unit+(cw-1)*16))<1&&Math.abs(f.h-(ch*unit+(ch-1)*16))<1,`${label}: ${f.id} keeps its fixed ${f.size} frame`);
    }
    for(const a of all)for(const b of all)if(a.id<b.id)assert.ok(a.x+a.w<=b.x+1||b.x+b.w<=a.x+1||a.y+a.h<=b.y+1||b.y+b.h<=a.y+1,`${label}: ${a.id} and ${b.id} do not overlap`);
    return all;
  };
  await checkFrames('Edit layout');
  const budgetCard=page.locator('.board-card-budget');
  assert.equal(await budgetCard.getAttribute('data-board-size'),'medium');
  await budgetCard.focus();await budgetCard.press('Shift+ArrowLeft');await settled();
  assert.equal(await budgetCard.getAttribute('data-board-size'),'medium','Budget never shrinks below Medium');
  await budgetCard.press('Shift+ArrowRight');await settled();
  assert.equal(await budgetCard.getAttribute('data-board-size'),'large','Keyboard steps Budget to its next fixed size');
  await checkFrames('Budget large');
  await page.getByRole('button',{name:'Finish editing layout',exact:true}).click();
  const after = await stored();
  assert.equal(after.board.folio.grid.sizes.budget,'large');
  const grid=after.board.folio.grid;
  delete before.board; delete after.board;
  assert.deepEqual(after,before,'Layout must not change records, notes, or money');
  await page.reload({waitUntil:'networkidle'});
  assert.deepEqual((await stored()).board.folio.grid,grid,'Layout persists as card order and size');
  // Drag the corner handle of a populated category: it snaps to the nearest
  // fixed size, neighbours close the gap, and Undo puts everything back.
  const initial=await stored(),category=initial.categories[0];
  await page.getByRole('button',{name:'More tools',exact:true}).click();
  await page.getByRole('button',{name:'Edit layout',exact:true}).click();
  const card=page.locator(`.board-card[data-board-card="${category.id}"]`);
  const original=await checkFrames('Edit layout again');
  await card.scrollIntoViewIfNeeded();
  const startSize=await card.getAttribute('data-board-size'),box=await card.boundingBox();
  const handle=await card.locator('.board-card-handle').boundingBox(),x=handle.x+handle.width/2,y=handle.y+handle.height/2;
  const smaller=startSize==='medium'||startSize==='large';
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(smaller?box.x+box.width/4:box.x+box.width*2,smaller?box.y+box.height/4:box.y+box.height,{steps:8});
  await page.mouse.up();await settled();
  assert.notEqual(await card.getAttribute('data-board-size'),startSize,'Dragging the corner snaps the card to another fixed size');
  await checkFrames('Corner resize');
  await page.getByRole('button',{name:'Undo layout',exact:true}).click();await settled();
  assert.equal(await card.getAttribute('data-board-size'),startSize,'Undo restores the size');
  assert.deepEqual((await checkFrames('Undo')).map(f=>[f.id,f.size,f.x]),original.map(f=>[f.id,f.size,f.x]),'Undo restores the original Board');
  const restored=await stored();delete restored.board;const facts=structuredClone(initial);delete facts.board;
  assert.deepEqual(restored,facts,'Resize and Undo leave all project facts intact');
  await page.getByRole('button',{name:'Finish editing layout',exact:true}).click();
  await page.locator('[data-folio-content="budget"] .folio-grid-open').click();
  await page.getByRole('button',{name:'Arrange Budget sections',exact:true}).click();
  assert.equal(await page.getByRole('combobox',{name:/^Display for /}).count(),0,'Inline stage tiles do not have a display picker');
  await page.getByRole('button',{name:'Finish editing sections',exact:true}).click();
  await page.getByRole('button',{name:'Pull out Planned from Budget',exact:true}).click();
  assert.equal(await page.locator('.folio-window').count(),1);
  await page.getByRole('button',{name:'Arrange Budget sections',exact:true}).click();
  await page.locator('.folio-window h2').click();
  const liftedDisplay=page.getByRole('combobox',{name:/^Display for /});
  assert.equal(await liftedDisplay.count(),1,'A selected pulled-out section has one display picker');
  assert.equal(await liftedDisplay.isDisabled(),false,'A pulled-out Planned section can change displays');
  const comparison=liftedDisplay.locator('option[value="comparison"]');
  assert.equal(await comparison.isDisabled(),false,'Planned estimates support Comparison without paid entries');
  await liftedDisplay.selectOption('comparison');
  await page.locator('.folio-window .signal-comparison').waitFor();
  await page.getByRole('button',{name:'Finish editing sections',exact:true}).click();
  await page.getByRole('button',{name:'Return Planned to Budget',exact:true}).click();
  assert.equal(await page.locator('.folio-window').count(),0);
  await page.getByRole('button',{name:'Back to project',exact:true}).click();
  await openProjectTool(page,'Open budget details');
  await page.getByRole('button',{name:'Budget settings',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('dialog[open]') && document.body.style.overflow!=='hidden');
  await navigate(page,'Today','Today');
  await page.getByRole('button',{name:'Back to project',exact:true}).click();

  assert.equal(await page.getByRole('combobox',{name:/^Display for /}).count(),0,'Board cards use one fixed template per size');
}

async function checkRestoreFeedback(page) {
  const before = parseLibrary(await page.evaluate(() => localStorage.getItem("ellies-book:library:v1.md")));
  const project = {...activeBudget(before), id: "ci-restored-project", name: "Restored project", sample: false};
  await navigate(page, "Your books", "Books");
  await page.getByLabel("Restore / add books", {exact: true}).setInputFiles({
    name: "project-backup.md", mimeType: "text/markdown", buffer: Buffer.from(serializeBook(project)),
  });
  await page.getByRole("heading", {name: "Your books", exact: true}).waitFor();
  await page.getByText("Backup added as new books. Your other projects are unchanged. Markdown does not include photo files.", {exact: true}).waitFor();
  const after = parseLibrary(await page.evaluate(() => localStorage.getItem("ellies-book:library:v1.md")));
  const restored = after.books.find(book => book.projects.some(project => project.name === "Restored project"));
  await page.getByRole("button", {name: `Select book: ${restored.name}`, exact: true}).click();
  assert.equal(await page.getByRole("button", {name: "Open Restored project", exact: true}).count(), 1);
  assert.deepEqual(after.example, before.example);
  assert.equal(after.books.length, before.books.length + 1);
}

async function checkSetupToastAndSpend(page) {
  const toast = page.locator(".toast").filter({ hasText: "Your project is ready. Welcome to your board." });
  const spend = page.getByRole("button", { name: "Add a spend", exact: true });
  const [s, t] = await Promise.all([spend.boundingBox(), toast.boundingBox()]);
  assert.ok(s && t, "Setup toast and Add a spend must both be visible");
  assert.ok(t.x + t.width <= s.x || s.x + s.width <= t.x || t.y + t.height <= s.y || s.y + s.height <= t.y,
    "Setup toast must not overlap Add a spend at 390px");
  await spend.tap();
  await page.getByRole("heading", { name: "Add a spend", exact: true }).waitFor();
  assert.equal(await toast.isVisible(), true);
  await page.getByRole("button", { name: "Close add a spend", exact: true }).click();
}

async function checkQuickAddSaveLabel(browser, vp) {
  const category = "Home repairs and long-term renovation reserve fund";
  const project = { ...blankBudget(), name: "Household budget", created: true };
  project.categories[1].name = category;
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Household", project });
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    reducedMotion: "reduce",
  });
  try {
    await page.addInitScript(([key, markdown]) => localStorage.setItem(key, markdown), [LIBRARY_KEY, serializeLibrary(library)]);
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add a spend", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Add a spend" });
    await sheet.getByRole("button", { name: category, exact: true }).click();
    const keypad = sheet.getByRole("group", { name: "Amount keypad" });
    for (const key of ["1", "2", "3", "4", "Decimal point", "5", "6"]) {
      await keypad.getByRole("button", { name: key, exact: true }).click();
    }
    const save = sheet.getByRole("button", { name: `Save $1,234.56 to ${category}`, exact: true });
    assert.equal(await save.isEnabled(), true);
    const labelFits = await save.evaluate(async (button) => {
      await document.fonts.ready;
      const bounds = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      const lines = Array.from(range.getClientRects());
      return lines.length > 0 && lines.every(({ left, right, top, bottom }) =>
        left >= bounds.left && right <= bounds.right && top >= bounds.top && bottom <= bounds.bottom
      );
    });
    assert.equal(labelFits, true, `Quick-add Save label must fit at ${vp.width}px`);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-quick-add.png` });
    console.log(`Passed quick-add Save label regression at ${vp.width}px`);
  } finally {
    await page.close();
  }
}

// Dismissing Quick Add must never create an entry. Re-lands the guarantee from
// the unmerged PR #50 against the phone centre + control, including backdrop
// and drag. Enter saves only from the note field (when the amount is above
// zero) or the Save button. Close, chips, and keypad keys keep native Enter.
async function checkQuickAddDismiss(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto(BASE_URL);
    await page.getByRole("button", { name: "Try sample book", exact: true }).click();
    const nav = page.getByRole("navigation", { name: "Mobile navigation", exact: true });
    const launch = nav.getByRole("button", { name: "Add a spend", exact: true });
    await launch.waitFor();
    const centred = await launch.evaluate((button) => {
      const children = [...button.parentElement.children];
      return children.indexOf(button) === Math.floor(children.length / 2);
    });
    assert.equal(centred, true, "Add a spend must be the centre control of the bottom nav");

    const readBook = async () => {
      const markdown = await page.evaluate((key) => localStorage.getItem(key), LIBRARY_KEY);
      const budget = activeBudget(parseLibrary(markdown));
      const pick = ({ id, amount, status, description, categoryId }) => ({ id, amount, status, description, categoryId });
      return {
        expenses: budget.expenses.map(pick),
        income: (budget.incomeEntries ?? []).map(pick),
        totals: totals(budget),
      };
    };
    const visibleTotals = async () => {
      const card = page.locator("[data-board-card='budget']");
      const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ").trim();
      const row = (label) => text(card.locator(".bg-row", { hasText: label }).locator(".money"));
      return {
        room: await text(card.locator(".bg-value")),
        paid: await row("Paid"),
        committed: await row("Committed"),
        planned: await row("Planned"),
        forecast: await row("Forecast"),
      };
    };
    const before = await readBook();
    const beforeTotals = await visibleTotals();
    const unchanged = async (method) => {
      assert.deepEqual(await readBook(), before, `${method} must not create an entry or change totals`);
      assert.deepEqual(await visibleTotals(), beforeTotals, `${method} must leave the board totals unchanged`);
      assert.equal(await page.locator(".quick-add-snackbar").count(), 0, `${method} must not confirm a save`);
    };
    const fill = async () => {
      await launch.click();
      const sheet = page.getByRole("dialog", { name: "Add a spend", exact: true });
      await sheet.waitFor();
      assert.equal(await sheet.getByRole("group", { name: "Stage", exact: true }).count(), 0, "Quick Add is paid-only and has no stage picker");
      assert.equal(await sheet.getByRole("group", { name: "Income stage", exact: true }).count(), 0, "Quick Add has no income stage");
      assert.equal(await sheet.getByRole("group", { name: "Record type", exact: true }).count(), 0, "Quick Add has no Spend or Income switch");
      const category = sheet.getByRole("button", { name: "Getting around", exact: true });
      await category.click();
      assert.equal(await category.getAttribute("aria-pressed"), "true");
      const keypad = sheet.getByRole("group", { name: "Amount keypad" });
      for (const key of ["8", "Decimal point", "4", "0"]) {
        await keypad.getByRole("button", { name: key, exact: true }).click();
      }
      await sheet.getByRole("button", { name: "Add note", exact: true }).click();
      const note = sheet.getByRole("textbox", { name: "Note", exact: true });
      await note.pressSequentially("Market flowers");
      const save = sheet.getByRole("button", { name: "Save $8.40 to Getting around", exact: true });
      assert.equal(await save.getAttribute("aria-disabled"), "false", "A filled sheet must be savable before it is dismissed");
      return { sheet, note, category, keypad };
    };

    {
      const { sheet } = await fill();
      await sheet.getByRole("button", { name: "Close add a spend", exact: true }).click();
      await sheet.waitFor({ state: "hidden" });
      await unchanged("Close");
    }
    {
      const { sheet } = await fill();
      const close = sheet.getByRole("button", { name: "Close add a spend", exact: true });
      await close.focus();
      await close.press("Enter");
      await sheet.waitFor({ state: "hidden" });
      await unchanged("Close + Enter");
    }
    {
      const { sheet } = await fill();
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      await unchanged("Escape");
    }
    {
      const { sheet } = await fill();
      const box = await sheet.boundingBox();
      assert.ok(box && box.y >= 24, "The phone sheet must leave a backdrop above it");
      await page.mouse.click(box.x + box.width / 2, box.y - 12);
      await sheet.waitFor({ state: "hidden" });
      await unchanged("Backdrop");
    }
    {
      const { sheet } = await fill();
      const handle = sheet.getByRole("button", { name: "Drag down to close", exact: true });
      const box = await handle.boundingBox();
      assert.ok(box, "Drag down to close must be visible");
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, Math.min(y + 180, 820), { steps: 20 });
      await page.mouse.up();
      await sheet.waitFor({ state: "hidden" });
      await unchanged("Drag down");
    }
    {
      const { sheet, category } = await fill();
      await category.press("Enter");
      assert.equal(await sheet.isVisible(), true, "Enter on a category chip must leave the sheet open");
      assert.equal(await category.getAttribute("aria-pressed"), "true");
      await unchanged("Enter on a category chip");
      await sheet.getByRole("button", { name: "Close add a spend", exact: true }).click();
      await sheet.waitFor({ state: "hidden" });
    }
    {
      const { sheet, keypad } = await fill();
      const key = keypad.getByRole("button", { name: "1", exact: true });
      await key.press("Enter");
      assert.equal(await sheet.isVisible(), true, "Enter on a keypad key must leave the sheet open");
      await unchanged("Enter on a keypad key");
      await sheet.getByRole("button", { name: "Close add a spend", exact: true }).click();
      await sheet.waitFor({ state: "hidden" });
    }
    {
      const { sheet, note } = await fill();
      await note.press("Enter");
      await sheet.waitFor({ state: "hidden" });
      await page.locator(".quick-add-snackbar").getByRole("button", { name: "Undo", exact: true }).waitFor();
      assert.match(await page.locator(".quick-add-snackbar p").innerText(), /^Left to spend /, "Quick Add snackbar must show Left to spend");
      const after = await readBook();
      const added = after.expenses.filter((entry) => !before.expenses.some((original) => original.id === entry.id));
      assert.equal(added.length, 1, "Enter in the note field must save exactly one entry");
      assert.equal(added[0].amount, 8.4);
      assert.equal(added[0].status, "paid");
      assert.equal(added[0].description, "Market flowers");
      assert.equal(added[0].categoryId, "category-2");
      assert.notEqual(after.totals.left, before.totals.left, "Saving must change Left to spend");
      assert.notDeepEqual(await visibleTotals(), beforeTotals, "Saving must change the board totals");
      assert.deepEqual(after.income, before.income);
    }
    console.log("Passed quick-add dismiss regression");
  } finally {
    await context.close();
  }
}

async function checkStarterSetup(browser, starter) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const click = async (name) => {
      const target = page.getByRole("button", { name, exact: true });
      if ((name === "Capture" || name === "Edit layout" || name === "To check") && !(await target.isVisible())) {
        await page.getByRole("button", { name: "More tools", exact: true }).click();
      }
      await page.getByRole("button", { name, exact: true }).click();
    };
    const next = () => click("Continue →");
    const openCategories = async () => { await next(); await next(); };
    const backToBook = async () => { await click("Back"); await click("Back"); };
    const category = page.getByLabel("Category 1", { exact: true });
    const allocation = page.getByLabel("Allocation ($)", { exact: true }).first();
    await page.goto(BASE_URL);
    await page.getByLabel("Monthly budget", { exact: true }).fill("500");
    await page.getByRole("button", { name: "Open my board", exact: true }).click();
    await page.getByText("Your project is ready. Welcome to your board.", { exact: true }).waitFor();
    await navigate(page, "Your books", "Books");
    await click("+ New book");
    await page.getByLabel("Book name", { exact: true }).fill("Starter regression");
    await click(starter);
    await next();
    await page.getByLabel("Project budget ($)", { exact: true }).fill("1200");
    await next();
    await category.fill("Edited category");
    await allocation.fill("19");
    await backToBook();
    await click("Household");
    await openCategories();
    assert.equal(await category.inputValue(), "Home & bills");
    assert.equal(await allocation.inputValue(), "");
    await backToBook();
    await click(starter);
    await openCategories();
    assert.equal(await category.inputValue(), "Edited category");
    assert.equal(await allocation.inputValue(), "19");
    await click("Open my board");
    await page.getByText("Your project is ready. Welcome to your board.", { exact: true }).waitFor();
    await checkSetupToastAndSpend(page);
    await page.reload();
    const library = parseLibrary(await page.evaluate(() => localStorage.getItem("ellies-book:library:v1.md")));
    assert.equal(library.profile.plan ?? "Free", "Free");
    assert.equal(activeBudget(library).profile, starter);
    assert.equal(activeBudget(library).categories[0].name, "Edited category");
    assert.equal(activeBudget(library).categories[0].amount, 19);
    if (starter === "Team") {
      await page.locator('[data-folio-content="category-0"] .folio-grid-open').click();
      await click("Category details");
      const detail = page.getByRole("dialog");
      await detail.getByText("Owner: Not assigned · GL code: Not assigned", { exact: true }).waitFor();
      await detail.getByRole("button", { name: "Close", exact: true }).click();
      await click("Back to project");
    }
    await click("Capture");
    await page.getByRole("button", { name: /^Statement file/ }).click();
    await page.getByText(new RegExp(`^${starter} · Starter regression / General · `)).waitFor();
    console.log(`Passed starter draft and saved profile regression for ${starter}`);
  } finally {
    await context.close();
  }
}

async function checkTopbarNavigation(browser) {
  const project = { ...blankBudget(), name: "Household repairs and long-term renovation reserve", created: true };
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Household", project });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    await page.addInitScript(([key, markdown]) => localStorage.setItem(key, markdown), [LIBRARY_KEY, serializeLibrary(library)]);
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    for (const width of [1024, 1025, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const nav = await visibleNavigation(page);
      let board;
      for (const tab of ["Today", "Plan", "Insights"]) {
        const button = nav.getByRole("button", { name: tab, exact: true });
        await button.click();
        await button.and(nav.locator('[aria-current="page"]')).waitFor();
        const geometry = await page.locator(".product-topbar").evaluate(bar => {
          const rect = el => {
            const { left, right } = el.getBoundingClientRect();
            return { left, right };
          };
          const nav = bar.querySelector("nav");
          return {
            bar: rect(bar),
            brand: rect(bar.querySelector(".brand")),
            project: bar.querySelector(".project-switch-trigger") ? rect(bar.querySelector(".project-switch-trigger")) : null,
            avatar: rect(bar.querySelector(".account-avatar")),
            nav: nav.checkVisibility() ? rect(nav) : null,
            buttons: [...nav.children].filter(el => el.checkVisibility()).map(rect),
          };
        });
        const { bar, brand, project, avatar, nav: center, buttons } = geometry;
        assert.ok(project, `${tab} must have a project switcher in the top bar`);
        assert.ok(brand.left >= bar.left && avatar.right <= bar.right);
        if (project) assert.ok(brand.right <= project.left);
        assert.ok((project ?? brand).right <= (center ?? avatar).left);
        assert.equal(!!center, width > 1024);
        if (center) {
          assert.ok(center.right <= avatar.left);
          assert.ok(Math.abs((center.left + center.right - bar.left - bar.right) / 2) < 1);
          if (tab === "Today") board = buttons;
          else assert.deepEqual(buttons, board, `${width}px: ${tab} must keep each desktop nav control in place`);
        }
        if (tab === "Today" || tab === "Plan") await page.locator(".product-topbar").screenshot({path: `${OUT_DIR}/topbar-${width}-${tab.toLowerCase()}.png`});
      }
      console.log(`Passed top bar overlap and ${width > 1024 ? "desktop nav position" : "bottom nav breakpoint"} checks at ${width}px${board ? ` (Plan x=${board[1].left}px on all three tabs)` : ""}`);
    }
  } finally {
    await page.close();
  }
}

// The open example Board used to crash with React error #185 (maximum update
// depth) while the window moved from a desktop width to a phone width.
// Step through that resize, then swap a phone portrait and landscape.
async function checkBoardResize(browser) {
  const widths = [];
  for (let width = 1440; width >= 390; width -= 50) widths.push(width);
  if (widths.at(-1) !== 390) widths.push(390);
  for (const edge of [1100, 1040, 1039, 1024, 768, 641, 640, 639]) {
    if (!widths.includes(edge)) widths.push(edge);
  }
  widths.sort((a, b) => b - a);
  const frame = (width) => ({ width, height: width <= 500 ? 844 : 900 });
  const steps = [
    ...widths.map((width) => ({ label: `down-${width}`, ...frame(width) })),
    ...[...widths].reverse().map((width) => ({ label: `up-${width}`, ...frame(width) })),
    { label: "portrait-390x844", width: 390, height: 844 },
    { label: "landscape-844x390", width: 844, height: 390 },
    { label: "portrait-again-390x844", width: 390, height: 844 },
    { label: "desktop-again-1440x900", width: 1440, height: 900 },
  ];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
    console.log(`Board resize pageerror: ${error}`);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error" && msg.type() !== "warning") return;
    consoleErrors.push(`${msg.type()}: ${msg.text()}`);
    console.log(`Board resize console ${msg.type()}: ${msg.text()}`);
  });
  try {
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Try sample book", exact: true }).click();
    await navigate(page, "Today", "Today");
    await page.locator(".board-grid").waitFor();
    const started = await page.evaluate(() => document.querySelectorAll(".board-card").length);
    console.log(`Board resize ready at 1440: cards=${started} pageerrors=${pageErrors.length} console=${consoleErrors.length}`);
    assert.ok(started > 0, "The example Board must be open before the resize sweep");
    for (const step of steps) {
      await page.setViewportSize({ width: step.width, height: step.height });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const live = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        cards: document.querySelectorAll(".board-card").length,
        columns: document.querySelector(".board-grid")?.getAttribute("data-board-columns") ?? "",
        crashed: /couldn.?t load|maximum update depth/i.test(document.body?.innerText ?? ""),
      }));
      console.log(`Board resize ${step.label}: inner=${live.innerWidth} cols=${live.columns} cards=${live.cards} pageerrors=${pageErrors.length} console=${consoleErrors.length}`);
      assert.equal(live.crashed, false, `Board crashed at ${step.width}x${step.height}`);
      assert.ok(live.cards > 0, `Board cards disappeared at ${step.width}x${step.height}`);
    }
    assert.deepEqual(pageErrors, [], "Board resize raised a page error");
    assert.deepEqual(consoleErrors, [], "Board resize logged a console error");
    console.log(`Board resize sweep passed: ${steps.length} steps, 1440→390→1440 and 390×844↔844×390, no console or page errors`);
  } finally {
    await context.close();
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await waitForServer(BASE_URL);

  const browser = await chromium.launch();
  try {
    await checkBoardResize(browser);
    await checkQuickAddDismiss(browser);
    await checkTopbarNavigation(browser);
    for (const vp of VIEWPORTS.filter(({ width }) => width === 390 || width === 1440)) {
      await checkQuickAddSaveLabel(browser, vp);
    }
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await checkSkipLink(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      const outPath = `${OUT_DIR}/${vp.label}.png`;
      await page.screenshot({ path: outPath, fullPage: true });
      console.log(`Captured ${vp.label} (${vp.width}px) -> ${outPath}`);
      await checkCategoryEdit(page);
      await navigate(page, "Today", "Today");
      await checkBoardLayout(page);
      assert.equal(await page.locator(".bg-label").first().innerText(), "Left to spend", `Today Budget card must show Left to spend at ${vp.width}px`);
      // Card neighbours FLIP for 280ms after a layout change. Measure only after
      // those transforms settle, or adjacent cards look overlapped.
      await page.waitForFunction(() => [...document.querySelectorAll(".board-card")].every(el => {
        const transform = getComputedStyle(el).transform;
        return transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)";
      }));
      const cardBoxes = await page.locator(".board-card").evaluateAll(nodes => nodes.map(el => {
        const r = el.getBoundingClientRect();
        const title = el.querySelector("h2")?.getBoundingClientRect();
        return { id: el.dataset.boardCard, x: r.x, y: r.y, w: r.width, h: r.height, title };
      }));
      for (const a of cardBoxes) for (const b of cardBoxes) if (a.id < b.id) {
        assert.ok(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1, `${vp.width}px: ${a.id} and ${b.id} cards overlap`);
      }
      for (const card of cardBoxes) if (card.title) {
        assert.ok(card.title.left >= card.x - 1 && card.title.right <= card.x + card.w + 1, `${vp.width}px: ${card.id} title stays inside its card`);
      }
      await page.locator(".today-recent-spends").waitFor();
      await page.screenshot({ path: `${OUT_DIR}/${vp.label}-today.png`, fullPage: true });
      await checkNoteModes(page);
      await checkEntriesTimeline(page, vp);
      await checkReportAndAudit(page);
      await navigate(page, "Today", "Today");
      await checkRemovedCategory(page, vp);
      await checkRestoreFeedback(page);
      console.log(`Passed keyboard, category-edit, note-mode and removed-category regressions at ${vp.width}px`);
      await context.close();
    }
    for (const starter of ["Just me", "Team"]) await checkStarterSetup(browser, starter);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
