# Board

The Board answers one question first: how much is left to spend this period.

## What a person sees

On a phone, the amount is the page heading. It sits on the yellow screen (`--signal-screen` on `--signal-chassis`) with the words “Left to spend”. When the book is past its budget, the same heading says “Over by” and the amount uses the danger color, with the warning glyph, on the normal surface.

A short note under the amount says what is already taken off: money paid, and bills still owed. The day count appears only while today sits inside the period. A future month, a finished month, and a custom date span skip it.

A quiet line above the heading names the book and the project. The amount stays on one line, including a long currency code and amounts up to 1,000,000,000. The type scales down to fit the phone.

When this month is not set, the heading says “Not set yet” and the one next action sits in the heading: “Start from” the previous month, or “Set this month’s budget” when there is no previous month. “Start fresh” sits beside it. The period chip stays a way to change the month. It does not hide that action.

The budget card under the heading is the breakdown. Its own yellow balance is hidden on this glance, so the heading is the only big number. A fresh book with nothing spent hides the zero tiles and the repeated Approved amount, and says “Nothing spent yet”. Once money moves, Approved, planned, committed, and paid come back. The Display picker does not offer Ring on this glance, because that ring is hidden here. There is no second “safe to spend today” figure.

## What moved

The wordmark stays in the top bar. On the Board only, the plan badge and the avatar are hidden. Profile, books, budget details, the legend, and Edit layout live in the More menu. While a layout edit is open, Finish editing layout sits in the bar so it can be reached without opening the menu again.

The period chip shows the compact month name, such as “December”, and its accessible name says it changes the period. Opening it shows the period controls. Escape closes More and returns focus there. Edit layout moves focus to Finish editing layout. The menu follows the More button in tab order.

The Add entry control stays where it was, in the project actions, so the separate keypad work can move it. This change does not restyle it as the main action.

## What stayed

Auto-sort, the activity line “No record”, and the stored actor “Local owner” are not Board chrome. They stay on Entries, Activity, and the activity record. Layout edits still do not change money.

## Period label

A full calendar month in the current year reads as the month name. A full month in another year includes the year. Any other start and end stay a date span. Undated books keep their saved period text.
