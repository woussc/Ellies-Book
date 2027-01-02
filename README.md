# TabCheck

TabCheck (formerly Fenu, Fennuma, and before that Ellie's Book). The repository is still named `Ellies-Book`, and saved-data keys such as `ellies-book:library:v1.md` keep their original names so existing books keep loading.

A warm, touch-first budget book for your household, yourself or your team.

## The five v1 flows

1. **Start my budget** — a brand-new visit shows a one-step card asking "What's your budget for <Month>?" with a single monthly number and currency. The amount field is auto-focused, and the bottom nav and avatar chrome stay hidden. Quiet **Try sample book** and **Restore backup** hatches sit on the same card. Opening the Board uses that amount as **Left to spend**. Adding a later book still uses the Book / Project / Categories setup. The sample book stays a separate, removable example.
2. **Plan by category** — one amount per category; owner/vendor and finance code stay under Advanced.
3. **Log spending** — TabCheck’s till-first quick-add sheet saves a paid spend. Planned and committed spends stay on the detailed entry form. See [Quick add](docs/design/quick-add.md).
4. **See where I stand** — category totals, a phone-readable money-flow graph, Markdown notes and activity.
5. **Share a report** — plain-language sharing, print/PDF and Markdown; CSV stays under **Export for finance**.

Worker and GitHub Pages mount the same `app/book/budget-app.tsx`. The legacy studio and workbench are no longer app entry points.

## Storage and accounting

- The current book is saved **local-first in this browser**, not to a cloud account. There is **no live cloud sync** yet. Download a **JSON backup** (`.fenu.json`) before changing devices or clearing browser data.
- **Restore JSON backup** opens that dated copy on another device. Markdown (`.md`) and full backups with photos remain available from Books.
- After unsaved changes, a calm inline backup nudge can appear under the Board hero and above Categories. **Save backup** downloads a JSON copy; **Later** dismisses it. The nudge never blocks quick add.
- Malformed saved data is protected, not silently replaced. Storage failures offer a download rather than claiming the save worked.
- Earlier Function Budget Studio storage remains untouched and downloadable. It is not automatically converted.
- `app/budget-domain.mjs` owns financial lineage, headroom and forecast calculations. A paid invoice cannot remain an open commitment.
- The canonical graph/table/vault helpers and Worker sync API remain available; v1 does not claim cloud backup or live sync. Native iOS packaging uses Capacitor; see [iOS packaging](docs/ios.md).

See [principles](docs/design/principles.md), [Information architecture](docs/design/information-architecture.md), [Quick add](docs/design/quick-add.md), the [Board card grid](docs/design/board-grid.md), [Ask AI](docs/guides/ask-ai.md) and [iOS packaging](docs/ios.md).

## Development

Use Node 22 and the locked pnpm version from `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm run dev

# Full verification gate (lint, typecheck, unit/contract tests, native contracts, build, rendered-HTML check)
pnpm run verify
```

The Worker serves at the root; the static build uses `/Ellies-Book/` for project Pages. Both self-host Manrope and IBM Plex Mono. Review widths: 390, 768 and 1440px.

| Path | Purpose |
| :--- | :--- |
| `app/book/` | Five-flow client app, typed book model and browser storage adapter. |
| `app/budget-domain.mjs` | Canonical calculations and graph/table/vault projections. |
| `pages-preview/` | Static client bootstrap of the same app, not a second UI. |
| `tests/` | Domain, storage and rendered entry-point contracts. |
| [AGENTS.md](AGENTS.md) | Repository operating contract. |
| [docs/design/principles.md](docs/design/principles.md) | Approved principles, goals, and how we test an idea. |
| [docs/design/information-architecture.md](docs/design/information-architecture.md) | Current shipped IA until the rebuild. |
| [docs/design/quick-add.md](docs/design/quick-add.md) | Till-first spend capture. |
| [docs/design/board-grid.md](docs/design/board-grid.md) | Board card sizes and layout. |
| [docs/design/v13-today.md](docs/design/v13-today.md) | Approved v13 Today Cards, Bubbles, and widgets. |
| [docs/guides/ask-ai.md](docs/guides/ask-ai.md) | Ask AI sharing and the local connector. |
| [docs/ios.md](docs/ios.md) | Capacitor iOS packaging. |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Local development. |

## Licence

TabCheck is free software licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`). See [LICENSE](LICENSE). Copyright © 2027 Shuai Zhou Chen.

The copyright holder may also distribute the app under other terms, for example through the Apple App Store.
