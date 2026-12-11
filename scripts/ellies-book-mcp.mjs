import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { parseBook } from "../app/book/model.mjs";
import { createMcpRequestHandler } from "../app/book/mcp-protocol.mjs";

const file = process.argv[2] || process.env.ELLIES_BOOK_FILE;
if (!file) {
  console.error("Usage: node scripts/ellies-book-mcp.mjs /absolute/path/to/ellies-book.md (or set ELLIES_BOOK_FILE)");
  process.exit(1);
}
const handle = createMcpRequestHandler(() => parseBook(readFileSync(file, "utf8")), "Could not read the saved book. Check the backup path and Markdown format.", { proposalAccess: process.env.ELLIES_BOOK_MCP_PROPOSE === "1" });

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const response = handle(line);
  if (response !== null) process.stdout.write(`${response}\n`);
}
