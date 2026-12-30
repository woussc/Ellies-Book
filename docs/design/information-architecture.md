# Information architecture

TabCheck’s approved direction is **Bold**. This document locks the destination IA and the Human-Shoe QC checklist. Phase 1 cleaned labels, Board clutter, Settings placement, and the live-audit bugs. Phase 2 ships the `Today · Plan · + · Insights` navigation rebuild.

## Approved Bold IA

Primary destinations: **Today · Plan · + · Insights**, with a raised centre **+**.

### Today (replaces Board)

Today is the glanceable home. v13 Today has two views, **Cards** and **Bubbles**, switched by holding the Today tab. See [v13 Today](v13-today.md).

- **Cards:** Left to spend, Spending days, and Coming up, matching the Home Screen widgets
- **Bubbles:** overview, category summary, dated stream, and entry focus
- Capture, To check, Ask your AI, and the backup nudge stay reachable on Today

Today stays calm. AI services, Legend, provider keys, and Labs MCP do not sit on this canvas.

### Plan

Plan is budget planning only:

- Period budget
- Category allocations
- Bills still to pay (**Committed**)
- Planned spends (**Planned**)
- Income streams
- Carry-over and repeats

**Plan** never means the Free/Pro tier. That tier is **Subscription**.

### + (centre Quick Add)

The centre **+** is till-first Paid spend capture. See [Quick add](quick-add.md).

- Paid spend only
- Optional note
- Stay on the current screen
- Bottom Undo snackbar in the thumb zone, above the bottom navigation, with safe-area padding
- Changing tabs dismisses the snackbar

### Insights

Insights is the look-back surface:

- Full History/Entries list, with filters collapsed by default so entries appear above the fold
- Simple spending trends
- One primary **Share snapshot** button for BYO-AI (Claude / ChatGPT / Grok)

The single AI door uses **Ask your AI** on Today and **Share snapshot** on Insights.

### Settings (behind the top-right profile avatar)

Settings holds secondary and account tools:

- Books and Backup/Restore JSON
- **Subscription** (Free/Pro)
- Check-ins
- Capture sources
- Activity / audit log
- **AI services** (Add AI service: Gemini, Grok, Muse)
- **Labs** (collapsed Desktop LAN MCP)
- **Legend** (stage definitions)
- **Thanks to early testers** (buy-once, local-first credit for TestFlight co-builders)

Nothing that leaves Today is deleted; it moves behind the avatar or into the ••• menu.

## Naming and copy contracts

- Remaining budget is always **Left to spend**. Never “Left to commit”, “Room left”, or mixed leftover-budget variants.
- **Plan** means budget planning only. Free/Pro is **Subscription**.
- One primary AI action label: **Ask your AI** on Today, **Share snapshot** when exporting. Preview lives inside that Ask your AI sheet. The hero keeps one AI action.
- Paid spends, bills still to pay (Committed), and planned spends stay clearly separated.

## Human-Shoe QC Checklist

Walk these journeys on a phone-width screen before calling a change done. Geometry checks are not a substitute.

### Six core journeys

1. **First 60s onboarding clarity.** A new visit can set a monthly budget, see **Left to spend**, and know where to log the first spend without hunting.
2. **3-second coffee at the till.** `+` → amount → category → Save → bottom Undo. A first coffee must never land silently in Home & bills.
3. **Sunday “am I okay?” check-in.** **Left to spend** and pace are immediate. No hunting through tools or secondary pages.
4. **Oops / edit / undo.** Undo sits in the thumb zone, clears when the tab changes, and a row is easy to edit.
5. **Upcoming bills and planned spends.** Committed bills and Planned spends stay clearly separate from Paid spends.
6. **BYO-AI snapshot share.** One obvious door: **Ask your AI** or **Share snapshot**. No scattered AI doors.

### Structural hygiene

- One clear job per tab
- One primary action per screen
- Every interactive control is at least 44×44px
- Zero duplicate concepts (one leftover-budget name, one Plan meaning, one AI door, one category summary)
- Clear empty, loading, error, and undo states

## Phase split

- **Phase 1 (this slice):** lock this document; Board ••• menu; move Connect and Legend into Settings; copy contracts; category detail title with one summary and one entries list; Quick Add first-spend category; bottom Undo snackbar.
- **Phase 2:** rebuild navigation to `Today · Plan · + · Insights`, with Recent spends on Today, Plan commitments, and collapsed Insights filters.
