import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Ask AI leads with the open MCP connector and keeps the exact copy collapsed", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  for (const text of ["Ask AI", "Open MCP connector", "Model Context Protocol", "Financial record access is read-only", "optional proposal access can create review drafts only", "never exposes a write or apply tool", "Read and propose", "Include private notes", "Off by default", "This iPhone only", "Devices on this network", "Start MCP connector", "Copy connection details", "While Fenu is open, plus a short iOS-granted app-switching window", "What AI can read", "Budget totals", "Project notes", "Project notes (none added yet)", "Try asking through your AI app", "Where am I overspending?", "What’s left for the rest of the month?", "Write a short update for my partner.", "Share to AI app", "Copy for AI", "Download AI copy", "Only share with an app you trust.", "See exactly what’s shared"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /startNativeMcpConnector\(scope === "network", access === "propose", includeNotes\)/);
  assert.match(sheet, /stopNativeMcpConnector\(\)/);
  assert.match(sheet, /Authorization: `Bearer \$\{status\.token\}`/);
  assert.match(sheet, /book\.categories\.length/);
  assert.match(sheet, /book\.expenses\.length/);
  assert.match(sheet, /book\.notes\.trim\(\)/);
  assert.match(sheet, /book\.expenses\.filter\(entry => entry\.notes\)\.length/);
  assert.match(sheet, /\{entryNotes\} entry/);
  assert.match(sheet, /<details className="ai-exact-copy">/);
  assert.ok(sheet.indexOf("What AI can read") < sheet.indexOf("Open MCP connector"));
  assert.ok(sheet.indexOf("Open MCP connector") < sheet.indexOf('<div className="ai-sheet-actions">'));
  assert.ok(sheet.indexOf('<div className="ai-sheet-actions">') < sheet.indexOf('<details className="ai-exact-copy">'));
  assert.match(sheet, /<dialog[^>]+aria-labelledby="ask-ai-title"/);
  assert.match(sheet, /<textarea[^>]+readOnly value=\{pack\}/);
  assert.match(sheet, /role="status"/);
  assert.match(app, /setAiPack\(buildAiReadyPack\(budget\)\)/);
  assert.doesNotMatch(sheet, /aiProviderPresets|askProvider|saveProviderConnection|Connection key|Your question/);
});

test("MCP scope radios remain compact and expose accessible names", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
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
  const board = readFileSync(new URL("../app/book/folio-board.tsx", import.meta.url), "utf8");
  const setup = readFileSync(new URL("../app/book/library-pages.tsx", import.meta.url), "utf8");
  const income = readFileSync(new URL("../app/book/income-page.tsx", import.meta.url), "utf8");
  const providerStore = readFileSync(new URL("../app/book/ai-provider-profiles.ts", import.meta.url), "utf8");
  for (const text of ["Create with AI", "Connected provider", "Connector proposals", "External MCP agents can store proposals here only", "Provider key", "Context scope", "See exactly what will be sent", "Generate proposal", "Proposal review", "Approve proposal", "Apply proposal", "Reject proposal", "AI cannot write, delete, mark paid or mark received directly", "Nothing was saved", "Token use"]) assert.ok(sheet.includes(text), text);
  for (const text of ["operationDetails", "Before", "After", "Receipt confidence", "agent-operation-details"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /applyApprovedAgentProposal\(budget, generated\.proposal\)/);
  assert.match(sheet, /reviewAgentProposal\(generated\.proposal, "approved"/);
  assert.match(providerStore, /sessionStorage\.setItem/);
  assert.match(providerStore, /saveNativeSecret/);
  assert.doesNotMatch(sheet, /applyApprovedAgentProposal\(budget, generated\.proposal\)[\s\S]{0,120}reviewAgentProposal/, "apply must not precede explicit approval");
  assert.ok(board.includes("Create with AI"));
  assert.ok(setup.includes("Generate board with AI"));
  assert.ok(income.includes("AI assist"));
  assert.match(app, /<AgentInputSheet budget=\{budget\}/);
});
