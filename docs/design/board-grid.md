# Board card grid

Current until the rebuild: held Board rearrange editor. Live Today: [v13 Today](v13-today.md). Design rules: [principles](principles.md).

The Board lays cards out on square slots, like iOS Control Center and the Home Screen widget grid. Apple's own implementation is not public; this follows its published sizing rules.

- **Slots:** 4 columns on phone, 8 on tablet, 12 on desktop, 16px gaps. A slot is square; its side comes from the available width.
- **Five fixed sizes:** every card is one of these and nothing else.

| Size | Slots | iOS widget family | Template |
| --- | --- | --- | --- |
| Icon | 1 x 1 | `accessoryCircular` | glyph |
| Pill | 2 x 1 | `accessoryRectangular` | glyph, name, one value |
| Small | 2 x 2 | `systemSmall` | name, headline figure, bar |
| Medium | 4 x 2 | `systemMedium` | Small plus a short list |
| Large | 4 x 4 | `systemLarge` | Small plus a longer list |

- **One template per size.** Content never changes a card's frame. Lists show as many rows as the frame holds and end with "N more".
- **Money never clips.** A figure too long for its frame shrinks to fit; a row whose name and amount do not fit on one line puts the amount on a second line.
- **Taps.** A category card opens its category when tapped, like every other card. Small and larger category cards also have an outlined + button that logs a Paid spend. Icon and Pill cards open the category. Cards no longer have a per-card chart picker; charts stay inside the opened card.
- **Locked 16 Dec 2026.** Tapping a Board category card opens that category. The card's outlined + button logs a spend. Quick Add is Paid spend only: no stage picker and no Spend/Income toggle. See [Quick add](quick-add.md).
- **Locked 24 Dec 2026 — Category detail.** An opened category is titled with the category name. It shows one summary (Allocation, Paid, Committed, Left to spend) and one entries list, without repeating Spending, Paid, Committed, or Entries tiles.
- **Locked 20 Dec 2026.** The primary remaining-budget number is labelled **Left to spend**. Board cards, Plan, Check-ins, and related copy use that name. Internal identifiers, storage keys, and App Intent symbol names stay unchanged.
- **Locked 21 Dec 2026 — Board hero (Direction B).** The Board opens with one glanceable hero above the category grid. The compact heading shows the period and book once, and keeps a named project when that name is distinct from the period (`Tokyo Trip · Dec 2026 · Home`). The hero’s left column is **Left to spend**, a bold remaining figure, and `of $X · $Y spent` (spent = Paid + Committed). After a Quick Add save or Undo, that remaining figure counts to the new amount and a spend delta such as `−$12.40` sits beside it while Left to spend stays at or above zero. Over-budget and unset heroes keep a static figure and hide the delta. `prefers-reduced-motion: reduce` jumps to the new figure and skips the delta motion. The right column is a pace ring: spend arc, orange today tick on an active period, and a two-line centre on an active period (bold day count over `days left` / `day left`). Closed, upcoming, ended, and unset rings wrap `Month closed`, `Upcoming`, `Period ended`, or `No budget` inside the ring. Inside the card, a pace pill (`$X/day pace`, or `Over by $X` with an icon when over budget) and **Ask your AI** sit in a wrapping action row of matching pill height. Preview lives inside the Ask your AI sheet. A one-line pace verdict sits under the pills. A **Categories** heading beside the category cards keeps one **•••** overflow menu (**More tools**) for Check-ins, Capture, To check, and Edit layout. Check-ins and Ask your AI are not stacked as full cards above the category grid. The hero is hidden while editing layout, and it is not a Board card (`data-board-card` stays on the grid).
- **Locked 24 Dec 2026 — Bold IA Phase 1.** Board secondary tools sit in the **•••** menu. AI services, provider keys, Labs MCP, and Legend live in Settings behind the profile avatar. See [Information architecture](information-architecture.md).
- **Locked 21 Dec 2026 — Calm backup nudge (PR #113).** After unsaved changes, a quiet inline nudge mounts below the Board hero and above Categories. It offers **Save backup** and **Later**, each with a 44px tap target. The nudge is page content, not a modal, so it never blocks quick add. Sample and uncreated books stay quiet. The nudge is hidden while editing layout.
- **Locked 21 Dec 2026 — One-step first run (PR #115).** A brand-new visit shows one card asking "What's your budget for <Month>?". The focused decimal input takes a single monthly amount, with a locale-aware USD/SGD default (`en-SG` → SGD, otherwise USD). Bottom nav and avatar chrome stay hidden. Invalid amounts show inline validation. Quiet **Try sample book** and **Restore backup** hatches keep 44px tap targets. Opening the Board uses that amount as **Left to spend**. Adding a later book still uses the Book / Project / Categories setup.
- **Allowed sizes per card.** Budget is Medium or Large only. Planned and Income stop at Medium.
- **Default layout.** Until someone arranges the Board, each card takes the size its content fills (a list only when it has entries, Large only with four or more) and the sizes are picked together so the cards tile a solid block with no empty slot on that screen. Sizes a person chose are never changed. Only those chosen sizes are stored: after a move or a resize the cards nobody sized re-fit around them, so the block stays solid wherever the fixed sizes allow it.

A category card opens its category when tapped, like every other card; its outlined plus button logs a spend. The Large Budget card lists all five lines (Paid, Committed, Planned, Approved, Forecast) on every screen. The Medium Budget card lists Paid, Committed, Planned and Forecast, with Approved under Left to spend. A Small category card with entries shows their count beside its allowance.
- **Saved as order plus size** (`board.folio.grid`), not x/y per screen. Positions are packed first-fit from that order on every screen width, so gaps close and one layout serves phone, tablet and desktop. Older saved layouts keep their reading order.
- **Editing:** drag (hold first on touch) to move; the corner handle snaps to the nearest allowed size, and a tap on it steps to the next. Arrow keys move, Shift+arrow resizes. Layout edits never change money.

Code: `app/book/board-grid.mjs` (sizes, packing, persistence; packing uses the collision helpers from `react-grid-layout`), `app/book/board-cards.tsx` and `board-grid.css` (cards and editing). The widget extension in `ios/App/FenuWidgets` uses the same family names.
