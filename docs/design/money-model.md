# Money model

Approved by the owner, 1 Jan 2027. Newest approved decision wins. Design rules: [principles](principles.md).

Each rule is **Shipped today** or **Decided, not built yet**.

## Chain

Money moves in three lists: income, budget, and spend.

- **Income:** Expected, then Received. Each entry is Repeats or One-off.
- **Budget:** Draft, then Approved. A draft changes nothing until it is approved.
- **Spend:** Planned, then Committed, then Paid.

**Left to spend** is the approved budget, minus Paid, minus Committed. Only Committed and Paid reduce Left to spend. Planned spends stay out of that figure. Income never changes the budget.

Buying on credit uses Committed. Known repeating bills stay Planned.

**Surprise:** a spend whose first stage is Committed or Paid.

**Refund** is money coming back. **Credit** is buying now and paying later. A spend is Planned, Committed, or Paid. Pending belongs to AI proposals waiting in To check.

Today AI can only propose. The owner has decided AI may later change paid spends and budgets with human approval, logged.

## Shipped today

- Income can be Expected or Received, and can move from Expected to Received.
- A period budget is unset, or set as one approved number.
- Spends are Planned, Committed, or Paid. History moves forward. A correction can move an entry back.
- Repeating bills create Planned spends.
- Left to spend leaves Planned out.
- Quick Add saves a Paid spend.
- AI proposals wait for approval. Today an AI may propose a Planned spend, Expected income, a category, an allocation, a repeating-bill draft, and a new project's budget shell.

## Decided, not built yet

- Draft budget.
- Repeating income: each period gets an Expected income entry.
- Surprise marker on a spend that starts as Committed or Paid.
- **Still to pay** as the Committed stage label. Reports already use that phrase for Committed totals. Screens still say Committed.

## Glossary

Docs use **stage**. Code fields stay as they are. Stored spends and income use `status`. MCP read tools use `status`. Exports and the compact AI context use `stage` for spends. Income in exports and the compact AI context uses `status`. Schema docs use `kind` for a spend.

### Income

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Expected | Expected | `status`: `expected` | Shipped today |
| Received | Received | `status`: `received` | Shipped today |
| Repeats | Repeats | `repeatId` is allowed on an income entry; income screens never set it | Decided, not built yet |
| One-off | One-off | Income with no `repeatId` | Shipped today |

### Budget

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Draft | Draft | No draft field. A period is unset (`budgetSet: false`) or set | Decided, not built yet |
| Approved | Approved | `total`, with `budgetSet` other than false | Shipped today |

### Spend

| Stage | Docs word | Code today | Status |
| --- | --- | --- | --- |
| Planned | Planned | stored `status`: `planned`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Committed | Committed | stored `status`: `committed`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Paid | Paid | stored `status`: `paid`; MCP `status`; export and AI context `stage`; schema docs `kind` | Shipped today |
| Still to pay | Still to pay | Label for Committed. Screens still say Committed | Decided, not built yet |

## Open

These stay open. This page does not decide them.

- **Who paid** in small-team books. A spend has no who-paid field. A book can list members as Editor or Viewer. A category can hold free-text `owner`.
- **Book currency.** Amounts on the ledger, AI tools, and native snapshots use USD today. First-run can store USD or SGD on a new book. Money formatting still uses USD.
