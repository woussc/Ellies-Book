# Money model

Approved by the owner, 1 Jan 2027. Updated 2 Jan 2027 for Build 3. Newest approved decision wins. Design rules: [principles](principles.md). Types and exact rules: [Build 3 contract](build3-contract.md).

Each rule is **Shipped today** (in the Build 3 money core on this branch) or **Decided, not built yet**. The screens that show these rules belong to later lanes.

## Chain

Money moves in three lists: income, budget, and spend.

- **Income:** Expected, then Received. Each entry is Repeats or One-off.
- **Budget:** Draft, then Approved. A draft changes nothing until it is approved.
- **Spend:** Planned, then Committed, then Paid.

**Left to spend** is the approved budget, minus Paid, minus Committed. Only Committed and Paid reduce Left to spend. Planned spends stay out of that figure. Income never changes the budget.

Buying on credit uses Committed. Known repeating bills stay Planned.

**Surprise:** a spend whose first stage is Committed or Paid. It is set once, when the spend is created, and never recomputed. Income, transfers and card payments are never surprises.

**Transfers and card payments** are not spends. A transfer moves money between two accounts. A card payment moves money from a cash, bank or e-wallet account to a credit card. Both are always Paid, have no category, and stay out of category totals, Left to spend and Coming up.

**Accounts.** A paid spend lowers the balance of the account it came from, or raises what a credit card owes. Received income raises the account it lands in. Planned and Committed spends and Expected income move nothing. See [Account balances](build3-contract.md#15-account-balances-assumption-confirm-with-shuai).

**Book currency.** Each book has one currency, chosen when it is created: USD, SGD, EUR, GBP, JPY, AUD or CAD. It defaults to USD and never changes. Every amount is in that currency. A spend paid in another currency keeps the original amount and counts at the card charge if known, or at a rough rate: the newest charge in that currency, else a rate you type. There is no online rate lookup.

**Fresh start.** Build 3 does not open books from earlier builds. A file without `schemaVersion: 3` is refused with a plain message and left untouched.

**Refund** is money coming back. **Credit** is buying now and paying later. A spend is Planned, Committed, or Paid. Pending belongs to AI proposals waiting in To check.

Build 2 said AI can only propose. Since 2 Jan 2027 the AI may add and sort new entries by itself. Everything else it does waits for your approval, and is logged.

## Shipped today

- Income is Expected or Received, and moves from Expected to Received.
- **Repeating income:** an income entry can repeat weekly, fortnightly, monthly, quarterly or yearly. Each period gets one Expected entry per occurrence, made once (idempotent on series and date). A removed occurrence is not made again. Stopping a series removes later Expected entries and keeps Received ones.
- A period budget is unset, or one approved number.
- **Draft budget:** a draft changes nothing until you approve it. Approving copies it into the approved total and categories. Discarding deletes it.
- Spends are Planned, Committed, or Paid. History moves forward. A correction can move an entry back.
- **Surprise marker** on a spend that starts as Committed or Paid.
- **Left to spend** is approved minus Paid minus Committed, for spends in the period. It is empty when no budget is approved, and may be negative.
- Repeating bills create Planned spends.
- Quick Add saves a Paid spend.
- **Accounts, transfers, card payments, book currency and rough-rate foreign entries** as described above.
- AI proposals wait for approval. An AI may propose a Planned spend, Expected income, a category, an allocation, a repeating-bill draft, and a new project's budget shell.

## Decided, not built yet

- **Still to pay** as the visible label for Committed. The label map (`STAGE_LABELS`) is shipped. Screens still say Committed until the screen lanes change them.
- Screens for drafts, accounts, transfers, foreign entries and repeating income.

## Glossary

Docs use **stage**. Code fields stay as they are. Stored spends and income use `status`. MCP read tools use `status`. Exports and the compact AI context use `stage` for spends. Income in exports and the compact AI context uses `status`. Schema docs use `kind` for a spend.

### Income

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Expected | Expected | `status`: `expected` | Shipped today |
| Received | Received | `status`: `received` | Shipped today |
| Repeats | Repeats | `repeat`: `none`, `weekly`, `fortnightly`, `monthly`, `quarterly` or `yearly`, with a shared `seriesId` | Shipped today |
| One-off | One-off | Income with `repeat` of `none` | Shipped today |

### Budget

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Draft | Draft | `budgetDraft` with `status`: `draft` | Shipped today |
| Approved | Approved | `total` and `categories`, with `budgetSet` other than false | Shipped today |

### Spend

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Planned | Planned | stored `status`: `planned`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Committed | Committed | stored `status`: `committed`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Paid | Paid | stored `status`: `paid`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Still to pay | Still to pay | Label for Committed, from `STAGE_LABELS`. Screens still say Committed | Label shipped; screens not built yet |

## Open

These stay open. This page does not decide them.

- **Who paid** in small-team books. A spend has no who-paid field. A book can list members as Editor or Viewer. A category can hold free-text `owner`. Accounts have an owner, but a spend has no who-paid field.
- **Live currency rates.** Build 3 has none by design. A rough rate is your last charge or a number you type.
- **Account balance rules** are an assumption until SHUAI confirms them. See [Account balances](build3-contract.md#15-account-balances-assumption-confirm-with-shuai).
