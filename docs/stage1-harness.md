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

For each configured live provider, all 20 fixed prompts make requests to its real API. For each result, the harness exercises Fenu's proposal and To check queue models: **20/20** drafts must be reviewable, **0** financial writes may occur before approval, and **20/20** approved records must keep provider and model in provenance. In Fenu, open the approved entry from the Board to see both under **Record history → Evidence**. The harness calls the approval action explicitly against the fixture; it does not simulate a tap on a physical device. The provider stub uses the real model path with deterministic fake transport and does not count as live evidence.

Receipt OCR uses Tesseract and the bundled English model locally. Receipt vision uses the same bounded request and extraction parser as Fenu, with no OCR fallback in the scored vision run. Each is scored separately on **at least 9/10 clean receipts with the exact total in cents**, with **category and stage unchanged on all 12**. The manifest lists the expected amounts and labels; the two challenging images are reported but do not count toward the clean-score denominator. Both scan-to-draft paths are exercised. If a scan is rejected, it scores an amount miss and the original draft is not changed. The fixtures can be regenerated with `python3 scripts/generate-stage1-receipts.py` on a machine with Pillow and DejaVu fonts.

## Claude Desktop, local MCP

The automated harness starts `scripts/ellies-book-mcp.mjs` as a subprocess and sends newline-delimited JSON-RPC to it. A deterministic stub supplies ten operations (the first ten prompts in `tests/stage1-harness.test.mjs`); no model or key is needed. It checks that the server stores all ten proposals, exposes no financial writes, leaves the backup byte-for-byte unchanged, and that the same proposals stage and retain provider/model when explicitly handed to a **fixture** To check queue. The fixture handoff is not an app integration.

For a live run, export a **disposable, non-private** example project to Markdown, then use the [Claude Desktop connector configuration](guides/ask-ai.md) with absolute paths and add `"env": {"ELLIES_BOOK_MCP_PROPOSE": "1"}` to the server entry. Restart Desktop and send the first ten tasks verbatim, asking Claude to use `create_board_proposal` with `agent` and `model` set. Confirm via `list_proposals` / `get_proposal` that ten review artifacts were stored with source metadata, and compare the backup before and after. Those tools store proposals only in the standalone MCP process; the artifacts will not survive restart and **do not appear in Fenu’s To check queue**. Consequently the full Claude Desktop-to-To check launch bar cannot pass yet, even if all ten proposals are stored and there are no writes. The fixture run does not represent that bar as passed.
