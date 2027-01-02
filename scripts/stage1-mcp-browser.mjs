import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { exampleBudget, serializeBook } from "../app/book/model.mjs";
import { entryProvenance } from "../app/book/provenance-model.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000/";
const out = process.env.MCP_EVIDENCE_OUT;
if (out) await mkdir(out, { recursive: true });
const key = "ellies-book:library:v1.md";
const budget = { ...exampleBudget(), sample: false };
const fixture = serializeLibrary(changeLibrary(emptyLibrary(), { type: "book", name: "MCP evidence book", project: budget }));
const directory = await mkdtemp(join(tmpdir(), "fenu-mcp-browser-"));
const backup = join(directory, "book.md");
const markdown = serializeBook(budget);
await writeFile(backup, markdown);
const browser = await chromium.launch();
try {
  for (const [width, height, count] of [[390, 844, 10], [1440, 900, 1]]) {
    const context = await browser.newContext({ viewport: { width, height }, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
    await page.addInitScript(({ key, fixture }) => localStorage.setItem(key, fixture), { key, fixture });
    await page.goto(base);
    const button = name => page.getByRole("button", { name, exact: true });
    const stored = () => page.evaluate(key => localStorage.getItem(key), key);
    await button("Open your profile").click();
    await page.locator(".profile-labs > summary").click();
    await page.getByRole("heading", { name: "Desktop LAN MCP" }).waitFor();
    await button("Connect Claude Desktop and copy setup").click();
    await button("Disconnect Claude Desktop").waitFor();
    const config = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).mcpServers.fenu;
    const server = spawn(process.execPath, [fileURLToPath(new URL("./ellies-book-mcp.mjs", import.meta.url)), backup], {
      env: config.env, stdio: ["pipe", "pipe", "inherit"],
    });
    const closed = once(server, "close");
    const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
    async function rpc(id, method, params) {
      server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      const { value } = await lines.next();
      const response = JSON.parse(value);
      assert.equal(response.id, id);
      assert.equal(response.error, undefined);
      return response.result;
    }
    try {
      await rpc(0, "initialize", { protocolVersion: "2024-11-05", clientInfo: { name: "Claude Desktop test client" } });
      await page.getByText("Claude Desktop connected. Proposals go to To check.", { exact: false }).waitFor();
      const before = await stored();
      const descriptions = [];
      for (let index = 0; index < count; index++) {
        const description = index ? `MCP draft ${index + 1}` : "Desk lamp from Claude Desktop";
        descriptions.push(description);
        const result = await rpc(index + 1, "tools/call", {
          name: "create_board_proposal",
          arguments: { model: "Fixed MCP model", operations: [{
            type: "createPlannedExpense", description, amount: 27 + index, date: "2026-11-29",
            categoryId: index ? "category-1" : "category-2",
          }] },
        });
        assert.equal(result.structuredContent.stored, true);
        assert.equal(result.structuredContent.applied, false);
      }
      await page.getByRole("button", { name: /^(Today|Settings)$/ }).click();
      await page.getByRole("button", { name: "Today", exact: true }).click();
      // To check now lives in the AI corner (top-left), not under the board.
      await page.getByRole("button", { name: /^AI, / }).click();
      await button(`To check ${count}`).click();
      const queue = page.getByRole("region", { name: "To check" });
      await queue.getByRole("heading", { name: descriptions[0], exact: true }).waitFor();
      assert.equal(await queue.getByText("Claude Desktop · Fixed MCP model", { exact: true }).count(), count);
      assert.equal(await stored(), before, "Staging and reviewing must not write to the ledger");
      if (out) await page.screenshot({ path: join(out, `${width}-mcp-to-check.png`), animations: "disabled" });
      await queue.getByRole("button", { name: count === 1 ? "Approve item" : "Approve visible", exact: true }).click();
      await page.waitForFunction(({ key, before }) => localStorage.getItem(key) !== before, { key, before });
      const after = parseLibrary(await stored());
      const approved = activeBudget(after);
      assert.equal(approved.expenses.length, budget.expenses.length + count);
      for (const description of descriptions) {
        const entry = approved.expenses.find(entry => entry.description === description);
        assert.equal(entry?.status, "planned");
        const history = entryProvenance(after, approved.id, entry.id);
        const event = history.activity.find(event => event.actorType === "agent");
        assert.deepEqual([event?.provider, event?.model], ["Claude Desktop", "Fixed MCP model"]);
      }
      assert.equal(await readFile(backup, "utf8"), markdown, "The desktop process must never write to the backup");
      await queue.getByRole("button", { name: "Today", exact: true }).click();
      // Today has no All entries link. Open the entries list from the + hold menu (Income), then show every entry.
      await page.getByRole("button", { name: "Add a spend", exact: true }).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Income", exact: true }).click();
      await page.getByRole("button", { name: "Filters", exact: true }).click();
      await page.getByRole("group", { name: "Entry type", exact: true }).getByRole("button", { name: "All", exact: true }).click();
      await page.getByRole("button", { name: new RegExp(`^Edit ${descriptions[0]},`) }).click();
      const history = page.getByRole("region", { name: "Record history" });
      await history.getByText(/Claude Desktop · Fixed MCP model/).waitFor();
      if (out) await page.screenshot({ path: join(out, `${width}-mcp-approved-record.png`), animations: "disabled" });
      console.log(`PASS ${width}px: ${count}/${count} MCP proposals in To check, 0 writes before tap, ${count}/${count} approved records attributed`);
    } finally {
      server.stdin.end();
      await closed;
      await context.close();
    }
  }
} finally {
  await browser.close();
  await rm(directory, { recursive: true, force: true });
}
