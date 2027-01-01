# Ask AI with an on-device book

[Fact] On **Today**, in the hero action row, choose **Ask your AI**. That is the one AI door on Today. The sheet can share or copy a local Markdown snapshot of the active period: Left to spend, pace, categories, and up to 10 recent paid spends. Share opens the system sheet when the device supports it, or copies the snapshot so you can paste it into Claude, ChatGPT, or Grok. **Preview** inside the same sheet shows the exact text first. Nothing is sent to a Fenu server. The receiving AI app applies its own data policy.

[Fact] Optional power setup lives in **Settings → AI services**. You can add Gemini, Grok, or Muse on this device. When one of those services is connected, Ask your AI can also send the same snapshot plus an optional short prompt straight to that provider. Returned spend drafts, bill reminders, or category adjustments land as review cards in **To check**. Nothing is written to the ledger until you approve. Today AI can only propose. The owner has decided AI may later change paid spends and budgets with human approval, logged.

[Fact] In **Share a report**, choose **Ask AI**. Review the copy, including private notes. Share it to an app you trust, copy it, or download `fenu-ai.md` when sharing is unavailable. Nothing is sent to a Fenu server. The receiving AI app applies its own data policy.

## Claude Desktop local connector

[Fact] Open the intended project, then choose **Markdown only — photos not included** in Fenu Books. The connector reads the active project in `fenu-library.md` (or a legacy single-project `ellies-book.md`), not a budget report or AI pack. In backup-only mode it reads the saved file on each tool request. It cannot write a book. Update the backup when you want fresh data.

Use Node 22.13 or later. Add this entry to Claude Desktop's `claude_desktop_config.json`, using absolute paths on your machine, then restart Claude Desktop:

```json
{
  "mcpServers": {
    "ellies-book": {
      "command": "node",
      "args": ["/absolute/path/to/Ellies-Book/scripts/ellies-book-mcp.mjs", "/absolute/path/to/ellies-book.md"]
    }
  }
}
```

[Fact] Alternatively, set `env: { "ELLIES_BOOK_FILE": "/absolute/path/to/ellies-book.md" }` in the server entry and omit the second argument. Use the absolute Node executable path if the desktop app cannot find `node`.

[Fact] The backup-only configuration uses newline-delimited JSON-RPC over stdio and does not open a network port. It supports `initialize`, `notifications/initialized`, `ping`, `tools/list` and `tools/call`, and offers the five read-only tools from ADR 0010. To send proposals to Fenu’s To check instead, follow the [Claude Desktop opt-in setup](../stage1-harness.md#claude-desktop-local-mcp).

[Inference] Local file access does not make an AI conversation offline. Claude Desktop may send tool results to its model provider. Give access only to a backup you intend to share.

## Native wrapper

[Fact] The Capacitor iOS app is in this repository. At startup, `watchNativeKeyboard` in `app/book/platform.ts` calls `registerNativeShare` so Ask AI shares the pack with `@capacitor/share` and the iOS share sheet. The web UI needs no change. Call `registerNativeShare()` to remove the handler. See [Run Fenu on iOS](../ios.md).
