# TabCheck Build 3 shared contract

Path: `docs/design/build3-contract.md`
Repo: `woussc/Ellies-Book` (AGPL-3.0). Baseline: commit `410bed2`.
Status: binding for all six lanes. If the code and this file disagree, this file wins. Change it only through a PR titled `contract: …` that every lane lead reviews.

---

## 0. Header and scope

### 0.1 What Build 3 is

- Build 3 is a fresh start. It has **no Build 2 data migration**. Do not write migrators, version shims or "open old backup" paths.
  - A file without `schemaVersion: 3` is rejected with the message "This book was made by an earlier TabCheck build and can't be opened in Build 3."
  - This overrides the earlier plan line "Build 2 data and old backups still open" (`WORKSPACE_BUILD_PLAN`, step 1). The newest instruction wins.
- Currency:
  - Each book has one fixed `bookCurrency`, chosen when the book is created.
  - The default is `USD`.
  - A book created or saved in `SGD` stays `SGD`. Nothing may rewrite it to `USD`.
  - The offered majors are `USD, SGD, EUR, GBP, JPY, AUD, CAD`.
- Internal IDs are unchanged:
  - Bundle ID: `com.woussc.elliesbook`.
  - App group: `group.com.woussc.elliesbook.shared`.
  - URL scheme and MCP resource URIs: `fenu://`.
  - Swift and native types: `Fenu*`. Do not rename them.
  - Only user-visible copy changes.
- Build 3 supersedes the older "Today AI can only propose" lines in `principles.md` and `money-model.md`. Decided 2 Jan 2027: the AI may add and sort new entries by itself. Everything else it does waits for approval (§4).

### 0.2 Font rule (owner-confirmed, 2 Jan 2027)

SHUAI confirmed on 2 Jan 2027 that his font licence allows public sharing and web use. **L3** owns bundling **TT Norms** (base, `--font-base`) and **Montreux Grotesk** (hero, `--font-hero`, mostly medium weight) from `/workspace/tabcheck-style-guide/v5/fonts-local/` into the repo as web fonts (`.woff2` where possible) plus the iOS bundle, wired to `--font-base` and `--font-hero` with system fallback, and adding `fonts/README.md` noting the licence was confirmed by the owner on 2 Jan 2027. Copy font files via a plain local script; **never send font binaries to Kiro**.
### 0.3 Over-budget colour token

- `build3-tokens.css` also defines `--tc-over-budget: #C81E32;` and `--tc-on-over-budget: #FFFFFF;`.
- Every over-budget state uses `--tc-over-budget`. This covers negative Left to spend, a category over its allocation, and the over-budget status text. No code hard-codes `#C81E32`.
- Do not use `--tc-crimson` (`#9F1239`) for over-budget. It stays a brand accent.
- Swift mirrors the value as a constant `fenuOverBudget` in `FenuWidgetShared.swift` (L6).

### 0.4 One name per stage

These names are identical in code, AI tool inputs and outputs, exports, widget snapshots and docs.

| Code value | Where | Visible label |
|---|---|---|
| `"planned"` | spend | Planned |
| `"committed"` | spend | **Still to pay** (never "Committed" in UI) |
| `"paid"` | spend | Paid |
| `"expected"` | income | Expected |
| `"received"` | income | Received |
| `"draft"` | budget | Draft |
| `"approved"` | budget | Approved |

- The label map is `STAGE_LABELS` in `money-types.mjs` (§1.1). UI code imports it and never hard-codes the strings.
- `tests/money-types.test.mjs` fails if a `.tsx` file contains the visible string `Committed`.
- A spend has no `"expected"` stage. Known repeating bills stay `"planned"`.

---

## 1. Money data types and closed enums (owner: L1)

### 1.1 File layout

- `app/book/money-types.mjs` holds the runtime constants (frozen arrays), the label maps and the pure guards.
- `app/book/money-types.d.mts` holds the TypeScript interfaces below, verbatim.
- TS and TSX files import from `./money-types.mjs`.
- M0 (§6.1) creates both files from this section. L1 may add exports afterwards but may not change or remove one without a `contract:` PR.

`money-types.mjs` exports exactly:

