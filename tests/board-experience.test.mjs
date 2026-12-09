import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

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
  const board = read("app/book/folio-board.tsx");
  const css = read("app/book/folio-board.css");
  const objects = read("app/book/signal-objects.tsx");
  assert.match(board, /folio-density-extra/);
  assert.match(board, /folio-density-meter/);
  assert.match(board, /stageRatio\*100/);
  assert.match(css, /@container \(width > 240px\)/);
  assert.match(css, /@container \(width > 330px\)/);
  assert.match(css, /@container \(width < 190px\)/);
  assert.match(objects, /widthPreviewLimit=width>=520\?4:width>=320\?3:2/);
  assert.match(objects, /height>=420\?1:0/);
  assert.match(objects, /display!=='values'&&entries\.length>0&&height>=360/);
  assert.match(objects, /width<180/);
});

test("AI connector is prominent on the board and uses read-only local context", () => {
  const board = read("app/book/folio-board.tsx");
  const garden = read("app/book/project-garden.tsx");
  const css = read("app/book/folio-board.css");
  for (const text of ["folio-ai-dock", "AI connector", "Open connector", "Suggested AI prompts", "read-only", "nativeMcpStatus", "copyAiPrompt"]) assert.ok(board.includes(text), text);
  assert.match(board, /<button className="outline-button folio-ai-trigger"/);
  assert.match(garden, /onAskAi=\{onAskAi\}/);
  assert.match(css, /\.folio-ai-dock[\s\S]*position:fixed/);
  assert.match(css, /@media\(max-width:640px\)[\s\S]*\.folio-ai-dock/);
});

test("widget actions deep-link to board and AI while refresh stays non-mutating", () => {
  const widgets = read("ios/App/FenuWidgets/FenuWidgets.swift");
  const app = read("app/book/budget-app.tsx");
  const board = read("app/book/folio-board.tsx");
  for (const text of ["RefreshFenuWidgetsIntent", "reloadTimelines", "FenuWidgetActions", "fenu://ask-ai", "Open", "Ask AI", "Refresh"]) assert.ok(widgets.includes(text), text);
  assert.match(app, /parsed\.protocol !== "fenu:"/);
  assert.match(app, /parsed\.host === "ask-ai"/);
  assert.match(app, /fenu:open-ai/);
  assert.match(app, /fenu:open-board/);
  assert.ok(board.includes("lastIndexOf(marker)"));
  assert.ok(board.includes("parent.startsWith('category:')"));
  assert.match(board, /setActive\(a=>\(\{\.\.\.a,\[ownerId\]:section\}\)\)/);
  assert.doesNotMatch(widgets, /mark.*paid|update.*expense|mutat/i);
});
