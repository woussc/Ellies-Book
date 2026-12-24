import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Connect combines provider keys and local MCP and keeps the exact copy collapsed", () => {
  const sheet = readFileSync(new URL("../app/book/connect-page.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  for (const text of ["Connect", "Local MCP", "It cannot approve drafts or settle bills", "Read and propose", "Include private notes", "Off by default", "This iPhone only", "Devices on this network", "Start MCP connector", "Copy connection details", "While Fenu is open, plus a short iOS-granted app-switching window", "What leaves this device", "No hosted MCP endpoint", "Share to AI app", "Copy for AI", "Download AI copy", "Only share with an app you trust.", "See exactly what’s shared"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /startNativeMcpConnector\(scope === "network", access === "propose", includeNotes\)/);
  assert.match(sheet, /stopNativeMcpConnector\(\)/);
  assert.match(sheet, /Authorization: `Bearer \$\{status\.token\}`/);
  assert.match(sheet, /book\.expenses\.filter\(entry => entry\.notes\)\.length/);
  assert.match(sheet, /\{entryNotes\} entry/);
  assert.match(sheet, /<details className="ai-exact-copy">/);
  assert.ok(sheet.indexOf("What leaves this device") < sheet.indexOf("Local MCP"));
  assert.ok(sheet.indexOf("Local MCP") < sheet.indexOf('<div className="ai-sheet-actions">'));
  assert.ok(sheet.indexOf('<div className="ai-sheet-actions">') < sheet.indexOf('<details className="ai-exact-copy">'));
  assert.match(sheet, /<AgentInputSheet budget=\{book\} configureOnly/);
  assert.match(sheet, /<textarea[^>]+readOnly value=\{pack\}/);
  assert.match(sheet, /role="status"/);
  assert.match(app, /<ConnectPage pack=\{buildAiReadyPack\(budget\)\}/);
  assert.match(sheet, /<AskYourAi budget=\{book\}/);
  assert.doesNotMatch(sheet, /aiProviderPresets|askProvider|saveProviderConnection|Connection key|Your question/);
});

test("Today and Connect expose one-tap Ask your AI without crowding category cards", () => {
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const board = readFileSync(new URL("../app/book/folio-board.tsx", import.meta.url), "utf8");
  const garden = readFileSync(new URL("../app/book/project-garden.tsx", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../app/book/ask-your-ai.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/book/ask-your-ai.css", import.meta.url), "utf8");
  assert.match(app, /askYourAi=\{<AskYourAi compact budget=\{budget\} onNotify=\{notify\}\/>\}/);
  assert.match(garden, /askYourAi=\{askYourAi\}/);
  assert.match(board, /<BoardHero budget=\{budget\} askYourAi=\{askYourAi\}\/>/);
  assert.match(board, /check-in-canvas/);
  for (const text of ["Ask your AI", "Share snapshot", "Preview", "Snapshot ready to paste into your AI", "Shared snapshot", "Nothing is sent until you pick an app"]) assert.ok(ui.includes(text), text);
  assert.match(ui, /compact/);
  assert.match(ui, /setPreviewOpen\(true\)/);
  assert.doesNotMatch(ui, /board-hero-preview/);
  assert.match(ui, /shareAiSnapshot/);
  assert.match(ui, /buildAiSnapshot/);
  assert.doesNotMatch(ui, /Room left/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /grid-column:\s*1 \/ -1/);
});

test("MCP scope radios remain compact and expose accessible names", () => {
  const sheet = readFileSync(new URL("../app/book/connect-page.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(sheet, /htmlFor="mcp-scope-device"/);
  assert.match(sheet, /htmlFor="mcp-scope-network"/);
  assert.match(sheet, /htmlFor="mcp-access-propose"/);
  assert.match(css, /\.ai-scope-choice input\[type="radio"\][^}]*flex:\s*0 0 20px[^}]*width:\s*20px[^}]*min-height:\s*20px/, "connector scope radios must not stretch across the row");
  assert.match(css, /\.ai-scope-choice label[^}]*flex:\s*1/, "connector scope copy must receive the remaining row width");
});

test("agentic input exposes provider setup, exact context, detailed review and explicit apply boundaries", () => {
  const sheet = readFileSync(new URL("../app/book/agent-input-sheet.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const setup = readFileSync(new URL("../app/book/library-pages.tsx", import.meta.url), "utf8");
  const providerStore = readFileSync(new URL("../app/book/ai-provider-profiles.ts", import.meta.url), "utf8");
  for (const text of ["Create with AI", "Connected provider", "Connector proposals", "External MCP agents can store proposals here only", "Provider key", "Context scope", "See exactly what will be sent", "Generate proposal", "Proposal review", "Approve proposal", "Apply proposal", "Reject proposal", "AI cannot write, delete, mark paid or mark received directly", "Nothing was saved", "Token use"]) assert.ok(sheet.includes(text), text);
  for (const text of ["operationDetails", "Before", "After", "Receipt confidence", "agent-operation-details"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /applyApprovedAgentProposal\(budget, generated\.proposal\)/);
  assert.match(sheet, /reviewAgentProposal\(generated\.proposal, "approved"/);
  assert.match(providerStore, /sessionStorage\.setItem/);
  assert.match(providerStore, /saveNativeSecret/);
  assert.doesNotMatch(sheet, /applyApprovedAgentProposal\(budget, generated\.proposal\)[\s\S]{0,120}reviewAgentProposal/, "apply must not precede explicit approval");
  assert.match(readFileSync(new URL("../app/book/account-pages.tsx", import.meta.url), "utf8"), />Connect</);
  assert.ok(setup.includes("Generate board with AI"));
  assert.match(app, /className="outline-button plan-income-assist"[^\n]*>AI assist/);
  assert.match(app, /<AgentInputSheet budget=\{budget\}/);
});
