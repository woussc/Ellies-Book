# AGENTS.md — TabCheck (`woussc/Ellies-Book`)

- Product name is TabCheck (formerly Fenu). Do not rename the repo, URLs, storage keys (`ellies-book:*`), schema strings or `.fennuma` import support.
- For design decisions, read [docs/design/principles.md](docs/design/principles.md) first. Newest approved decision wins.
- Money chain, stage names, and open money questions: [docs/design/money-model.md](docs/design/money-model.md).
- Run `pnpm run verify` before committing (lint, typecheck, unit/contract tests, native contracts, build, rendered-HTML check).
- Geometry and unit checks are not visual approval; Linux WebKit is not physical iPhone/Safari evidence.
- Never auto-save imports, auto-approve suggestions, or mutate financial totals from layout/view actions. A future, owner-approved "always allow this" for repeated small changes is planned; budget and amount changes always ask. Do not build it without a separate task.
- Reserve action orange for interactive controls only; pair semantic status colors with a readable label and glyph.
- Till-first spend capture stays the quick-add sheet. See [docs/design/quick-add.md](docs/design/quick-add.md).
