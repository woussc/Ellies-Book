import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sectionLabel } from "../app/book/folio-model.mjs";
import { quickAddBalance } from "../app/book/quick-add-model.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Today Left to spend stays glanceable without becoming a Board card", () => {
  const today = read("app/book/tabcheck-today.tsx");
  const heading = read("app/book/board-heading.tsx");
  const app = read("app/book/budget-app.tsx");
  assert.match(today, /data-testid="board-hero"/);
  assert.match(today, /aria-label="Left to spend"/);
  assert.match(today, /board-hero-value/);
  assert.doesNotMatch(today, /data-board-card|data-folio-content|data-source-id/);
  assert.match(today, /Left to spend/);
  assert.match(today, /role="img"/);
  assert.match(today, /s\.daysLeft === 1 \? "day" : "days"/);
  assert.match(app, /<TabCheckToday/);
  assert.match(app, />Capture</);
  assert.match(app, /To check/);
  assert.match(heading, /board-heading-compact/);
  assert.match(heading, /Today · \{shortPeriod\}/);
  assert.doesNotMatch(heading, /board-capture-actions/);
});

test("Board and Quick Add snackbar show the Left to spend label", () => {
  assert.equal(sectionLabel("left"), "Left to spend");
  assert.equal(quickAddBalance(3208.5).label, "Left to spend");
  assert.equal(quickAddBalance(3208.5).text, "Left to spend $3,208.50");
  const cards = read("app/book/board-cards.tsx");
  const provenance = read("app/book/board-provenance.tsx");
  assert.match(cards, /label:over\?'Over by':'Left to spend'/);
  assert.match(cards, /label:overage>0\?'Over by':'Left to spend'/);
  assert.match(provenance, /over \? "Over by" : "Left to spend"/);
  assert.doesNotMatch(cards, /Room left/);
  assert.doesNotMatch(provenance, /Room left/);
});

test("board cards expose accessible quick-look overlays without changing money", () => {
  const objects = read("app/book/signal-objects.tsx");
  const css = read("app/book/signal-objects.css");
  for (const text of ["SignalQuickLook", "Quick look", "createPortal", "role=\"dialog\"", "aria-expanded", "Escape", "Open card", "board stays visible", "onEntry"]) assert.ok(objects.includes(text), text);
  assert.match(css, /\.signal-hover-peek/);
  assert.match(css, /@media \(hover:hover\) and \(pointer:fine\)/);
  assert.match(css, /@media \(max-width:640px\)[\s\S]*\.signal-quicklook-panel[\s\S]*position:fixed/);
  assert.match(objects, /entries=project\?budget\.expenses/);
  assert.doesNotMatch(objects, /setBudget|changeFolio/);
});

test("resizing cards unlocks density tiers instead of only stretching whitespace", () => {
  const css = read("app/book/folio-board.css");
  const objects = read("app/book/signal-objects.tsx");
  const canvas = read("app/book/folio-canvas.tsx");
  assert.match(canvas, /data-density-optional/);
  assert.match(canvas, /signal-quicklook-panel/);
  assert.match(canvas, /renderedHeight/);
  assert.match(css, /@container \(width > 240px\)/);
  assert.match(css, /@container \(width > 330px\)/);
  assert.match(css, /@container \(width < 190px\)/);
  assert.match(objects, /widthPreviewLimit=width>=520\?4:width>=320\?3:2/);
  assert.match(objects, /baseHeight>0\?Math\.max\(0,height-baseHeight\):0/);
  assert.match(objects, /availableHeight>=76\?1:0/);
  assert.match(objects, /availableHeight>=204\?3:availableHeight>=140\?2:availableHeight>=76\?1:0/);
  assert.match(objects, /display!=='values'&&entries\.length>0&&densityRowCount>0/);
  assert.match(objects, /data-density-optional/);
  assert.match(objects, /setInterval/);
  assert.match(objects, /width<160/);
});


