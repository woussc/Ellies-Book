# UI spacing and alignment gate

This is a standing requirement for every UI change, across Household, Just me and Team. Preserve the approved information hierarchy and visual language. A passing build or geometry probe is not visual approval.

## Automated gate

Serve the production build, then run:

```sh
BASE_URL=http://localhost:3000/ node scripts/spacing-audit.mjs
```

Playwright and its Chromium/WebKit engines must be installed. CI installs them ephemerally; do not change the app lockfile for audit tooling. `SPACING_OUT` selects the ledger/screenshot directory. `ENGINES`, `WIDTHS` and `MODES` narrow local diagnosis only; the full CI matrix remains required.

The matrix covers all three modes at 320, 390, 430, 768 and 1440px in Chromium and Linux WebKit. It uses isolated, synthetic Markdown books, five entries in one category, an empty sibling category, all three money states and entry-owned notes. Each state is identified in a per-engine JSON ledger. Representative screenshots and every failed state's screenshot are retained.

Allocations also checks the new-category field/action gap, matching heights and 16px input/action content insets. Collapsed and expanded Ask AI check list-row gaps and text clearance before the next column's bullet. The ledger records action content insets and list spacing; horizontal bullet clearance uses the rendered font's bullet-and-space advance, so native screenshots must still confirm marker paint.

Phone navigation checks four equal-width targets, 8px between tabs, and at least 16px on both sides.

Check Board, Arrange, legend, project/budget/category/entry details, folded and paginated trails, empty trails, Entries add/edit/remove confirmation/filters, empty and populated Books, new-book setup, dated project setup, allocations, Profile, Budget settings, Report and collapsed/expanded Ask AI. Existing visual regressions also check layout persistence and financial invariance. The spacing gate fails on document overflow, field escape, undersized or overlapping active controls, heading/connector collisions, native button fills, mismatched paired controls, cramped text/action groups and card-text inset violations. Entry stage actions must have at least 16px clear text/icon insets on both sides. Entry cards must keep their rounded border, 16px content insets and visible stage glyph. Modal-background elements are excluded; focus must settle before evaluating scroll clearance.

Clear Signal adds Board display selection in Edit layout to the matrix, including Values with the long, over-budget amount. Visual regressions verify that a saved choice reloads without changing exported records, amounts or relationships.

New-book setup checks the Household, Just me and Team starter controls and each corresponding set of editable category defaults. Adding a project to an existing book does not offer a starter choice.

Signal Objects adds the source-linked Planned card, its matching Budget breakdown, and an eight-column tablet layout. Until a tablet arrangement is authored, it inherits scaled desktop positions so existing shared-web intent is not lost; authored tablet overrides are independent, and Undo must restore the original presence or absence of that override. All three modes retain the same live Planned total; opening its source does not deduct estimates or change saved money. The matrix also checks the Budget instrument's over-limit fallback and readable stage displays. SHUAI's refinement removes the within-node heading outlines and Travel cutouts: headings use a small always-visible chevron from the specimen, retain 44px targets, hover/pressed feedback and a distinct keyboard focus ring. Navigation retains quiet at-rest outlines. Keep essential stage/amount labels and the single Planned “not deducted” note; omit repeated stage explanations, redundant source breadcrumbs and idle layout instructions.

## Visual acceptance, every time

- Inspect each page in each mode, not just a clean example.
- Keep related controls at least 8px apart; prefer 12px in action groups.
- Keep curved-card text at least 16px inside its safe boundary.
- Prefer 24px between cards; distinguish grouping from accidental whitespace.
- Use 44px minimum action targets; align peer tops and bottoms on shared rows.
- Stack phone fields when their contents cannot fit; never truncate money defaults.
- Keep dates readable, fully inside fields, and stack paired phone dates.
- Inspect long titles, large/negative amounts, notes, empty and populated states.
- Check every dialog, expanded section, error and removal confirmation.
- Scroll to the last action: fixed navigation must not cover it.
- Check native date/select glyphs and currency text visually; matched outer boxes cannot prove internal readability.
- Keep layout actions financially inert, including notes and stage history.

Review the generated screenshots at phone, tablet and desktop widths using the UI/UX Congress app-screen gate. Record focused interaction acceptance after fixes. Do not hide overflow, shrink text, skip a mode, or exclude a failing state to make the gate pass. New reachable surfaces must be added to the matrix and this inventory in the same change.

## Evidence limits

Auto-sort changes also cover an empty rule list, saved-entry learning/update offer, editable payee suggestions, expanded rules with pause/resume/category/remove/undo controls, long payees and missing-category state. Statement review includes optional CSV payee mapping, editable payees, rule provenance and unreviewed readings. Rules never change saved money by themselves.

Statement import also covers source/account choice, explicit CSV and amount-column mapping, editable/large readings, Ready/Needs a look/Already here/Left out review, PDF password and wrong-password recovery, PDF source previews, screenshot order/crop and actual local OCR reading. These matrix states never confirm a financial import; recorded acceptance and domain tests cover saving, duplicate rechecks and undo. Source previews and passwords stay out of persisted books.

Month-to-month budget changes also cover the new-month choice, copy-ahead review with unavailable carryover, large source balances, optional positive/negative selection, inline negative-allocation recovery, empty categories, changed-source warnings, approved-adjustment review and immutable approval history. These draft-only spacing checks keep all stored money unchanged; money-rule tests and the recorded browser acceptance cover actual confirmation and restore.

Repeating-bill changes also cover the monthly preview, optional end date, this-and-future edit scope, stop confirmation, next-period date confirmation, and an unbudgeted future period on Board, category trail, Entries and Report in every mode and width. The financial-invariance fixture includes repeating cards with large amounts; layout review never saves money edits or changes repeat rules.

Linux WebKit is engine coverage, not physical iPhone/Safari validation. Native control internals, keyboard appearance, device safe areas, gestures and OS sharing need device-specific evidence. Report those gaps explicitly; never call the matrix a complete accessibility or native-device certification. Use a macOS/device pass when a Safari-only issue cannot be reproduced locally.
