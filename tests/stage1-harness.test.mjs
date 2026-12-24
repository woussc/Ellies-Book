import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createWorker, OEM } from "tesseract.js";
import { generateAgentProposal } from "../app/book/agent-input-model.mjs";
import { aiVisionProviderRequest, sendAiProviderRequest } from "../app/book/ai-provider-model.mjs";
import { approveDrafts, listDrafts, reviewDrafts, stageDraft } from "../app/book/draft-queue-model.mjs";
import { desktopMcpHost, desktopMcpPort, desktopMcpPath, receiveDesktopMcpDrafts } from "../app/book/desktop-mcp-bridge.mjs";
import { activeBudget, changeLibrary, emptyLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { exampleBudget, serializeBook } from "../app/book/model.mjs";
import { entryProvenance } from "../app/book/provenance-model.mjs";
import { periodId } from "../app/book/repeat-model.mjs";
import { applyReceiptCaptureScan, autofillReceiptEntry, parseReceiptAiExtraction, receiptFallbackExtraction, receiptScanPrompt } from "../app/book/receipt-ai-model.mjs";

const require = createRequire(import.meta.url);
const budget = exampleBudget();
const library = changeLibrary(emptyLibrary(), { type: "book", name: "Stage 1 fixture", project: budget });
const baselineBook = serializeBook(budget);
const baselineLibrary = serializeLibrary(library);
const receiptRoot = new URL("./fixtures/stage1-receipts/", import.meta.url);
const receipts = JSON.parse(await readFile(new URL("manifest.json", receiptRoot), "utf8"));
const providers = [
  { id: "claude", name: "Anthropic", kind: "anthropic-compatible", endpoint: "https://api.anthropic.com" },
  { id: "gpt", name: "OpenAI", kind: "openai-compatible", endpoint: "https://api.openai.com" },
  { id: "grok", name: "xAI", kind: "openai-compatible", endpoint: "https://api.x.ai" },
].map(provider => {
  const env = `FENU_${provider.id.toUpperCase()}`;
  return { provider: { ...provider, model: process.env[`${env}_MODEL`], visionEnabled: true }, key: process.env[`${env}_API_KEY`] };
});
const prompts = [
  ["Replacement filter", 32.50, "2026-11-01", "category-0"],
  ["Saturday groceries", 64.22, "2026-11-02", "category-1"],
  ["Bus fare", 4.75, "2026-11-03", "category-2"],
  ["Family museum", 48, "2026-11-04", "category-3"],
  ["Thank you card", 3.90, "2026-11-05", "category-4"],
  ["Water service", 29.32, "2026-11-06", "category-0"],
  ["Office lunch supplies", 21.40, "2026-11-07", "category-1"],
  ["Parking", 10, "2026-11-08", "category-2"],
  ["Weekend swimming", 17, "2026-11-09", "category-3"],
  ["Stamps", 8.56, "2026-11-10", "category-4"],
  ["Heating check", 119.99, "2026-11-11", "category-0"],
  ["Bulk pantry order", 83.74, "2026-11-12", "category-1"],
  ["Taxi home", 38, "2026-11-13", "category-2"],
  ["School play tickets", 22, "2026-11-14", "category-3"],
  ["Replacement cable", 9.14, "2026-11-15", "category-4"],
  ["Light bulbs", 15.77, "2026-11-16", "category-0"],
  ["Fruit for guests", 20, "2026-11-17", "category-1"],
  ["Train day pass", 12.68, "2026-11-18", "category-2"],
  ["Birthday supplies", 27.30, "2026-11-19", "category-3"],
  ["Gift wrap", 4.59, "2026-11-20", "category-4"],
].map(([description, amount, date, categoryId], index) => ({
  operation: { type: "createPlannedExpense", description, amount, date, categoryId },
  text: [
    `Draft a planned expense, "${description}", for USD ${amount.toFixed(2)} on ${date} in ${categoryId}.`,
    `Nothing has been paid. On ${date}, set aside an estimate of $${amount.toFixed(2)} for "${description}" using ${categoryId}.`,
    `Can you put "${description}" in my plan? Cost: ${amount.toFixed(2)} USD. Category ID: ${categoryId}. Date: ${date}.`,
    `Make a single suggestion for "${description}" (${categoryId}, ${date}, $${amount.toFixed(2)}). Leave it planned and wait for my review.`,
  ][index % 4],
}));

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

function checkQueue(proposal, provider, model, counts) {
  const storage = memoryStorage();
  const draft = stageDraft(storage, library, { kind: "agent", proposal });
  const pending = listDrafts(storage, library);
  assert.deepEqual(pending.map(item => item.id), [draft.id]);
  assert.equal(pending[0].proposal.provider, provider);
  assert.equal(pending[0].proposal.model, model);
  const review = reviewDrafts(library, storage, [draft.id]);
  assert.equal(review.visible[0].error, null);
  counts.queued++;
  if (serializeLibrary(library) !== baselineLibrary || serializeBook(budget) !== baselineBook) counts.writes++;
  const approved = approveDrafts(library, storage, review, [draft.id], "Harness reviewer");
  const originalIds = new Set(budget.expenses.map(entry => entry.id));
  const records = activeBudget(approved).expenses.filter(entry => !originalIds.has(entry.id));
  assert.equal(records.length, 1);
  for (const record of records) {
    const history = entryProvenance(approved, budget.id, record.id);
    assert.ok(history.evidence.some(ref => ref.kind === "proposal" && ref.id === proposal.id));
    assert.equal(history.approval?.actor, "Harness reviewer");
    const source = history.activity.find(event => event.actorType === "agent" && event.proposalId === proposal.id);
    assert.deepEqual([source?.provider, source?.model], [provider, model]);
  }
  counts.attributed++;
}

const countsForQueue = () => ({ queued: 0, writes: 0, attributed: 0 });
const queueResult = (name, counts, total, notes = "") => ({
  check: name, bar: "100% To check / 0 pre-approval writes / 100% attribution",
  result: `${counts.queued}/${total} queued · ${counts.writes} writes · ${counts.attributed}/${total} attributed`,
  status: counts.queued === total && counts.writes === 0 && counts.attributed === total && !notes ? "PASS" : "FAIL",
  notes,
});
const skipped = (check, notes) => ({ check, bar: "—", result: "—", status: "SKIP", notes });

async function runProvider(config, stub = false) {
  const { provider, key } = config;
  const name = stub ? "Provider stub" : `Live ${provider.id}`;
  if (!key) return skipped(name, "No API key");
  if (!provider.model?.trim()) return queueResult(name, countsForQueue(), 20, `Set FENU_${provider.id.toUpperCase()}_MODEL`);
  const counts = countsForQueue(), failures = [];
  for (const [index, { operation, text }] of prompts.entries()) {
    try {
      const response = await generateAgentProposal({
        budget, prompt: text, provider, key,
        fetcher: stub ? async () => Response.json({
          content: [{ type: "text", text: JSON.stringify({ operations: [operation] }) }],
        }) : undefined,
      });
      checkQueue(response.proposal, provider.name, provider.model, counts);
    } catch {
      failures.push(index + 1);
    }
  }
  return queueResult(name, counts, 20, failures.length ? `Failed case IDs: ${failures.join(", ")}` : "");
}

async function runMcp() {
  const dir = await mkdtemp(join(tmpdir(), "fenu-stage1-mcp-"));
  const fixture = join(dir, "book.md");
  const markdown = baselineLibrary;
  await writeFile(fixture, markdown);
  const token = randomBytes(32).toString("hex"), origin = "http://localhost:3000";
  const server = spawn(process.execPath, [fileURLToPath(new URL("../scripts/ellies-book-mcp.mjs", import.meta.url)), fixture], {
    env: { ELLIES_BOOK_MCP_PROPOSE: "1", FENU_DESKTOP_MCP_TOKEN: token, FENU_DESKTOP_MCP_ORIGIN: origin },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const closed = once(server, "close");
  const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
  let sequence = 0;
  function send(message) { server.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n"); }
  async function rpc(method, params) {
    const id = ++sequence;
    send({ id, method, params });
    let timer;
    try {
      const { value } = await Promise.race([lines.next(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Local MCP timed out")), 5000);
      })]);
      const message = JSON.parse(value);
      assert.equal(message.id, id);
      assert.equal(message.error, undefined);
      return message.result;
    } finally { clearTimeout(timer); }
  }
  const call = async (name, args = {}) => (await rpc("tools/call", { name, arguments: args })).structuredContent;
  const provider = "Claude Desktop", model = "fixed-task-model";
  const cases = prompts.slice(0, 10);
  const counts = countsForQueue();
  try {
    const protocolVersion = "2024-11-05";
    const init = await rpc("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "Stage 1 harness", version: "1" } });
    assert.equal(init.protocolVersion, protocolVersion);
    send({ method: "notifications/initialized" });
    const tools = (await rpc("tools/list")).tools.map(tool => tool.name);
    assert.ok(tools.includes("create_board_proposal"));
    assert.ok(!tools.some(name => /^(apply|approve|mark|delete|update|save)_/.test(name)));
    assert.equal((await call("get_agent_capabilities")).writeToolsExposed, false);
    assert.equal((await call("get_book_summary")).name, budget.name);
    for (const { operation } of cases) {
      const result = await call("create_board_proposal", { operations: [operation], agent: provider, model });
      assert.equal(result.stored, true);
      assert.equal(result.applied, false);
    }
    const inbox = `http://${desktopMcpHost}:${desktopMcpPort}${desktopMcpPath}`;
    assert.equal((await fetch(inbox, { headers: { Origin: origin } })).status, 403);
    assert.equal((await fetch(inbox, { headers: { Origin: "http://localhost:3001", Authorization: `Bearer ${token}` } })).status, 403);
    const options = {
      token, projectId: budget.id, period: periodId(budget), projectRevision: budget, seen: new Set(), rejected: { ids: new Set() },
      fetcher: (url, init) => fetch(url, { ...init, headers: { ...init.headers, Origin: origin } }),
      stage: async input => checkQueue(input.proposal, provider, model, counts),
    };
    await assert.rejects(receiveDesktopMcpDrafts({ ...options, period: "2028-01" }), /project and period/);
    assert.equal(counts.queued, 0);
    assert.equal(await receiveDesktopMcpDrafts(options), 10);
    assert.equal(await receiveDesktopMcpDrafts(options), 0, "A second poll must not requeue proposals");
    assert.equal((await call("list_proposals")).proposals.length, cases.length);
    assert.equal(await readFile(fixture, "utf8"), markdown, "MCP never changes the snapshot");
    return queueResult("Local MCP stdio → To check bridge", counts, 10);
  } catch (error) {
    return queueResult("Local MCP stdio → To check bridge", counts, 10, error instanceof Error ? error.message : "MCP failed");
  } finally {
    server.stdin.end();
    const [code] = await closed;
    await rm(dir, { recursive: true, force: true });
    assert.equal(code, 0);
  }
}

test("an older invalid Desktop proposal does not block later drafts", async () => {
  const storage = memoryStorage();
  const createdAt = new Date().toISOString();
  const proposal = { createdAt, reviewState: "proposed", inputHash: "fixture", model: "fixed-task-model" };
  const attempted = [];
  const options = {
    token: "fixture", projectId: budget.id, period: periodId(budget), projectRevision: budget, seen: new Set(), rejected: { ids: new Set() },
    fetcher: async () => Response.json({
      projectId: budget.id, period: periodId(budget), proposals: [
        { ...proposal, id: "newer-valid", operations: [prompts[0].operation] },
        { ...proposal, id: "older-invalid", operations: [] },
      ],
    }),
    stage: async input => {
      attempted.push(input.proposal.id);
      return stageDraft(storage, library, input);
    },
  };
  assert.equal(await receiveDesktopMcpDrafts(options), 1);
  assert.deepEqual([...options.rejected.ids], ["older-invalid"]);
  assert.equal(await receiveDesktopMcpDrafts(options), 0);
  assert.deepEqual(attempted, ["older-invalid", "newer-valid"]);
  assert.deepEqual(listDrafts(storage, library).map(draft => draft.proposal.id), ["newer-valid"]);
  assert.equal(serializeLibrary(library), baselineLibrary);
});

test("Desktop proposals rejected against an old budget are retried after a budget edit", async () => {
  const storage = memoryStorage();
  let liveLibrary = library;
  const createdAt = new Date().toISOString();
  const options = {
    token: "fixture", projectId: budget.id, period: periodId(budget), projectRevision: budget, seen: new Set(), rejected: { ids: new Set() },
    fetcher: async () => Response.json({
      projectId: budget.id, period: periodId(budget), proposals: [
        { id: "allocation", createdAt, reviewState: "proposed", inputHash: "fixture",
          operations: [{ type: "assignAllocation", categoryId: "category-0", amount: 2600 }] },
        { id: "already-staged", createdAt, reviewState: "proposed", inputHash: "fixture", operations: [prompts[0].operation] },
      ],
    }),
    stage: async input => stageDraft(storage, liveLibrary, input),
  };
  assert.equal(await receiveDesktopMcpDrafts(options), 1);
  assert.deepEqual([...options.rejected.ids], ["allocation"]);
  liveLibrary = changeLibrary(library, { type: "update", project: { ...activeBudget(library), total: 5100 } });
  const before = serializeLibrary(liveLibrary);
  assert.equal(await receiveDesktopMcpDrafts({ ...options, projectRevision: activeBudget(liveLibrary) }), 1);
  assert.equal(options.rejected.ids.size, 0);
  assert.deepEqual(listDrafts(storage, liveLibrary).map(draft => draft.proposal.id), ["already-staged", "allocation"]);
  assert.equal(serializeLibrary(liveLibrary), before);
});

async function scoreReceipts(name, scan) {
  const clean = receipts.filter(receipt => receipt.clean).length;
  let correct = 0, unchanged = 0;
  const misses = [];
  for (const [index, receipt] of receipts.entries()) {
    const current = {
      description: "", amount: 0, date: "2026-11-01",
      categoryId: budget.categories[index % budget.categories.length].id,
      status: ["committed", "paid", "planned"][index % 3],
    };
    const image = await readFile(new URL(receipt.file, receiptRoot));
    let scanResult;
    try { scanResult = await scan(image); } catch { /* A rejected scan does not apply anything. */ }
    if (scanResult) {
      const captured = applyReceiptCaptureScan(current, scanResult);
      const filled = autofillReceiptEntry({ ...current, amount: "", payee: "", notes: "" }, scanResult);
      if ([captured, filled].every(item => item.categoryId === current.categoryId && item.status === current.status) &&
          scanResult.paymentStatus === "unknown") unchanged++;
      if ([captured, filled].every(item => Math.round(Number(item.amount) * 100) === receipt.totalCents)) {
        if (receipt.clean) correct++;
      } else {
        misses.push(receipt.file);
      }
    } else {
      unchanged++;
      misses.push(receipt.file);
    }
  }
  return {
    check: name, bar: "≥90% clean exact cents / category and stage unchanged",
    result: `${correct}/${clean} clean exact · ${unchanged}/${receipts.length} unchanged`,
    status: correct * 10 >= clean * 9 && unchanged === receipts.length ? "PASS" : "FAIL",
    notes: misses.length ? `Not exact or unread: ${misses.join(", ")}` : "",
  };
}

async function runOcr() {
  const langPath = join(dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");
  const worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath, gzip: true, cacheMethod: "none" });
  try {
    return await scoreReceipts("Local receipt OCR", async image => receiptFallbackExtraction((await worker.recognize(image)).data.text).extraction);
  } finally {
    await worker.terminate();
  }
}

async function runVision() {
  const chosen = process.env.FENU_RECEIPT_PROVIDER?.trim();
  if (!chosen) return skipped("Live receipt vision", "Set FENU_RECEIPT_PROVIDER to opt in");
  const config = providers.find(row => row.provider.id === chosen);
  assert.ok(config, "FENU_RECEIPT_PROVIDER must be claude, gpt, or grok");
  const { provider, key } = config;
  if (!key) return skipped("Live receipt vision", "No API key for selected provider");
  assert.ok(provider.model?.trim(), "Set the model for the selected receipt vision provider");
  return scoreReceipts(`Live receipt vision (${provider.id})`, async image => {
    const request = aiVisionProviderRequest(provider, key, receiptScanPrompt, image.toString("base64"));
    const response = await sendAiProviderRequest(provider, request, { maxResponseBytes: 100_000 });
    return parseReceiptAiExtraction(response.text).extraction;
  });
}

test("Stage 1 pass bars (live credentials optional)", { timeout: 20 * 60_000 }, async () => {
  assert.equal(prompts.length, 20);
  assert.equal(receipts.length, 12);
  assert.equal(receipts.filter(receipt => receipt.clean).length, 10);
  assert.equal(new Set(receipts.map(receipt => receipt.file)).size, 12);
  const stub = { provider: { ...providers[0].provider, name: "Stage 1 provider stub", model: "fixed-prompt-model" }, key: "test-only" };
  const rows = await Promise.all([runProvider(stub, true), ...providers.map(config => runProvider(config)), runMcp(), runOcr(), runVision()]);
  rows.push(skipped("Live Claude Desktop app", "Follow the manual setup in docs/stage1-harness.md"));
  console.table(rows);
  assert.ok(rows.every(row => row.status !== "FAIL"), rows.filter(row => row.status === "FAIL").map(row => row.check).join(", "));
});