```js
/** @typedef {"planned"|"committed"|"paid"} EntryStatus */
export const ENTRY_STATUSES = Object.freeze(["planned", "committed", "paid"]);
/** @typedef {"expected"|"received"} IncomeStatus */
export const INCOME_STATUSES = Object.freeze(["expected", "received"]);
/** @typedef {"draft"|"approved"} BudgetStatus */
export const BUDGET_STATUSES = Object.freeze(["draft", "approved"]);
/** @typedef {"spend"|"income"|"transfer"|"card_payment"} EntryKind */
export const ENTRY_KINDS = Object.freeze(["spend", "income", "transfer", "card_payment"]);
/** @typedef {"cash"|"bank"|"credit_card"|"ewallet"|"other"} AccountType */
export const ACCOUNT_TYPES = Object.freeze(["cash", "bank", "credit_card", "ewallet", "other"]);
export const BOOK_CURRENCIES = Object.freeze(["USD", "SGD", "EUR", "GBP", "JPY", "AUD", "CAD"]);
export const DEFAULT_BOOK_CURRENCY = "USD";
export const STAGE_LABELS = Object.freeze({
  planned: "Planned", committed: "Still to pay", paid: "Paid",
  expected: "Expected", received: "Received",
  draft: "Draft", approved: "Approved",
});
export const SCHEMA_VERSION = 3;
```

### 1.2 Interfaces (`money-types.d.mts`)

```ts
export declare const ENTRY_STATUSES: readonly ["planned", "committed", "paid"];
export type EntryStatus = "planned" | "committed" | "paid";          // spends only. No "expected".
export type IncomeStatus = "expected" | "received";
export type BudgetStatus = "draft" | "approved";
export type EntryKind = "spend" | "income" | "transfer" | "card_payment";
export type AccountType = "cash" | "bank" | "credit_card" | "ewallet" | "other";
export type BookCurrency = "USD" | "SGD" | "EUR" | "GBP" | "JPY" | "AUD" | "CAD";
export type CurrencyCode = string;          // ISO 4217, /^[A-Z]{3}$/. Foreign entries may use any valid code.
export type IsoDate = string;               // "YYYY-MM-DD", validated as in model.mjs validateBudget
export type IsoDateTime = string;           // full ISO 8601 with offset

export type Actor =
  | { kind: "human"; memberId: string }
  | { kind: "ai"; providerId: string; model?: string };

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;                          // see §1.5 for how it moves. credit_card: amount owed (>= 0).
  currency: string;                         // defaults to bookCurrency
  owner: { kind: "member"; memberId: string } | { kind: "name"; name: string };
}

/** Spend, transfer and card_payment rows. Stored in Book.expenses (the array name is kept on purpose). */
export interface Entry {
  id: string;
  entryKind: "spend" | "transfer" | "card_payment";
  description: string;
  amount: number;                           // ALWAYS in bookCurrency, > 0, <= 1e9, whole cents (0 decimals for JPY)
  date: IsoDate;
  categoryId?: string;                      // REQUIRED when entryKind === "spend"; MUST be absent otherwise
  status: EntryStatus;                      // transfer and card_payment are always "paid"
  history: EntryStatus[];                   // non-empty, strictly forward, last === status (as today). Correction may step back.
  isSurprise: boolean;                      // see §1.3. Always false for transfer and card_payment.
  surprise: boolean;                        // see §1.3 "Surprise mark". True only for a spend created straight at "paid".
  isNew: boolean;                           // true at creation; cleared per §4.4
  fromAccountId?: string;
  toAccountId?: string;
  // Foreign currency (§1.6). All four are absent for entries in bookCurrency.
  originalAmount?: number;
  originalCurrency?: CurrencyCode;          // must differ from bookCurrency when present
  chargedAmount?: number;                   // actual card charge, in bookCurrency
  roughRate?: number;                       // bookCurrency per 1 unit of originalCurrency
  roughRateSource?: "last_charge" | "typed";
  note?: string;
  seriesId?: string;                        // repeating bill series (existing behaviour)
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  createdBy: Actor;
}

export interface IncomeEntry {
  id: string;
  entryKind: "income";
  description: string;
  amount: number;                           // bookCurrency, > 0
  date: IsoDate;
  status: IncomeStatus;
  history: IncomeStatus[];                  // ["expected"] or ["expected","received"] or ["received"]
  repeat: "none" | "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";
  seriesId?: string;                        // set on every occurrence of a repeating income
  toAccountId?: string;
  originalAmount?: number; originalCurrency?: CurrencyCode;
  chargedAmount?: number; roughRate?: number; roughRateSource?: "last_charge" | "typed";
  note?: string;
  isNew: boolean;
  createdAt: IsoDateTime; updatedAt: IsoDateTime; createdBy: Actor;
}

export type AnyEntry = Entry | IncomeEntry;

export interface BudgetAllocation { categoryId: string; amount: number }
export interface BudgetPlan {
  status: BudgetStatus;
  total: number;
  allocations: BudgetAllocation[];
  createdAt: IsoDateTime;
  createdBy: Actor;
  approvedAt?: IsoDateTime;                 // present iff status === "approved"
}

export interface Member { id: string; name: string }

/** The Book is the existing Budget root object from model.mjs, extended. Existing fields are kept. */
export interface Book {
  schemaVersion: 3;
  bookCurrency: BookCurrency;               // fixed for the life of the book. Never edited after creation.
  members: Member[];                        // Build 3: exactly one, the owner
  accounts: Account[];
  expenses: Entry[];                        // existing array; now also holds transfers and card payments
  incomeEntries: IncomeEntry[];             // existing array
  total: number;                            // existing: the APPROVED budget. 0/unset means "no approved budget"
  categories: { id: string; name: string; amount: number }[];   // existing: APPROVED allocations
  budgetDraft?: BudgetPlan;                 // at most one. A draft changes nothing until approved.
  periods?: Book[];                         // existing period structure; each period has the same budget fields
  activityLog: ActivityEntry[];             // §4.6. Newest last. Capped at 2000 (oldest "undone" rows are dropped first).
  board?: unknown;                          // OPAQUE to L1. L3 owns the shape. L1 must preserve it byte-for-byte.
}
```

