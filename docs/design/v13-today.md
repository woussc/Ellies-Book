# TabCheck v13 Today

Current Today contract, 28 Dec 2026. Design rules: [principles](principles.md). This file wins over older Board text for current Today. Instant or system transitions only.

## Today views

- Today has two views: **Cards** (first launch default) and **Bubbles**.
- There is no top Cards / Bubbles / Breakdown switcher.
- Press and hold the bottom **Today** tab for about 500 ms to open **Default Today view · Cards / Bubbles**, with a check on the current default. Choosing one stores `ellies-book:today-default-view` and switches immediately. Tap outside or press Esc to dismiss.
- A normal tap on Today opens Today, or returns Bubbles to Level 0 if already on Today.
- Keyboard: focus Today, then Shift+F10 or the Menu key. The same selector is in Profile → Preferences → Default Today view.
- Deep links: `fenu://today?view=cards` and `fenu://today?view=bubbles`. Retired `fenu://today?view=breakdown` opens Bubbles Level 2 when a category and bucket are given, otherwise Bubbles Level 0.
- Current until the rebuild: phone/tablet bottom tabs **Today · Plan · + · Insights · Profile**; desktop top bar Today, Plan, + and Insights, Profile top right. **+** is Quick Add. Current plan: three bottom buttons, Today, + and Plan. See [principles](principles.md).

## Bubbles

Static circle packing. Nodes stay at least 44px, with no overlap and no clipping. Connector lines appear only on Level 2.

| Level | Trigger | What you see |
| --- | --- | --- |
| 0 Overview | Open Bubbles | Left to spend in the centre (lime), categories around it, money anchors on the outer ring. Over-budget categories show a crimson minus amount. |
| 1 Summary | Tap a category | Dark category circle with four bubbles: Paid, Planned, Committed, Left. A $0 bucket stays visible as a quiet grey bubble captioned `none`. Left = category amount − paid − committed. Planned never reduces Left. |
| 2 Stream | Tap Paid, Planned, Committed, or Left | Vertical dated stream. Capsules are 56pt wide with a 22pt icon. Height is `56 + 112·t^0.6` within the stream. Left shows Budget, − Paid, − Committed, = Left. An empty bucket shows `$0` and `Nothing <bucket> in <category> yet.` with no lines. |
| 3 Focus | Tap an entry | Detail card with date, status, category, share of the bucket, cumulative progress, and Edit · Move · Delete. Delete keeps the 5-second Undo snackbar. |

Back, Esc, or the ‹ button goes up one level.

## Cards and Home Screen widgets

Cards and the iPhone Home Screen use the same snapshot from `buildWidgetSnapshotData` / `tabcheckWidgets`:

1. **Left to spend** — lime card in light mode; dark card with a lime numeral in dark mode. Daily allowance, days left, pace track. Over budget is crimson with a minus sign. Empty budget is a neutral card with an amber Start action.
2. **Spending days** — month heatmap, today outlined, future days muted.
3. **Coming up** — planned and committed items before period end, with `<sum> by <end>`.

Math: Left to spend = budget − paid − committed. Income never changes the budget. Home Screen widgets keep the Left to spend, Spending days, Coming up, Left to spend & Capture, and Lock Screen kinds, and still read the older snapshot fields, including `blocks`. The retired Budget block, Budget blocks, and Live Activity surfaces are gone. Remaining widgets reload when the app saves.

## Tokens and boundaries

- Lime `#CCF545` is only for Left to spend. Butter amber `#F5C518` is only for the main `+` / empty Start action. Vermilion is spending. Cobalt is AI / To check. Crimson is over budget.
- Cards and bubbles use elevation, not 1px outlines.
- Headings and numerals use medium weight; money uses tabular figures. Today hero amounts use `--tc-font-hero` with tabular figures, never a monospace face.
- Dark mode paints the whole app shell, including the page canvas `#0E0E10`, header, example banner, headings, and the Today extras row. Shared tokens switch at the root.
- CSS for this work uses the `.tc-` / `--tc-` prefix.
- Internal IDs stay `com.woussc.elliesbook`, `group.com.woussc.elliesbook.shared`, `ellies-book:*`, `fenu://`, `.fenu.json`, and `Fenu*` Swift names.
- Quick Add stays Paid spend only. See [Quick add](quick-add.md).
- Commercial fonts TT Norms and Montreux Grotesk are not in this public repo. The CSS stacks fall back to SF Pro and Manrope. There is no existing signed-build path that injects those fonts: TestFlight secrets cover signing only, widget fonts are the bundled Manrope and Plex files, and `.gitignore` has no private font directory. A later signed-only path would have to keep the files out of git and inject them at archive time.

## Out of scope

Onboarding, iCloud, new accounts, custom motion, and unrelated refactors.
