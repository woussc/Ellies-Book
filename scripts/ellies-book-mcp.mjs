import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { budgetPeriodKey } from "../app/book/agent-proposal-model.mjs";
import { listAgentProposals } from "../app/book/agent-proposal-store.mjs";
import { desktopMcpHost, desktopMcpPort, desktopMcpPath } from "../app/book/desktop-mcp-bridge.mjs";
import { activeBudget, parseLibrary } from "../app/book/library-model.mjs";
import { parseBook } from "../app/book/model.mjs";
import { createMcpRequestHandler } from "../app/book/mcp-protocol.mjs";
import { periodId } from "../app/book/repeat-model.mjs";

const file = process.argv[2] || process.env.ELLIES_BOOK_FILE;
if (!file) {
  console.error("Usage: node scripts/ellies-book-mcp.mjs /absolute/path/to/ellies-book.md (or set ELLIES_BOOK_FILE)");
  process.exit(1);
}
const proposalAccess = process.env.ELLIES_BOOK_MCP_PROPOSE === "1";
const token = process.env.FENU_DESKTOP_MCP_TOKEN;
const origin = process.env.FENU_DESKTOP_MCP_ORIGIN;
const backupHint = "In TabCheck Books, choose Markdown only — photos not included. Do not use a budget report.";
const loadBook = () => {
  const markdown = readFileSync(file, "utf8");
  if (!/^---\r?\nschema: ellies-book\/library-v1\r?\n/.test(markdown)) return parseBook(markdown);
  const book = activeBudget(parseLibrary(markdown));
  if (!book) throw new Error("Open a project in TabCheck before downloading a Markdown backup.");
  return book;
};
let inbox;
let snapshot;
if (token || origin) {
  if (!proposalAccess || !/^[a-f0-9]{64}$/.test(token ?? "") ||
      !/^https?:\/\//.test(origin ?? "") || URL.parse(origin)?.origin !== origin) {
    console.error("Use the desktop MCP settings copied from TabCheck Connect.");
    process.exit(1);
  }
  try {
    snapshot = loadBook();
  } catch {
    console.error(`Could not read an active project from the backup. ${backupHint}`);
    process.exit(1);
  }
  const expected = Buffer.from(`Bearer ${token}`);
  inbox = createServer((request, response) => {
    if (request.headers.host !== `${desktopMcpHost}:${desktopMcpPort}` ||
        request.headers.origin !== origin || request.url !== desktopMcpPath) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Cache-Control", "no-store");
    if (request.method === "OPTIONS") {
      response.setHeader("Access-Control-Allow-Headers", "Authorization");
      response.setHeader("Access-Control-Allow-Methods", "GET");
      response.setHeader("Access-Control-Allow-Private-Network", "true");
      response.writeHead(204).end();
      return;
    }
    const authorization = Buffer.from(request.headers.authorization ?? "");
    if (request.method !== "GET" || authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
      response.writeHead(403).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      projectId: snapshot.id, period: periodId(snapshot), periodKey: budgetPeriodKey(snapshot), proposals: listAgentProposals(undefined, snapshot.id, budgetPeriodKey(snapshot)),
    }));
  });
  await new Promise((resolve, reject) => {
    inbox.once("error", reject);
    inbox.listen(desktopMcpPort, desktopMcpHost, resolve);
  });
}
const handle = createMcpRequestHandler(() => snapshot ?? loadBook(), `Could not read the saved book. ${backupHint}`, { proposalAccess });

try {
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    const response = handle(line);
    if (response !== null) process.stdout.write(`${response}\n`);
  }
} finally {
  inbox?.close();
  inbox?.closeAllConnections();
}
