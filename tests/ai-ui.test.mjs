import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Ask AI leads with the open MCP connector and keeps the exact copy collapsed", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  for (const text of ["Ask AI", "Open MCP connector", "Model Context Protocol", "read-only tools and resources", "does not expose a write tool", "This iPhone only", "Devices on this network", "Start MCP connector", "Copy connection details", "While Fenu is open, plus a short iOS-granted app-switching window", "What AI can read", "Budget totals", "Project notes", "Project notes (none added yet)", "Try asking through your AI app", "Where am I overspending?", "What’s left for the rest of the month?", "Write a short update for my partner.", "Share to AI app", "Copy for AI", "Download AI copy", "Only share with an app you trust.", "See exactly what’s shared"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /startNativeMcpConnector\(scope === "network"\)/);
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
  assert.match(css, /\.ai-scope-choice input\[type="radio"\][^}]*flex:\s*0 0 20px[^}]*width:\s*20px[^}]*min-height:\s*20px/, "connector scope radios must not stretch across the row");
  assert.match(css, /\.ai-scope-choice label[^}]*flex:\s*1/, "connector scope copy must receive the remaining row width");
});