test("folio measurement is bounded and input-driven so resize cannot feedback-loop", () => {
  const canvas = read("app/book/folio-canvas.tsx");
  assert.match(canvas, /sameMeasurements/);
  assert.match(canvas, /Math\.ceil\(intrinsicContentHeight/);
  assert.match(canvas, /frame<2/);
  assert.match(canvas, /document\.fonts\.addEventListener\('loadingdone',measure\)/);
  assert.doesNotMatch(canvas, /new ResizeObserver\(measure\)/);
});

test("Connect leaves the Board canvas and stays reachable from Settings", () => {
  const today = read("app/book/tabcheck-today.tsx");
  const garden = read("app/book/project-garden.tsx");
  const profile = read("app/book/account-pages.tsx");
  assert.doesNotMatch(today, /folio-ai-dock|nativeMcpStatus|copyAiPrompt/);
  assert.doesNotMatch(today, /onClick=\{onConnect\}>Connect/);
  assert.match(profile, /onConnect/);
  assert.match(profile, />AI services</);
  assert.match(profile, />Legend</);
  assert.match(garden, /StageLegend/);
});

test("widget actions deep-link to board and AI while refresh stays non-mutating", () => {
  const widgets = read("ios/App/FenuWidgets/FenuWidgets.swift");
  const plugin = read("ios/App/App/FenuNativePlugin.swift");
  const app = read("app/book/budget-app.tsx");
  const model = read("app/book/tabcheck-today-model.mjs");
  assert.doesNotMatch(widgets, /RefreshFenuWidgetsIntent|FenuWidgetActions|FenuHomeWidget|FenuBlockWidget/);
  assert.match(plugin, /reloadTimelines/);
  assert.match(widgets, /fenu:\/\/capture/);
  assert.match(widgets, /fenu:\/\/to-check/);
  assert.match(widgets, /fenu:\/\/today\?view=cards/);
  assert.match(app, /parsed\.protocol !== "fenu:"/);
  assert.match(app, /parsed\.host === "ask-ai"/);
  assert.match(app, /fenu:open-ai/);
  assert.match(app, /fenu:open-board/);
  assert.match(app, /parseTodayDeepLink/);
  assert.match(model, /host === "today"/);
  assert.match(model, /url\.protocol !== "fenu:" && url\.protocol !== "tabcheck:"/);
  assert.doesNotMatch(widgets, /mark.*paid|update.*expense|mutat/i);
});

test("a widget opens the Board when a check-in destination is covering it", () => {
  const app = read("app/book/budget-app.tsx");
  const listener = app.slice(app.indexOf("function openBoard(event"), app.indexOf('window.addEventListener("fenu:open-board"'));
  assert.match(listener, /if \(page === "home" && !checkInView\)/);
  assert.match(listener, /goRef\.current\("home"\);\s*forward\(\);/);
  assert.match(app, /}, \[page, editingId, checkInView\]\);/);
  assert.match(app, /function go\([^\n]+\n\s*setCapture\(null\);\s*(?:setBreakdown\(null\);\s*)?setCheckInView\(null\);/);
});

test("check-in bill details select Entries and check-in destinations theme the app shell", () => {
  const app = read("app/book/budget-app.tsx");
  const css = read("app/book/check-ins.css");
  assert.match(app, /checkInDestination = page === "home" && checkInView/);
  assert.match(app, /const bottomTab: "today" \| "plan" \| null = /);
  assert.match(app, /checkInDestination \|\| \(activeCapture === "queue" && queue\.monthClose\?\.length\) \? " check-in-page"/);
  assert.match(css, /\.app-shell\.check-in-page\{background:#f6f4ed\}/);
});


test("the Board's project switcher exposes export choices and empty timeline dates stay non-interactive", () => {
  const switcher = read("app/book/project-switcher.tsx");
  const app = read("app/book/budget-app.tsx");
  const timeline = read("app/book/spending-timeline.tsx");
  assert.match(switcher, /onClick=\{\(\) => setExporting\(true\)\}>Export/);
  assert.match(switcher, /exportChoice\(onShare\)\}>Share report/);
  assert.match(switcher, /exportChoice\(onFinance\)\}>Finance CSV/);
  assert.match(switcher, /exportChoice\(onExport\)\}><span>Markdown backup/);
  assert.match(app, /onExport=\{markdownBackupAll\}/);
  assert.match(app, /markdownBackupAll = async \(\) => \{/);
  assert.match(app, /download\(serializeLibrary\(library\), 'fenu-library\.md'\)/);
  assert.match(timeline, /if \(!day\.count\) return <span/);
  assert.match(timeline, /timeline-empty-day/);
  assert.doesNotMatch(timeline, /!day\.count[\s\S]{0,160}<button type="button"/);
});
