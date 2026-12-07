# ADR 0009 — Fenu is a five-flow book

## Status

Accepted for the v1 client. The shipped interface label is still Fennuma until a separate rename.

## Decision

Fenu is one warm, touch-first budget book, not a studio and a second UI. Worker and GitHub Pages both mount `app/book/budget-app.tsx`.

The five flows are:

1. Start a book — Household, Just me, or Team, plus a name, a total, and a period. The example is a separate book you can remove.
2. Plan by category — one amount per category. Owner, vendor, and finance code stay under Advanced.
3. Log an entry — one form for planned, committed, and paid.
4. See where you stand — category totals, notes, and activity.
5. Share a report — plain language, print or PDF, and Markdown. CSV stays under Export for finance.

The current book is saved only in this browser. Backup is a download. Malformed saved data is kept, not silently replaced. A storage failure must offer that download instead of claiming the save worked.

`app/budget-domain.mjs` owns financial lineage, headroom, and forecast math. A paid invoice cannot remain an open commitment. Layout and view actions must not change those totals.

## Consequences

- Design tokens stay in `app/globals.css`. Feature CSS uses those tokens.
- Action orange is only for interactive controls. Status colors keep a label and a glyph.
- `pnpm run verify` is the gate before a commit. A geometry check is not visual approval, and Linux WebKit is not an iPhone.
