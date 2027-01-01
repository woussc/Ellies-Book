# TabCheck: principles and goals

Approved by the owner, v2, 1 Jan 2027. TabCheck is an iOS finance app built for **HAC: human and AI (agent) collaboration**. Newest approved decision wins. Money chain rules: [money model](money-model.md).

## Design principles

1. **HAC first.** The human and their own AI (bring your own AI account) both create and edit the same books and amounts on the iPhone. The human has the final say. Data stays on the phone and in the person's iCloud, never on our servers. Today AI can only propose.
2. **The AI does the input; the human decides.** The person's job is approving and verifying, not typing. Aim for the fewest steps to get the most in: scan, file, a sentence or a drag. After the same small change is approved repeatedly, offer "always allow this"; budget and amount changes always ask. Today AI can only propose. The owner has decided AI may later change paid spends and budgets with human approval, logged.
3. **Every change leaves an audit trail.** Each edit by the human or the AI shows who changed what, when, and the before and after, so you can follow the book as it changes and undo it.
4. **Fewest switches, densest meaning.** Keep variations and jumps between screens to a minimum, and bring related information together in one place. The current three bottom buttons are one answer to this, not the rule itself.
5. **Cover the everyday moments in few steps.** The twelve moments are the current set; more may be added. Check them by hand on a mockup or a phone; no browser tests for them unless the owner asks. Existing CI and its screenshots stay.
6. **Act from where the information is.** The person should see what they need and act on it right there, instead of opening the app to hunt for it. A widget shows Left to spend and has a + that opens straight into adding a spend. In-app cards and widgets share one design and the same data.
7. **One warm, modular look in light and dark.** TT Norms for text, Montreux Grotesk for big numbers, mostly medium weight, shadows instead of outlines.

## Project goals

| Goal | How we measure it |
|---|---|
| Highest HAC level | How often an AI reading the book answers a fixed set of money questions correctly (left to spend, what's due, where it went) and proposes a valid change |
| Fewer design revisions | The owner's requested edits before they approve a design; target one or fewer |
| Less visual rework | Fixes made after review for misalignment, gaps, awkward type or spacing; target none reaching the owner |
| Modular code that fits together | Screens and widgets built from shared pieces; no unreachable code; a new card or widget needs no one-off styling |
| Fewer steps per moment | Taps to finish each everyday moment, counted before and after each change |

## How we test an idea

1. Pick the moment and say when the idea works and when it fails.
2. Check the current app against the code and make one small mockup.
3. Review it at phone size in light and dark before the owner sees it.
4. Build it on a branch and merge only with green checks and before and after proof.
5. Use it on a real iPhone; keep it, change it or remove it, and record why.
