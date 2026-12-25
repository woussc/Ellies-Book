# Quick add

TabCheck is a till-first budget book. Logging a spend is the fastest thing in the app.

The approved direction is **Bold**: a keypad sheet over whatever screen you are on, with the category-card shortcut from the Odd exploration folded into the same sheet. Safe (a reordered form page) is not the main path.

## Locked 16 Dec 2026

Quick Add is Paid spend only. The sheet has no Planned/Committed/Paid stage picker and no Spend/Income toggle. Every save is a Paid spend in the chosen category.

Income is logged elsewhere. On Entries, choose Income and use Add income for Expected or Received. A statement capture can still count money in as received income after an explicit choice.

Tapping a Board category card opens that category. The card's outlined + button opens this sheet with that category preselected and logs a Paid spend. See [Board card grid](board-grid.md).

An opened category shows one summary and one entries list. **Add entry** on that list opens this sheet as a Paid spend in that category. Planned spends and bills still use the detailed entry form from Plan and Entries.

## Locked 20 Dec 2026

The primary remaining-budget number is labelled **Left to spend**. After save, the snackbar shows that label, or **Over by** when the result is negative. Board cards and other remaining-budget copy use the same name.

## What to keep

- One obvious add. The raised **+** sits in the centre of the bottom navigation on phone and tablet. On wide screens **Add a spend** sits to the right of the top navigation tabs.
- The **Capture instead** row opens receipt, statement or pasted text capture. These sources go to **To check** and require explicit approval. It does not choose a stage or an income record.
- The sheet opens over the current screen. It does not navigate away, and saving does not move the person to another page.
- The amount uses the in-app keypad and shows exactly the digits entered, with thousands separators. Do not focus a field that opens the system keyboard for the amount. Backspace is an SVG, keeping the keypad glyph consistent across Apple system fonts and web fonts. Enter saves from the note field when there is an amount, and from the Save button. Done at zero only dismisses the keyboard.
- Category chips show recent and frequent categories. The last Paid spend’s category is preselected. Planned and Committed entries do not move that selection. With no Paid history, Quick Add preselects a Food, Dining, groceries, or Everyday category when one exists. It never silently preselects Home & bills. If no everyday category exists, Save stays on **Choose a category** until one chip is picked. The outlined + on a Board category card opens this sheet with that category preselected; tapping the card itself opens the category. On a phone the chip row scrolls, with the selected chip in view and the next chip peeking. On tablet and desktop the chips wrap.
- A note is optional and starts collapsed behind **Add note**. An empty note is saved as the category name. If today falls outside the period on screen, the sheet says which date the spend logs to.
- Save reads `Save $12.40 to Food & groceries` and stays disabled at zero. The saved entry is Paid.
- After save, the sheet closes. A bottom snackbar in the thumb zone, above the bottom navigation and safe-area padding, shows the new **Left to spend**, or **Over by** when the result is negative, and an Undo that removes that entry. Hover or focus pauses its timer. Changing tabs dismisses it. Changing book or period also clears it, because the workspace remounts for that change. On the Board, left to spend moves to the new number and shows the delta. A negative balance reads **Over by**, not a negative left-to-spend. `prefers-reduced-motion: reduce` snaps the number and skips the motion.
- Dismiss with a downward swipe, the scrim, Escape, or Close. Focus is trapped in the sheet and returned to the control that opened it.
- Keypad keys and category chips are named controls. Every target is at least 44px and has a visible pressed state. Action orange is only for the add control and Save.

## Tap count

From the top of the Board, with the last-used category already right: tap **Add a spend**, enter the amount on the keypad, tap Save. That is two taps plus the keypad, and no page scroll. Changing the category takes one extra tap. The outlined + on a category card skips the category choice and still saves a Paid spend.

Income is not part of this sheet. Add income starts on Entries. Editing an income record from the Board takes three taps: **Entries → row Edit → Save income**.

## iOS Shortcuts URL prefill

An iPhone Home Screen PWA can open Paid Quick Add from a Shortcut URL. The person still taps Save. A URL never logs a spend.

Supported query parameters:

- `quickAdd=1` or `quickAdd=true` — opens the Paid-only Quick Add sheet on load.
- `amount` — optional positive amount. Currency symbols and thousands commas are stripped. Zero, negative, NaN, Infinity, and oversized values are ignored.
- `note` — optional plain-text note. Control characters collapse, and the note is capped at 100 characters.
- `category` — optional category id or name, matched case-insensitively. A unique name prefix such as `Food` selects `Food & groceries`. An unknown value keeps the usual last-used category, or the everyday Food/Dining default when there is no Paid history.

Example: `https://woussc.github.io/Ellies-Book/?quickAdd=1&amount=12.50&note=Tiong%20Bahru%20Bakery&category=Food`

After the sheet opens, TabCheck strips `quickAdd`, `amount`, `note`, and `category` from the address with `history.replaceState`, and keeps the hash and any unrelated query parameters. Refreshing does not reopen the sheet. Dismissing never saves.

If a Shortcut URL arrives before the first book exists, TabCheck still strips those query parameters, holds the parsed spend in memory and `sessionStorage`, and opens Quick Add once after the person creates a monthly budget or tries the sample book. First-run shows a quiet cue that the spend will be added once the board is ready, using the currency selected on that screen. A successful Restore backup discards the held spend so a restored library does not surprise-open the sheet. A failed restore keeps the held spend. Refreshing during first-run restores the hold from `sessionStorage`. The hold is cleared as soon as Quick Add opens or a restore succeeds.

## Where it lives

- `app/book/quick-add-model.mjs` — amount keypad, label fallback, paid save, undo, and category preselect.
- `app/book/quick-add-url.mjs` — URL-parameter parser and query cleanup for iOS Shortcuts.
- `app/book/quick-add-sheet.tsx` — the sheet and the snackbar.
- `app/book/quick-add.css` — sheet, nav add, snackbar, and the left-to-spend delta. New colours are tokens in `app/globals.css`.