- The approved budget lives in the existing `total` and `categories` fields, so existing totals code keeps working.
- `budgetDraft` sits on whichever object (the root or a period) owns `total` and `categories`.
- A `BudgetPlan` with `status: "approved"` is only used as a snapshot inside `undoPayload` and `before`/`after`.

### 1.3 Semantics that every lane relies on

**Stage chain**

- Spend: `planned → committed → paid`. Forward moves append to `history`. A correction may move an entry back, and it is logged as such.
- Income: `expected → received`.
- Budget: `draft → approved`.

**Left to spend**

- Formula: `approved budget − Σ paid − Σ committed`.
- The sums include **only** entries where `entryKind === "spend"` and the date falls in the period.
- Planned spends, income, transfers and card payments are never included.
- If there is no approved budget, `left` is `null`. The UI shows "Set a budget".
- `left` may be negative. It is then shown as "−$12.00 over" in `--tc-over-budget`.
- The sums use `Entry.amount`, which is in `bookCurrency` (§1.6).

**Category totals**

- Same rule as Left to spend: spend kind only, `paid` and `committed` only.
- They are computed by `totals()` in `model.mjs`.

**Income**

- Income never changes the budget or Left to spend.
- Repeating income creates one `expected` `IncomeEntry` per period occurrence.
- Occurrences are idempotent on the key `${seriesId}:${date}`, as for repeating bills.

**Surprise**

- On creation of a `spend`, `isSurprise = (history[0] !== "planned")`.
- It is set once and never recomputed by later stage moves.
- A human editing the amount or category does not change it.
- Income, transfers and card payments are never surprises.

**Surprise mark (`surprise`, SHUAI decision, 1 Jan 2027)**

