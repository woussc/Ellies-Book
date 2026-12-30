# TabCheck — principles and goals

Approved by the owner, 30 Dec 2026. Newest approved decision wins. Checks marked "new" still need to be added to repo CI. Where a later page describes current shipped behaviour, that label lasts until the rebuild.

## Design principles

1. **Human and AI are partners.** Both create and edit the same book on the iPhone; every bring-your-own AI counts as one partner. The human has the final say. Data stays on the phone, with iCloud sync before external testers. **Check (new):** every AI route has the same edit permissions and the human can always override it.
2. **The person approves; the AI does the work.** AI changes to paid spends and budgets wait for approval. After the person approves the same small change repeatedly, the app offers "always allow this"; if they accept, that kind applies automatically with Undo. Budget and amount changes always ask. **Check (new):** new changes wait; only repeated, allowed small changes auto-apply; Undo restores the previous state. Current code has no "always allow" yet: AI can only propose.
3. **Everything is logged.** Every human and AI change records who changed what, and before and after values. **Check (new):** run every create, edit and undo path and fail if an activity-log entry is missing.
4. **As little typing as possible.** + takes an amount, camera scan or file; Plan arrives filled in and changes with a sentence or a drag, while books and categories stay flexible. **Check (partial, new):** scan and file imports fill in a ready-to-confirm entry; judge how easy Plan feels with a person.
5. **Three bottom buttons: Today, + and Plan.** Only these, TabCheck at top left and Profile at top right stay on screen; no solid top bar. To check appears when something waits. **Check (new):** navigation test for exactly these persistent controls, and absence of the More tools menu, Live Activity, the Budget block widget and the Budget blocks widget. Current until the rebuild: phone and tablet ship five bottom buttons (Today, Plan, +, Insights, Profile); Live Activity and those widgets still ship.
6. **Cover the twelve everyday moments with the fewest steps.** Each screen has one job and one main action. **Check:** walk through the affected moments by hand on the mockup or a phone, and judge usefulness with a person. Do not run the twelve everyday moments through browser tests unless the owner asks. Existing CI and its screenshots stay.
7. **Today is your own board, and widgets match it.** Rearrange Today; hold Today to switch Cards and Bubbles. Tap a category, then its dated breakdown, then one entry. **Check (extend existing):** layout edits never change money totals; in-app cards and Home Screen widgets use the same data.
8. **One warm, modular look in light and dark.** TT Norms for text, Montreux Grotesk for big numbers; mostly medium weight; shadows, not outlines; one selection open at a time. **Check (partial, new):** lint tokens, contrast, more than one open selection and committed commercial fonts; a person judges taste.

## Project goals

| Goal | Measure | Today | Target |
|---|---|---|---|
| Fewer places to navigate | Persistent bottom buttons | 5 on phone and tablet (Today, Plan, +, Insights, Profile). Desktop uses the top bar. | 3 (Today, + and Plan); Profile top right |
| Less manual input | Required typed fields for a receipt or file | Not measured | 0 |
| Every moment covered | Of the 12 moments, how many a person completes unaided | Not measured | 12/12 |
| Trustworthy collaboration | Changes with a complete activity log, and AI changes the human can undo | Not measured | 100% |
| Fewer design revision rounds | The owner's requested edits before they approve a design | Not measured consistently | 1 or fewer per design |

## How we test an idea

1. Pick one moment, then state the change and when it works or fails.
2. Check the current app against code, and make one tiny tappable mockup.
3. Try it at phone size, including dark mode; show the owner only a mockup that has passed our own review.
4. Build the chosen idea on a branch; merge only with green CI and before/after proof on phone, tablet and desktop.
5. Measure the result on a real iPhone or with real use; keep it, change it or remove it, and record the outcome.
