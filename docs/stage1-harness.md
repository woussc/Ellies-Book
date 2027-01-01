# Fenu Stage 1 harness

```sh
pnpm install --frozen-lockfile
pnpm run stage1:harness
```

The command prints a pass-bar table and exits nonzero if a run check fails. It uses a disposable synthetic book and synthetic receipts, not your Fenu library. With no credentials it runs the provider stub, local stdio MCP fixture, and local OCR; live checks report **SKIP**, not **PASS**. The CI job runs in that keyless mode. No provider responses, prompt text, or secrets are printed.

## Live provider and receipt vision runs

Supply credentials locally as environment variables via your secret manager or a private shell session. Never commit them or paste them into a ticket or command log. Use the exact API model ID that you have enabled for this account and that the app supports.

| Run | Environment variables |
| --- | --- |
| Claude (Anthropic) | `FENU_CLAUDE_API_KEY`, `FENU_CLAUDE_MODEL` |
| GPT (OpenAI) | `FENU_GPT_API_KEY`, `FENU_GPT_MODEL` |
| Grok (xAI) | `FENU_GROK_API_KEY`, `FENU_GROK_MODEL` |
| Receipt vision (opt-in) | `FENU_RECEIPT_PROVIDER=claude`, `gpt`, or `grok`; the same key and a vision-capable model for that provider |

For each configured live provider, all 20 fixed prompts make requests to its real API. For each result, the harness exercises Fenu's proposal and To check queue models: **20/20** drafts must be reviewable, **0** financial writes may occur before approval, and **20/20** approved records must keep provider and model in provenance. Today AI can only propose. The owner has decided AI may later change paid spends and budgets with human approval, logged. In Fenu, open the approved entry from the Board to see both under **Record history → Evidence**. The harness calls the approval action explicitly against the fixture; it does not simulate a tap on a physical device. The provider stub uses the real model path with deterministic fake transport and does not count as live evidence.

Receipt OCR uses Tesseract and the bundled English model locally. Receipt vision uses the same bounded request and extraction parser as Fenu, with no OCR fallback in the scored vision run. Each is scored separately on **at least 9/10 clean receipts with the exact total in cents**, with **category and stage unchanged on all 12**. The manifest lists the expected amounts and labels; the two challenging images are reported but do not count toward the clean-score denominator. Both scan-to-draft paths are exercised. If a scan is rejected, it scores an amount miss and the original draft is not changed. The fixtures can be regenerated with `python3 scripts/generate-stage1-receipts.py` on a machine with Pillow and DejaVu fonts.

## Claude Desktop, local MCP

The automated harness sends ten fixed tasks over stdio to the real `scripts/ellies-book-mcp.mjs` server. It retrieves the results over the authenticated loopback bridge used by Fenu, checks that all ten reach To check once, and verifies that the backup and ledger are unchanged until approval and that each approved record keeps its provider and model. No model or key is needed for this automated run.

1. On the same computer as Claude Desktop, open a **disposable, non-private** project and period in Fenu in Chrome or Edge. In **Books**, choose **Markdown only — photos not included** to save `fenu-library.md`. The connector reads only the project that was active in that backup, not the live ledger. A budget report is a summary without the project and category IDs the connector needs; do not use it as the backup.
2. In Fenu, open **Settings → Labs → Desktop LAN MCP → Connect Claude Desktop and copy setup**. Paste the copied `fenu` entry inside `mcpServers` in Claude Desktop’s `claude_desktop_config.json`, keeping other entries. Replace the two argument placeholders with absolute paths to the repo script and backup. Use an absolute path to Node 22.13 or newer if Claude Desktop cannot find `node`. Allow browser local-network access if prompted.
3. Keep the Fenu tab open and restart Claude Desktop. The copied config sets `ELLIES_BOOK_MCP_PROPOSE=1`, `FENU_DESKTOP_MCP_ORIGIN` to the exact Fenu browser origin, and `FENU_DESKTOP_MCP_TOKEN` to a session token. Keep the token private. Only that origin with that token can read the bounded proposal inbox on `127.0.0.1:17381`; there is no hosted or LAN endpoint.
4. Send the first ten prompts from the harness, asking Claude to use `create_board_proposal` and pass the model ID if known. Confirm **10/10** appear in **To check** with no ledger changes before approval. After tapping Approve, open approved entries’ **Record history → Evidence** and verify **Claude Desktop** and the reported model (or **Model not reported**).
5. Disconnect from Connect or close the tab to stop receiving; drafts already in To check remain for review. The token is not saved in Fenu. After a reload or a project/period change, copy new setup and restart Claude Desktop with it. The server keeps at most 20 proposals in memory, so leave Fenu connected while running tasks. Stop the Claude Desktop server to close its loopback listener. For plain read-only stdio without a listener, use the [backup-only configuration](guides/ask-ai.md).

The automated client exercises the same bridge, but is not a live run of the Claude Desktop app. Claude Desktop may send tool context to its model provider.
