import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("AI services offers Gemini, Grok and Muse and keeps the exact copy collapsed", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  for (const text of ["AI services", "Add AI service", "Gemini", "Grok", "Muse", "Connected", "Test connection", "Remove", "Use as default", "What leaves this device", "Share to AI app", "Copy for AI", "Download AI copy", "Only share with an app you trust.", "See exactly what’s shared", "Sign in with OpenRouter", "https://api.x.ai/v1", "Remember on this browser"]) assert.ok(sheet.includes(text), text);
  assert.match(sheet, /GOOGLE_SIGNIN_ENABLED/);
  assert.match(sheet, /showGoogle/);
  assert.doesNotMatch(sheet, /stores the returned key on this device/);
  assert.match(sheet, /book\.expenses\.filter\(entry => entry\.notes\)\.length/);
  assert.match(sheet, /\{entryNotes\} entry/);
  assert.match(sheet, /<details className="connect-card ai-exact-copy">/);
  assert.ok(sheet.indexOf("What leaves this device") < sheet.indexOf('<div className="ai-sheet-actions">'));
  assert.ok(sheet.indexOf('<div className="ai-sheet-actions">') < sheet.indexOf("See exactly what’s shared"));
  assert.match(sheet, /<textarea[^>]+readOnly value=\{pack\}/);
  assert.match(sheet, /role="status"/);
  assert.match(app, /<AiServicesPage pack=\{buildAiReadyPack\(budget\)\}/);
  assert.match(sheet, /<AskYourAi budget=\{book\}/);
  assert.doesNotMatch(sheet, /Local MCP|Jump to local MCP/);
});