- `surprise: boolean` is a separate closed field on a spend. It is not the same as `isSurprise` above, which also flags a spend created at `committed`. The two rules differ, and the Design Lead decides whether `isSurprise` is retired.
- A spend recorded with no earlier stage (created straight at `paid`, never `planned` or `committed`) is marked `surprise: true`.
- A spend that starts as `planned` or `committed`, or moves `planned` → `paid` or `committed` → `paid`, has `surprise: false`.
- It is set once, in `addEntry`, and is never recomputed by stage moves, edits or part payments (a part payment copies the bill's value). Transfers and card payments are always `false`.
- It is saved with the book (`serializeBook` and `parseBook`, so library, JSON backup and device store keep it). A value that is present must be a boolean. Rows saved before the field existed have no value and stay valid.
- Scope: data only in L1. The surprise badge in the UI belongs to L4/L3.

**Transfers and card payments**

- They are **not** spends.
- They do not count against Left to spend, category totals, Coming up or the spending timeline's spend totals.
- They appear in the breakdown stream under their own filter chip "Transfers".

| `entryKind` | Required | Forbidden |
|---|---|---|
| `transfer` | `fromAccountId` and `toAccountId`, different, both existing | `categoryId` |
| `card_payment` | `fromAccountId` (type ≠ `credit_card`), `toAccountId` (type = `credit_card`) | `categoryId` |

- Both always have `status: "paid"` and `history: ["paid"]`.
- A `spend` may have `fromAccountId`, `toAccountId` or neither. It may have `fromAccountId` and no `toAccountId`.
- An `income` entry may have `toAccountId`.
- New entries default `fromAccountId` to the last-used account (L1 UI). An entry with no account is allowed and shows "No account".

**Coming up (still to pay)**

- The total is the sum of `committed` spends.
- The list is sorted by `date` ascending.
- `planned` spends due within 14 days appear under a separate muted "Planned" sub-list. They are **not** summed.

### 1.4 Budget draft rules

- `setBudgetDraft` (AI tool `set_budget_draft`) creates or replaces `budgetDraft`. It changes no total.
- `approveBudgetDraft` (`approve_budget_draft`) copies the draft into `total` and `categories`, sets `budgetSet: true`, deletes `budgetDraft` and logs the approval time in the event. A category the draft does not mention is approved at 0.
- `discardBudgetDraft` (`discard_budget_draft`) deletes an unapproved draft. It does not touch the approved budget, entries or the activity log.
- **Open question for SHUAI:** the source text names both `discard_budget_draft` and `delete_budget_draft`. `budget-draft-model.mjs` exports `deleteBudgetDraft` as the same function as `discardBudgetDraft`. Pick one name and the other export is removed in a `contract:` PR.

### 1.5 Account balances (ASSUMPTION, confirm with SHUAI)

The source text for this section was not in the bundle L1 was built from. L1 implemented the rule below in `accounts-model.mjs` (`applyEntryToAccounts`) and `model.mjs` (`settleAccounts`). If SHUAI decides otherwise, change it here and in those two functions.

- Only money that has moved changes a balance: a `paid` spend, a `received` income, a `transfer` and a `card_payment`. `planned` and `committed` spends and `expected` income change nothing.
- `cash`, `bank`, `ewallet` and `other`: `balance` is money held. A paid spend lowers it. Received income raises it.
- `credit_card`: `balance` is the amount owed, never below 0. A paid spend on the card raises it.
- `transfer`: lowers `fromAccount` by the amount and raises `toAccount` by it.
- `card_payment`: lowers the source balance and lowers the card's owed amount by the amount. A payment above what the card owes is refused.
- Moving a spend from `committed` to `paid` applies it. Editing, removing or restoring a paid entry reverses the old effect and applies the new one. Undoing a payment reverses it, and a card's owed amount stops at 0.
- A book with no accounts changes nothing. An entry with no account moves no balance and shows "No account".
- An account in a currency other than `bookCurrency` refuses entries, because `Entry.amount` is always in `bookCurrency`.

### 1.6 Currency and foreign entries

- `bookCurrency` is set when the book is created and is never rewritten. `blankBudget` defaults it to `USD`. A book saved as `SGD` reads back as `SGD` through the book, library, JSON backup and device store.
- `Entry.amount` is always in `bookCurrency`. Foreign fields are all absent for an entry in `bookCurrency`.
- `resolveRoughRate(book, originalCurrency, typedRate?)` returns `{ rate, source }`:
  1. The newest entry (latest date, then latest position) in that currency with a `chargedAmount` gives `chargedAmount / originalAmount`, source `"last_charge"`.
  2. Otherwise the typed rate, source `"typed"`.
  3. Otherwise it throws. There is no online FX lookup.
- `entry.amount = chargedAmount ?? round(originalAmount x roughRate)`. Unconverted foreign cash counts at `roughRate`. `foreignAmount()` and `addEntry()` do this.
- JPY has 0 decimals. The other offered currencies have 2. Amounts are rounded with `roundMoney(value, currency)`.

### 1.7 Schema version and loading

- Every book carries `schemaVersion: 3`. `blankBudget()` writes it and `validateBudget()` requires it.
- A saved book, library, JSON backup or device store without it is refused with the exact text in section 0.1. The constant is `EARLIER_BUILD_MESSAGE` in `money-types.mjs`. The refusal leaves the stored file untouched.
- Only a value that looks like a book (it has an `id`) gets this message. Anything else gets the usual "could not read" error.
- The app shell (L3) must catch this error on start and show the message with a way to download the old file. L1 never deletes or rewrites it.

## 2. Node and grid model (owner: L3)

### 2.1 Types (`app/book/node-model.mjs`, with `.d.mts`)

```ts
type NodeSize = "circle" | "pill" | "s2x2" | "m4x2" | "l4x4" | "strip" | "full"; // closed
type NodeKind =                                                                    // closed
  | "left_to_spend"   // has a "+" action (add spend)
  | "coming_up"       // still to pay
  | "category"        // one category, config.categoryId
  | "income_month"
  | "ai_inbox"
  | "spending_days"   // optional
  | "chart_trend" | "chart_breakdown" | "chart_pace"; // former Insights charts, addable

interface NodeLayout { col: 0|1|2|3; row: number; size: NodeSize }
interface BookNode extends NodeLayout {
  id: string;                        // stable, e.g. "node_<ulid>"
  kind: NodeKind;
  widgetable: boolean;               // derived from size, never stored independently
  config: Record<string, unknown>;   // kind-specific, JSON-safe
}
```

- `widgetable` is `true` for `circle | s2x2 | m4x2 | l4x4` and `false` for `pill | strip | full`. Export `isWidgetable(size)`. Persisted nodes are re-derived on load.
- Each `NodeKind` declares its allowed sizes in a `NODE_SIZES` map. Sizes outside the map are rejected. Unknown `kind` or `size` fails validation and is dropped with a log line.
- The first five kinds are the default starter set. Charts and `spending_days` are offered in the "Add node" sheet only.

### 2.2 Grid and Arrange rules

- **Columns:** 4 on phone. Tablet (768) and desktop (1440) scale the same 4 columns to a wider container, and there is no 5th column. Size units: `circle`/`pill` = 1 col, `s2x2` = 2×2, `m4x2` = 4×2, `l4x4` = 4×4, `strip` = 4×1, `full` = 4×N (full height of the view).
- **Gravity:** after every move, resize, add or remove, nodes pack upward into empty cells. `row` is recomputed deterministically (sort by row, col, then id). It is a pure function in `node-layout.mjs`, unit-tested.
- **Reflow:** expanding a node pushes its neighbours aside with a spring animation (iOS Home Screen style). `prefers-reduced-motion` gives a 120 ms fade instead.
- **Arrange mode:** dragging a node body moves it. Dragging the bottom-right corner resizes it live, snapping through the sizes allowed for that kind. Each node shows a size label (for example `M · 4×2`) and a **Widgetable** badge when `widgetable` is true.
- **Accessible fallback:** every node has a "Sizes" menu (long-press or the Arrange toolbar) listing allowed sizes. It is keyboard and VoiceOver operable and gives the same result as dragging.
- **Over-budget colour:** `#C81E32`. `--tc-status-over-fg` already carries this value, so the over-budget state MUST use `--tc-status-over-fg` and no other token. L3 must not retarget `--tc-crimson` (`#9F1239`) to it.

### 2.3 Navigation and chrome

- No solid top bar. The AI corner sits top-left and doubles as the inbox badge. The book switcher is centred. Profile is top-right.
- Bottom bar has three items.
  - **Today:** tap opens Today. Hold switches Cards/Bubbles.
  - **`+`:** tap adds a spend. Hold offers budget or income.
  - **Plan.**
- The Insights tab is removed. Its charts become `chart_*` nodes.
- **3-tap max:** Left to spend → dated breakdown stream (category filter chips) → entry focus card. Contract for the stream is in §4.

### 2.4 Fonts (L3)

As stated in §1: L3 bundles TT Norms (`--font-base`) and Montreux Grotesk (`--font-hero`, mostly medium weight) from `/workspace/tabcheck-style-guide/v5/fonts-local/` into the repo as `.woff2` where possible, plus the iOS bundle, with system fallback.

- Copy with a plain script (`scripts/copy-fonts.mjs`). Font binaries are never sent to Kiro.
- `fonts/README.md` states that the owner confirmed the licence allows public sharing and web use on 2 Jan 2027. It also states that the fonts are not covered by the repo's AGPL-3.0.
- `tabcheck-tokens.css` currently defines `--tc-font-hero` and `--tc-font-base`. L3 adds `--font-hero` and `--font-base` as the public names and keeps the `--tc-*` names as aliases so nothing else breaks. L3 also rewrites the header comment ("never bundle in shared zips"), which is now false.

---

## 3. AI tool and permission API (owner: L2)

### 3.1 Tool list

I could not read `mcp-protocol.mjs` or `agent-proposal-model.mjs` while writing this. **L2's first commit** diffs this list against the tool array and proposal kinds in those files. Existing names win, and renaming is forbidden. Rows marked NEW are additions.

| Class | Tool | Status |
|---|---|---|
| Read | `get_book_summary`, `get_left_to_spend`, `get_budget`, `list_entries`, `list_categories`, `list_accounts`, `list_income`, `list_nodes`, `get_activity_log` | Existing names win. Add any missing as NEW. |
| Write (proposal) | `propose_spend` (Planned), `propose_income` (Expected), `propose_category`, `propose_allocation`, `propose_repeating_bill`, `propose_project_shell` | Existing (matches today's shipped proposal kinds) |
| Write (proposal) | `propose_entry_edit`, `propose_budget_change` | NEW. Approval required. |
| Write (direct) | `add_entry`, `categorise_entry` | NEW. Autonomous, logged. |

There is no delete, export, member or access tool. Those names are also in the never-list below.

### 3.2 Permission tiers

```ts
type PermissionTier = "autonomous" | "ask" | "never";
export const NEVER_ACTIONS = ["delete_book","change_members","change_access","export_data"] as const;
```

| Action | Tier | Behaviour |
|---|---|---|
| Add new entry | autonomous | Written immediately, logged, 1-tap Undo |
| Sort or categorise a *new* entry | autonomous | Same |
| Modify an existing entry | ask | One fixed AI action card (Approve / Undo) |
| Any budget change | ask | Same card. Never eligible for "always allow". |
| Any amount change | ask | Same card. Never eligible for "always allow". |
| Delete a book, change members or access, export data | never | Hard-blocked in code (`assertNotNever(action)` before dispatch) and in unit tests. |

- **One card:** `ai-action-card` is the only approval UI. It shows who, what, before, after, Approve and Undo. No other approval surface.
- **"Always allow this":** offered after repeated approvals of the same small change. The offer is gated by `!amountChanged && !budgetChanged`. The repeat threshold defaults to 3 (assumption, set in `PERMISSION_DEFAULTS`). Rule shape: `{ id, actionKind, scope, createdAt }`. Rules are revocable in settings.
- **Tests (new `tests/ai-permissions.test.mjs`):** every never-action throws. An amount or budget change never matches an always-allow rule, even when forged. The `mcp-protocol` surface exposes no never-tool.

### 3.3 Activity log entry

```ts
interface ActivityEntry {
  id: string;
  at: string;                                  // ISO 8601
  actor: { type: "human" | "ai"; label: string };
  tier: "autonomous" | "approved" | "human";
  action: string;                              // e.g. "entry.add", "entry.edit", "budget.set"
  target: { kind: "entry"|"budget"|"category"|"income"|"node"; id: string };
  before: unknown | null;
  after: unknown | null;
  amountChanged: boolean;
  budgetChanged: boolean;
  proposalId?: string;
  undoPayload: UndoPayload | null;             // null only for entries that cannot be undone
  undoneAt: string | null;
}
interface UndoPayload {
  op: "remove_entry" | "restore_entry" | "restore_budget" | "restore_category" | "restore_income";
  targetId: string;
  snapshot: unknown;                           // the before-state needed to reverse the action
}
```

- **Undo:** a 5 s toast after each action, plus a persistent Undo in the log. If the target changed after the entry was logged, Undo becomes an `ask` card instead of silently overwriting.
- Model lives in `activity-model.mjs` (L2).

### 3.4 Siri and App Intent

The phrase is exactly `"Left to spend"`. L2 owns the wording constant (`SIRI_LEFT_TO_SPEND`). L6 uses it in `FenuAppIntents.swift` and keeps the `Fenu*` type names.

---

## 4. Breakdown stream, Onboarding and iOS Widget contracts

### 4.1 Breakdown stream (owner: L4, v13 board 02)

- Fixed-width capsules. Capsule height scales with the amount, clamped to min and max (constants in `breakdown-model.mjs`). A 1.25pt connector line links capsules along the money chain.
- **Entry entry point:** Left to spend opens the stream. It is a dated list with category filter chips (multi-select, "All" default). Tapping a capsule opens the entry focus card.
- **Entry focus card:** 4 tiles (amount, date, category, account or source), a progress bar (Planned → Committed → Paid), and Edit / Move / Delete. Delete shows a 5 s undo toast and writes an `ActivityEntry` with `undoPayload`. Human edits use the same log as §3.3.
- **Export surface (for L3 to mount):** `<BreakdownStream book filter onClose/>` and `<EntryFocusCard entryId/>`. They take data via props, so L3 does not import internals.

### 4.2 Onboarding (owner: L5, max 4 pages)

1. **Profile:** `"Just me, one income"` | `"Couple or family"`.
2. **Priority categories and accounts.** Account = `{ name, type, balance, owner }` (`type` from L1's closed enum in §1). Skipping creates one default cash account.
3. **Starter nodes:** the five first nodes from §2, toggleable.
4. **Connect AI:**
   - *Continue with OpenRouter* via PKCE (`ai-oauth-pkce.mjs`, owned by L2, consumed by L5). Also enabled on iOS if the `fenu://` return works. No hosting.
   - Apple on-device AI on supported iPhones.
   - Paste a key.
   - A data-consent line shows before anything is sent.
   - With no AI connected, the same chat asks fixed questions.
- **Export:** `<OnboardingFlow onDone(bookSeed)/>`. It returns a seed and never writes the book itself. L3 passes the seed to L1's creation function.

### 4.3 iOS widgets = nodes (owner: L6)

| Node size | WidgetKit family |
|---|---|
| `circle` | `accessoryCircular` |
| `s2x2` | `systemSmall` |
| `m4x2` | `systemMedium` |
| `l4x4` | `systemLarge` |

- `pill`, `strip`, `full` produce no widget. Source of truth is `isWidgetable()` from §2.
- The Left to spend widget's `+` opens add spend through `fenu://add-spend`. `systemSmall` and accessory families support only one tap target (`widgetURL`), so on those the whole widget opens add spend. `systemMedium` and `systemLarge` use a `Link` on `+`.
- **Keep unchanged:** `com.woussc.elliesbook`, `group.com.woussc.elliesbook.shared`, the `fenu://` scheme, and `Fenu*` names.

---

## 5. File ownership matrix (6 lanes)

**Rules.** A file has one owner. A file not listed under any lane belongs to L3 (residual rule). `.d.mts` files follow their `.mjs`. Lane-owned `tests/*` follow the module they test. Contract amendments go through SHUAI only.

| Lane | Owned Existing Files | Owned New Files | Shared Wiring (if any) & Rule |
|---|---|---|---|
| **L1 core (money, data)** | `model.mjs`, `income-model.mjs`, `part-payment-model.mjs`, `payment-split.mjs`, `repeat-model.mjs`, `carryover-model.mjs`, `finance-id-model.mjs`, `book-persistence-model.mjs`, `book-persistence.mjs`, `library-model.mjs`, `draft-queue-model.mjs`, `receipt-transaction.mjs`, `receipt-model.mjs`, `receipt-files.mjs`, `receipt-storage.ts`, `statement-{data,model,parse,pdf,storage}.mjs`, `folio-export.mjs`; tests for the same (`book-model`, `budget-domain`, `income-model`, `finance-id`, `finance-export`, `book-persistence`, `repeat-model`, `carryover-model`, `entry-date`, `library-model`, `draft-queue-model`, `receipt-*`, `statement-*`); `docs/design/money-model.md`, `docs/DEVELOPMENT.md`, `docs/design/build3-contract.md` | `accounts-model.mjs`, `currency-model.mjs`, `budget-draft-model.mjs` (+ `tests/` for each) | `tests/repo-contracts.test.mjs`: **L1 edits first** (data and CI contracts). |
| **L2 AI and permissions** | `mcp-protocol.mjs`, `agent-proposal-model.mjs`, `agent-proposal-store.mjs`, `agent-input-model.mjs`, `agent-input-sheet.tsx`, `activity-model.mjs`, `ai-*.{mjs,ts,tsx,css}` (all `ai-` files), `ask-your-ai.{tsx,css}`, `auto-sort*` (`.mjs`, `.tsx`, `.css`), `receipt-ai-model.mjs`, `receipt-ai-scan.tsx`, `desktop-mcp-bridge.mjs`, `native-mcp.ts`, `labs-mcp.tsx`, `connect-page.css`, `FenuMcpAccessGate.swift`, `FenuDirectSession.swift`; tests `agent-*`, `ai-*`, `mcp-*`, `auto-sort`, `labs-mcp`, `receipt-ai`; `docs/guides/ask-ai.md`, `docs/design/principles.md` | `ai-action-card.tsx` + `.css`, `ai-permissions.mjs`, `use-activity-log.ts`, `tests/ai-permissions.test.mjs`, `tests/activity-log.test.mjs` | Exports `<AiActionCard/>`, `useActivityLog()`, `usePermissions()`. **L3 mounts them in `budget-app.tsx`.** L2 never edits the shell. |
| **L3 shell, nodes, tokens, fonts** | `budget-app.tsx` (**sole owner**), `tabcheck-tokens.css`, `board-*` (`cards`, `grid`, `heading`, `hero`, `provenance`, `model`), `folio-*`, `canvas-model.mjs`, `customization-model.mjs`, `use-folio-drag.ts`, `use-book.ts`, `workspace*.css`, `tabcheck-{today,brand,icons}*`, `today-view-switcher.tsx`, `period-switcher.tsx`, `project-switcher.tsx`, `quick-add*`, `capture-sheet.*`, `insights-summary.*`, `signal-*`, `income-page.tsx`, `income.css`, `account-pages.*`, `library-pages.tsx`, `apple-system.css`, and all other app/book files not listed for another lane (residual rule); tests `board-*`, `folio*`, `tabcheck-*` (except widget-layout), `bold-ia-*`, `rendered-html`, `quick-add*`, `app-reachability`; `docs/design/{board-grid,information-architecture,quick-add}.md` | `node-model.mjs`, `node-layout.mjs`, `node-grid.tsx` + `.css`, `node-card.tsx`, `nodes/*.tsx` (one per `NodeKind`), `bottom-bar.tsx`, `top-chrome.tsx`, `fonts/**` (incl. `README.md`), `scripts/copy-fonts.mjs`, `tests/node-model.test.mjs`, `tests/node-layout.test.mjs`, `tests/fonts.test.mjs` | `tests/repo-contracts.test.mjs`: **L3 edits after L1** (tokens, fonts; append new `test()` blocks, do not touch L1's). `budget-app.tsx` mounts `<AiActionCard/>` (L2), `<BreakdownStream/>` and `<EntryFocusCard/>` (L4), `<OnboardingFlow/>` (L5). |
| **L4 breakdown stream** | `spending-timeline.{tsx,css}`, `spending-timeline-model.mjs`, `provenance-model.mjs`, `pay-part-sheet.{tsx,css}`, `repeat-entry.{tsx,css}`; `tests/spending-timeline.test.mjs`; `docs/design/v13-today.md` | `breakdown-stream.tsx` + `.css`, `breakdown-model.mjs`, `entry-focus-card.tsx` + `.css`, `tests/breakdown-stream.test.mjs` | Exports props-only components (§4.1). No edits to `budget-app.tsx`. |
| **L5 onboarding** | `first-run-model.mjs`, `first-run-setup.{tsx,css}`, `budget-start-review.tsx`, `tests/first-run.test.mjs` | `onboarding-flow.tsx` + `.css`, `onboarding-model.mjs`, `apple-on-device-ai.ts`, `ios/App/App/FenuOnDeviceAI.swift`, `tests/onboarding.test.mjs` | Exports `<OnboardingFlow/>`. Consumes L2's OAuth and key APIs through imports only. `FenuOnDeviceAI.swift` is registered by L6 (below). |
| **L6 iOS, widgets, CI** | `ios/App/App/{AppDelegate,FenuAppIntents,FenuBookFileStore,FenuNativePlugin,NativeBridgeViewController,SceneDelegate}.swift`, `AppTests/*`, `CapApp-SPM/*`, `FenuShare/ShareViewController.swift`, `FenuWidgets/FenuWidgets.swift`, `Shared/*`, `native-plugin.mjs`, `native-system.ts`, `native-status-model.mjs`, `native-intake-model.mjs`, `platform.ts`, `tests/{native-status,platform,tabcheck-widget-layout}.test.mjs`, `.github/workflows/ios-build.yml`, `docs/{ios,testflight}.md` | `FenuWidgets/NodeWidgetEntry.swift`, `tests/widget-families.test.mjs` | `ios/App/App.xcodeproj/project.pbxproj` is append-only shared. Edits go in merge order L3 (font resources), L5 (`FenuOnDeviceAI.swift`), L6, and each rebases. L6 registers `FenuOnDeviceAI` in `NativeBridgeViewController.swift` (one line). |

**Unassigned by design:** `docs/proof/**`, `docs/PREVIEW-DEPLOY.md`, `docs/STAGE-4-SHARED-AND-CLOUD.md`, `docs/stage1-harness.md`. Nobody edits these in Build 3.

---

## 6. Merge order and verification contract

### 6.1 Merge order

1. **L1.** The other lanes call L1's types and functions (accounts, currency, draft budget, entry creation). L1 also lands its `repo-contracts.test.mjs` changes first so later lanes rebase onto them.
2. **L2, L4, L5** (any order, all independent of each other). Each only exports components, hooks and models and touches no shared shell file. L4 and L5 depend on L1's data shapes. L5 depends on L2's `ai-oauth-pkce.mjs` API, which L2 must not change.
3. **L3** (last of this group). It mounts the L2, L4 and L5 exports in `budget-app.tsx`, so their files must exist. It adds its `repo-contracts` tests after L1's and appends font resources to `project.pbxproj`. Development of L2 to L5 runs in parallel against the signatures in §3 and §4.
4. **L6.** Widgets need the final `NodeSize` and `isWidgetable()` from L3, the Siri wording from L2, and a stable `project.pbxproj`. It also registers L5's Swift plugin.

After each merge, the next lane rebases and re-runs `pnpm run verify` before merging.

### 6.2 Verification

- **Per PR:** `pnpm run verify` is green. It is the local gate and must pass before any merge.
- **CI checks:** every job in `.github/workflows/ci.yml` (build-and-test ("Lint, build & test"), visual-screenshots ("Playwright visual screenshots (1440 / 768 / 390)")) and `.github/workflows/ios-build.yml` (ios-simulator-build ("Unsigned iOS Simulator build")) must pass.
- **Lane-specific proofs:**
  - L1: money-chain tests pass (`tests/money-chain.test.mjs`). A Build 2 file is **rejected** with the exact §0.1 message (`tests/book-persistence.test.mjs`, `tests/money-chain.test.mjs`). This replaces the earlier "Build 2 backup-open test" line, because Build 3 has no old-backup path (§0.1). A book saved as SGD round-trips as SGD. A transfer and a card payment leave `totals()` and Left to spend unchanged.
  - L2: `tests/ai-permissions.test.mjs` proves the never-list and the amount/budget exclusion from "always allow".
  - L3: `tests/node-layout.test.mjs` (gravity, reflow, resize snapping), `tests/fonts.test.mjs` (font files exist, `fonts/README.md` states the 2 Jan 2027 licence confirmation, no font binary outside `fonts/` and the iOS bundle).
  - L4: `tests/breakdown-stream.test.mjs` (filter chips, 5 s undo).
  - L5: `tests/onboarding.test.mjs` (max 4 pages, skip creates one default cash account, consent line precedes any send).
  - L6: `tests/widget-families.test.mjs` (size-to-family mapping, `fenu://add-spend`, internal IDs unchanged) and the `ios-build.yml` build.
- **Manual (per `principles.md`, no new browser tests):** SHUAI checks the twelve everyday moments on a phone or mockup before Build 3 goes to TestFlight.
