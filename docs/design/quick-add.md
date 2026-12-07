# Quick add

Fenu is a till-first budget book. Logging a spend is the fastest thing in the app.

The approved direction is **Bold**: a keypad sheet over whatever screen you are on, with the category-card shortcut from the Odd exploration folded into the same sheet. Safe (a reordered form page) is not the main path.

## What to keep

- One obvious add. A primary **Add a spend** control sits in the centre of the bottom nav on a phone, and in the centre of the top nav on tablet and wide screens. The header-corner add on the Board is not a second main action.
- The sheet opens over the current screen. It does not navigate away, and saving does not move the person to another page.
- The amount uses the in-app keypad. Do not focus a field that opens the system keyboard for the amount. Backspace is an SVG, because Manrope has no backspace glyph.
- Category chips show recent and frequent categories. The last-used category is preselected. Tapping a Board category, or the rest of that card outside its Open control, opens this same sheet with that category preselected. The category title’s chevron still opens the category.
- **What’s it for?** is optional. An empty label is saved as the category name.
- Sheet entries are **Paid** only. Planned and Committed stay on the full Entries form.
- Save reads `Save $12.40 to Food & groceries` and stays disabled at zero.
- After save, the sheet closes. A snackbar shows the new left-to-spend and an Undo that removes that entry. On a phone it sits above the bottom nav. On the Board, left to spend moves to the new number and shows the delta. `prefers-reduced-motion: reduce` snaps the number and skips the motion.
- Dismiss with a downward swipe, the scrim, Escape, or Close. Focus is trapped in the sheet and returned to the control that opened it.
- Keypad keys and category chips are named controls. Every target is at least 44px and has a visible pressed state. Action orange is only for the add control and Save.

## Tap count

From the Board, with the last-used category already right: tap **Add a spend**, enter the amount on the keypad, tap Save. That is two taps plus the keypad, and no page scroll. Changing the category is one more tap. Tapping the category itself skips the category choice.

## Where it lives

- `app/book/quick-add-model.mjs` — amount keypad, label fallback, paid save, undo, and category preselect.
- `app/book/quick-add-sheet.tsx` — the sheet and the snackbar.
- `app/book/quick-add.css` — sheet, nav add, snackbar, and the left-to-spend delta. New colours are tokens in `app/globals.css`.
