# Information architecture

[Principles](principles.md) ask for the fewest switches and the densest meaning. The current plan is three bottom buttons: Today, + and Plan, with TabCheck top left and Profile top right. That plan is one answer, not the rule itself. This page describes **current** shipped IA until that rebuild.

## Current until the rebuild

Bottom bar on every width: **Today · + · Plan**. The top chrome holds the AI inbox, the book name (opens the book switcher) and Profile. There is no Insights tab; **All entries** on Today opens the entries page. Hold Today to switch Cards and Bubbles, and hold + for budget or income.

### Today

Today is the glanceable home, with **Cards** and **Bubbles**. Hold Today to switch. See [v13 Today](v13-today.md).

- **Cards:** Left to spend, Spending days, and Coming up, matching the Home Screen widgets
- **Bubbles:** overview, category summary, dated stream, and entry focus
- Capture, To check, Ask your AI, Check-ins, and the backup nudge stay on Today

AI services, Legend, provider keys, and Labs MCP do not sit on this canvas.

### Plan

Plan is budget planning only: period budget, category allocations, bills still to pay (**Committed**), planned spends (**Planned**), income streams, carry-over and repeats.

**Plan** never means the Free/Pro tier. That tier is **Subscription**.

### + (Quick Add)

The **+** is till-first Paid spend capture. See [Quick add](quick-add.md). Paid spend only; optional note; stay on the current screen; bottom Undo snackbar above the bottom navigation. Changing tabs dismisses the snackbar.

### Insights

Insights is the current look-back tab: History/Entries with filters collapsed by default, simple spending trends, and **Share snapshot** for BYO-AI. **Ask your AI** stays on Today.

### Settings (Profile)

Settings holds Books and Backup/Restore JSON, **Subscription**, Check-ins, Capture sources, Activity, **AI services**, **Labs**, **Legend**, and **Thanks to early testers**. On phone and tablet, Profile is a bottom-bar button and a top-right avatar. Capture, To check, and Check-ins stay on Today.

## Naming and copy contracts

- Remaining budget is always **Left to spend**.
- **Plan** means budget planning only. Free/Pro is **Subscription**.
- One primary AI action label: **Ask your AI** on Today, **Share snapshot** when exporting.
- Paid spends, bills still to pay (Committed), and planned spends stay clearly separated.

## Walkthroughs

Everyday-moment checks follow [principles](principles.md). Do not run the twelve everyday moments through browser tests unless the owner asks. Geometry checks are not a substitute for a person walking the change. Interactive controls stay at least 44×44px.
