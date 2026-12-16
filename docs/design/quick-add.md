# Quick add

Fenu is a till-first budget book. Logging a spend is the fastest thing in the app.

The approved direction is **Bold**: a keypad sheet over whatever screen you are on, with the category-card shortcut from the Odd exploration folded into the same sheet. Safe (a reordered form page) is not the main path.

## What to keep

- One obvious add. The raised **+** sits in the centre of the bottom navigation on phone and tablet. On wide screens **Add a spend** sits to the right of the top navigation tabs.
- Spend is selected by default. Income uses the same keypad without a spending category. **Received** is selected by default; choose **Expected** to record money that hasn't arrived yet. The **Capture instead** row opens receipt, statement or pasted text capture. These sources go to **To check** and require explicit approval.
- The sheet opens over the current screen. It does not navigate away, and saving does not move the person to another page.
- The amount uses the in-app keypad and shows exactly the digits entered, with thousands separators. Do not focus a field that opens the system keyboard for the amount. Backspace is an SVG, keeping the keypad glyph consistent across Apple system fonts and web fonts. Enter saves from the note field when there is an amount, and from the Save button. Done at zero only dismisses the keyboard.
- Category chips show recent and frequent categories. The last Paid spend’s category is preselected. Planned and Committed entries do not move that selection. Tapping a Board category, or the rest of that card outside its Open control, opens this same sheet with that category preselected. The category title’s chevron still opens the category. On a phone the chip row scrolls, with the selected chip in view and the next chip peeking. On tablet and desktop the chips wrap.
- A note is optional and starts collapsed behind **Add note**. An empty note is saved as the category name. If today falls outside the period on screen, the sheet says which date the spend logs to.
- The stage picker offers **Planned**, **Committed**, and **Paid**. Each new sheet defaults to Paid.
- Save reads `Save $12.40 to Food & groceries` and stays disabled at zero.
- After save, the sheet closes. An inline snackbar above the page content shows the new left-to-spend, or **Over by** when the result is negative, and an Undo that removes that entry. It takes up its own layout space, so it cannot cover a control. Hover or focus pauses its timer. Changing book or period clears it, because the workspace remounts for that change. On the Board, left to spend moves to the new number and shows the delta. A negative balance reads **Over by**, not a negative left-to-spend. `prefers-reduced-motion: reduce` snaps the number and skips the motion.
- Dismiss with a downward swipe, the scrim, Escape, or Close. Focus is trapped in the sheet and returned to the control that opened it.
- Keypad keys and category chips are named controls. Every target is at least 44px and has a visible pressed state. Action orange is only for the add control and Save.

## Tap count

From the top of the Board, with the last-used category already right: tap **Add a spend**, enter the amount on the keypad, tap Save. That is two taps plus the keypad for Paid, and no page scroll. Selecting Planned or Committed takes one extra tap. Changing the category also takes one extra tap; tapping the category itself skips the category choice.

Received income takes three taps plus the keypad: **Add → Income → Save income**. Expected income adds one tap to select **Expected**. Editing an income record from the Board also takes three taps: **Entries → row Edit → Save income**.

## Where it lives

- `app/book/quick-add-model.mjs` — amount keypad, label fallback, stage-aware save, undo, and category preselect.
- `app/book/quick-add-sheet.tsx` — the sheet and the snackbar.
- `app/book/quick-add.css` — sheet, nav add, snackbar, and the left-to-spend delta. New colours are tokens in `app/globals.css`.
