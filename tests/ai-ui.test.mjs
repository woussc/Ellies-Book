import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Ask AI leads with a friendly summary and keeps the exact copy collapsed", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  for (const text of ["Ask AI", "Connect your own AI", "Save connection", "Connection key", "Connection key again", "Your question", "A read-only copy of your book. Nothing is sent to us.", "What gets shared", "Budget totals", "Project notes", "Project notes (none added yet)", "Try asking", "Where am I overspending?", "What’s left for the rest of the month?", "Write a short update for my partner.", "Share to AI app", "Copy for AI", "Download AI copy", "Only share with an app you trust.", "See exactly what’s shared"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /book\.categories\.length/);
  assert.match(sheet, /book\.expenses\.length/);
  assert.match(sheet, /book\.notes\.trim\(\)/);
  assert.match(sheet, /book\.expenses\.filter\(entry => entry\.notes\)\.length/);
  assert.match(sheet, /\{entryNotes\} entry/);
  assert.match(sheet, /<details className="ai-exact-copy">/);
  assert.ok(sheet.indexOf("What gets shared") < sheet.indexOf("Try asking"));
  assert.ok(sheet.indexOf("Try asking") < sheet.indexOf('<div className="ai-sheet-actions">'));
  assert.ok(sheet.indexOf('<div className="ai-sheet-actions">') < sheet.indexOf('<details className="ai-exact-copy">'));
  assert.match(sheet, /<dialog[^>]+aria-labelledby="ask-ai-title"/);
  assert.match(sheet, /<textarea[^>]+readOnly value=\{pack\}/);
  assert.match(sheet, /role="status"/);
  assert.match(sheet, /saveProviderSecret\(selected\.id, renewedKey\)/);
  assert.match(sheet, /askProvider\(selected, question, pack, renewedKey\)/);
  assert.match(app, /setAiPack\(buildAiReadyPack\(budget\)\)/);
  assert.doesNotMatch(sheet, /MCP|JSON|canonical|schema|headroom|DAG|API/);
});

test("controlled provider inputs capture values before deferred state updates", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
  assert.equal(sheet.match(/setProviderDraft\(\(draft\)[^\n]*currentTarget/u), null, "provider input handlers must copy event.currentTarget.value before the state updater");
});

test("saved provider connection rows keep radio controls compact and names horizontal", () => {
  const sheet = readFileSync(new URL("../app/book/ask-ai-sheet.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(sheet, /<span className="ai-connection-copy"><strong>\{connection\.name\}<\/strong><small>\{connection\.model\}<\/small><\/span>/);
  assert.match(css, /\.ai-connect \.ai-connection input\[type="radio"\][^}]*flex:\s*0 0 20px[^}]*width:\s*20px[^}]*min-height:\s*20px/, "provider form input styles must not stretch saved-connection radios across the row");
  assert.match(css, /\.ai-connection-copy[^}]*flex:\s*1[^}]*width:\s*100%/, "connection copy must receive the remaining row width");
});