test("Today and Connect expose one-tap Ask your AI without crowding category cards", () => {
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  const board = readFileSync(new URL("../app/book/folio-board.tsx", import.meta.url), "utf8");
  const garden = readFileSync(new URL("../app/book/project-garden.tsx", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../app/book/ask-your-ai.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/book/ask-your-ai.css", import.meta.url), "utf8");
  assert.match(app, /askYourAi=\{<AskYourAi compact budget=\{budget\} onNotify=\{notify\} onStage=\{stageAiSuggestions\}/);
  assert.match(garden, /askYourAi=\{askYourAi\}/);
  assert.match(board, /<BoardHero budget=\{budget\} askYourAi=\{askYourAi\}\/>/);
  assert.match(board, /check-in-canvas/);
  for (const text of ["Ask your AI", "Share snapshot", "Preview", "Snapshot ready to paste into your AI", "Shared snapshot", "Nothing is sent until you pick an app"]) assert.ok(ui.includes(text), text);
  assert.match(ui, /compact/);
  assert.match(ui, /setPreviewOpen\(true\)/);
  assert.doesNotMatch(ui, /board-hero-preview/);
  assert.match(ui, /shareAiSnapshot/);
  assert.match(ui, /buildAiSnapshot/);
  assert.match(ui, /Send to \$\{serviceName\} goes from this device to that provider/);
  const queue = readFileSync(new URL("../app/book/capture-sheet.tsx", import.meta.url), "utf8");
  assert.match(queue, /draft\.kind === "agent"/);
  assert.match(queue, /Discard draft/);
  assert.doesNotMatch(ui, /Room left/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /grid-column:\s*1 \/ -1/);
});

test("connecting an AI service notifies Ask your AI without a reload", () => {
  const store = readFileSync(new URL("../app/book/ai-service-store.ts", import.meta.url), "utf8");
  const ask = readFileSync(new URL("../app/book/ask-your-ai.tsx", import.meta.url), "utf8");
  assert.match(store, /dispatchEvent\(new Event\("fenu:ai-services"\)\)/);
  assert.match(store, /saveAiServices\(next\);/);
  assert.match(ask, /fenu:ai-services/);
});

test("Labs holds Desktop LAN MCP and keeps scope radios compact", () => {
  const labs = readFileSync(new URL("../app/book/labs-mcp.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../app/book/account-pages.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const text of ["Desktop LAN MCP", "For desktop/LAN agents on the same Wi-Fi; pauses when the phone sleeps.", "It cannot approve drafts or settle bills", "Read and propose", "Include private notes", "Off by default", "This iPhone only", "Devices on this network", "Start MCP connector", "Copy connection details", "While TabCheck is open, plus a short iOS-granted app-switching window", "No hosted MCP endpoint"]) assert.ok(labs.includes(text), text);
  assert.match(labs, /startNativeMcpConnector\(scope === "network", access === "propose", includeNotes\)/);
  assert.match(labs, /stopNativeMcpConnector\(\)/);
  assert.match(labs, /This connection isn't encrypted/);
  assert.match(labs, /Share on your Wi-Fi\?/);
  assert.match(labs, /New connection details/);
  assert.match(labs, /copyNativeMcpSetup/);
  assert.doesNotMatch(labs, /navigator\.clipboard\.writeText\(mcpSetupText/);
  assert.doesNotMatch(labs, /status\.token\b/);
  assert.match(labs, /Made fresh each time you start/);
  assert.match(settings, /<summary>Labs<\/summary>/);
  assert.match(settings, /<LabsMcp /);
  assert.doesNotMatch(settings, />Connect</);
  const sheet = labs;
  assert.match(sheet, /htmlFor="mcp-scope-device"/);
  assert.match(sheet, /htmlFor="mcp-scope-network"/);
  assert.match(sheet, /htmlFor="mcp-access-propose"/);
  assert.match(css, /\.ai-scope-choice input\[type="radio"\][^}]*flex:\s*0 0 20px[^}]*width:\s*20px[^}]*min-height:\s*20px/, "connector scope radios must not stretch across the row");
  assert.match(css, /\.ai-scope-choice label[^}]*flex:\s*1/, "connector scope copy must receive the remaining row width");
});

test("approve is disabled while blockers exist", () => {
  const queue = readFileSync(new URL("../app/book/capture-sheet.tsx", import.meta.url), "utf8");
  assert.match(queue, /disabled=\{saving \|\| blockers.length > 0\}/);
  assert.match(queue, /agentCardBlockers\(row.draft, budget\)/);
});

test("bulk approve excludes blocked agent-card rows", () => {
  const queue = readFileSync(new URL("../app/book/capture-sheet.tsx", import.meta.url), "utf8");
  assert.match(queue, /agentCardBlockers\(row.draft, budget\).length === 0/);
  assert.match(queue, /category or date first/);
});

test("native hides Google client id, Google button and OpenRouter button", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  assert.match(sheet, /const native = nativeSystemAvailable\(\)/);
  assert.match(sheet, /showGoogle = !native && GOOGLE_SIGNIN_ENABLED/);
  assert.match(sheet, /native \? <p className="hint">\{AI_SERVICE_COPY.nativeGrok\}/);
  assert.match(sheet, /AI_SERVICE_COPY.nativeGemini/);
});

test("web hides Google sign-in while GOOGLE_SIGNIN_ENABLED is false", () => {
  const catalog = readFileSync(new URL("../app/book/ai-service-catalog.mjs", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  assert.match(catalog, /export const GOOGLE_SIGNIN_ENABLED = false/);
  assert.match(sheet, /\{showGoogle &&/);
});

test("OpenRouter launch failure shows role=alert and clears session", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  assert.match(sheet, /clearOAuthSession\(\); setError\(AI_SERVICE_COPY.launchFailed\)/);
  assert.match(sheet, /role="alert"/);
});

test("startOpenRouterOAuth stores x-ai/grok-4 for default draft model", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  assert.match(sheet, /normalizeAiServiceModel\("grok", "openrouter-oauth", draft\?\.model\)/);
});

test("callback error from sessionStorage is shown as an alert and then removed", () => {
  const sheet = readFileSync(new URL("../app/book/ai-services-page.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/book/budget-app.tsx", import.meta.url), "utf8");
  assert.match(sheet, /sessionStorage.getItem\(AI_OAUTH_ERROR_KEY\)/);
  assert.match(sheet, /sessionStorage.removeItem\(AI_OAUTH_ERROR_KEY\)/);
  assert.match(app, /sessionStorage.setItem\(AI_OAUTH_ERROR_KEY, text\)/);
  assert.match(app, /goRef.current\("connect"\)/);
});

test("LAN start requires confirmation", () => {
  const labs = readFileSync(new URL("../app/book/labs-mcp.tsx", import.meta.url), "utf8");
  assert.match(labs, /if \(scope === "network"\)/);
  assert.match(labs, /setConfirmLan\(true\)/);
  assert.match(labs, /Keep it on this iPhone/);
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
  assert.match(readFileSync(new URL("../app/book/account-pages.tsx", import.meta.url), "utf8"), />AI services</);
  assert.ok(setup.includes("Generate board with AI"));
  assert.match(app, /className="outline-button plan-income-assist"[^\n]*>AI assist/);
  assert.match(app, /<AgentInputSheet budget=\{budget\}/);
});
