# Context Checkpoint & Handoff State - Ellie's Book

## Latest checkpoint — PR #43 starter QA follow-up

- [Fact] On `devin/1796607729-starter-category-pick`, each starter now keeps its own draft category names and amounts. The chosen starter saves as the new project's profile so Just me and Team appear in the import header and Team shows its existing Owner/GL code details. No account-plan code changed.
- [Fact] Lint and production build passed. Node tests: 250 passed. Opened all six updated Categories screenshots plus the Team import header and category detail in `/home/ubuntu/shots/`. Fresh Chromium checks verified switching away and back, saving, reloading and the unchanged Free plan.
- [Unknown] Physical iPhone and Safari were not checked. Next: QA Bot recheck and PR review; do not merge.

## Latest checkpoint — starter category pick

- [Fact] Branch `devin/1796607729-starter-category-pick` from `147380a`. Ticket: `.scratch/tickets/starter-category-pick.md`. Household, Just me and Team seed editable categories for a new book's first project only. The account plan and existing project setup do not change.
- [Fact] Lint, production build, Node tests (with module mocks for native tests), rendered HTML and the browser entry-date test passed. Chromium and Linux WebKit each completed 1,392 spacing snapshots with zero failures. The taste inspector reported zero failures and three warnings about the existing setup design. Typecheck reports the same three missing Cloudflare Worker types on this branch and clean main.
- [Fact] Opened the six Categories-step screenshots at 390px and 1440px in `/home/ubuntu/shots/`. Fresh Chromium contexts verified all starter defaults, draft edits, saving, reloading and an unchanged Free plan.
- [Unknown] Physical iPhone and Safari are not verified. Next: QA Bot persona trial and PR review; do not merge.

## Latest checkpoint — FEN4 pre-iOS cleanup

- [Fact] Branch `devin/1796115888-pre-ios-cleanup`, based on `af9d7d27e90bd0275354dddd3336ab580d00557f` (merged Clear Signal). FEN4 changes are in the commit containing this checkpoint. Ticket: `.scratch/tickets/FEN4-pre-ios-cleanup.md`.
- [Fact] Removed the unused NodeBoard views, hooks, styles, icons and fonts. Phone navigation keeps its four tabs with equal targets, 8px gaps and 16px side insets. Clear Signal colors, charts, hierarchy and drag-only Board editing remain unchanged.
- [Fact] Extracted statement import validation, broke its model dependency cycle, and indexed account IDs. A backup restore test covers rejection of a statement batch with an unknown account. No storage format or financial rule changed.
- [Fact] Budget domain: 16 passed; blueprint: 48 passed; broad Node suite: 245 passed; rendered HTML: 2 passed; browser entry-date: 1 passed. Lint, production build, Pages build and iOS web bundle succeeded. Visual regressions passed at 390, 768 and 1440px. The taste inspector reported zero failures and three setup-screen warnings.
- [Fact] Typecheck reports the same errors on the clean base and cleanup branch: missing `cloudflare:workers`, `Fetcher` and `D1Database`. Deployment and TypeScript configuration were not changed.
- [Fact] Before/after screenshot sets for Household, Just me and Team at 390px and 1440px are under `/home/ubuntu/artifacts/{before,after}-surfaces/`. Chromium and Linux WebKit completed 1,365 spacing snapshots per engine with zero failures across all three modes at 320, 390, 430, 768 and 1440px. Ledgers: `/home/ubuntu/artifacts/after-{chromium,webkit}-{320,768}/`.
- [Fact] The repeat, carryover and activity/customization/Folio dependency cycles remain. [Unknown] Physical iPhone, Safari, VoiceOver, native keyboard and safe areas, Xcode build, and native storage/share need separate validation.
- Next: QA Bot persona trial before SHUAI reviews the PR; physical-device verification before native acceptance. Suggested skills: uiux-congress and code-review.

## Latest checkpoint — FEN3 Clear Signal

- [Fact] Base `40a961303b4e825919b6bdcffeb3a4a510a6fe17`; branch `devin/1796100029-clear-signal`. Scope: `.scratch/tickets/FEN3-clear-signal.md` and `docs/adr/0012-fennuma-clear-signal.md`.
- [Fact] The Board applies distinct action, warning, confirmation, stage and category tokens. Display choices live in viewport-scoped Folio metadata. Browser checks verified that switching views and reloading retains the preference without changing the financial export snapshot.
- [Fact] Node suite: 244 pass, 1 browser-only skip; rendered HTML: 2 pass. Lint and production build completed. Visual regressions passed at 1440, 768 and 390px. Final screenshots: `/home/ubuntu/shots/clear-signal/` and `/home/ubuntu/shots/visual-final/`; spacing ledgers: `/home/ubuntu/shots/spacing-final-{chromium,webkit}/`.
- [Fact] Typecheck reports unresolved Cloudflare Worker globals and module declarations on both the feature branch and clean base. [Unknown] Physical iPhone, Safari, VoiceOver, native text sizing and native storage/share remain unverified. Suggested next skills: uiux-congress and code-review.

## Latest checkpoint — FEN2 tabs, Activity and Profile

- [Fact] Base `2fcd33f9572929a0db178dd7e7c6a23a0dff630f`; branch `devin/1796088469-tabs-activity-profile`. Ticket: `.scratch/tickets/FEN2-tabs-activity-profile.md`.
- [Fact] Board, Entries, Books and Activity are the four main tabs. Profile holds the local name, Free/Pro setting and Pro customization. Books holds the local roster and exports. Activity records edits and preserves legacy entries. The existing Board layout and drag controls remain intact.
- [Fact] Domain tests 53/53, rendered HTML 2/2, browser entry-date 1/1, lint exit 0, production build complete. Browser regressions passed at 1440px, 768px and 390px. Screenshots: `/home/ubuntu/shots/pr2/`. Logs: `/home/ubuntu/fennuma-*-final.log`.
- [Fact] The full spacing matrix completed with 1,254 snapshots and zero failures per engine. Ledgers: `/home/ubuntu/shots/pr2/spacing-chromium/` and `/home/ubuntu/shots/pr2/spacing-webkit/`. Native Safari was not checked. Suggested next skills: uiux-congress and design-taste-frontend for the separate Clear Signal ticket.

## Latest checkpoint — IOS11 shared category/Ask AI spacing

- [Fact] Started at `67900b39ae20e32cd87d27ef630438c2eda836c7` on `devin/1795084058-ios-capacitor`. SHUAI now authorizes a separate spacing commit and push, including previously local IOS9/IOS10 commits. IOS11 is complete in the commit containing this checkpoint. Ticket `.scratch/tickets/IOS11-spacing.md` contains measurements, verification and evidence limits.
- [Fact] Shared reproduction: category action's `padding:8px 0` leaves 1px DOM text/icon insets; field/action heights differ (48/44). Native screenshot has ~0.33 CSS px label-to-border clear paint. Shared new-category grid now stacks on phones, uses 12px gaps, 16px input/action padding and equal 48px heights. Native right-label paint gap is now 116.33px (centered full-width action); 402/390px web content insets are 117.02/111.02px. Wider row actions retain 17px insets including border. Existing 16px font and >=44px targets remain.
- [Fact] Ask AI's two-column list with outside markers was crowded at native 402px (6.67px actual text-to-marker paint gap; web font-advance estimate 7.69px), and wrapped spending labels at 390px. Phone list now has one column and 12px row gaps. Desktop keeps two columns with 32px gutters. Also fixed 6px Try asking row gaps to 12px, and the adjacent phone category input's 10px padding to 16px. Native list now has 19–20.67px clear vertical ink gaps. No palette, typography, financial or share behavior changes.
- [Fact] Extended `scripts/spacing-audit.mjs` for action text/SVG insets, input padding, field/action gap/alignment, and Ask AI row/column clearances. Updated `docs/UI-QUALITY.md` inventory. New checks fail on original CSS in 8 states at 390/402px; no existing checks weakened. Marker advance remains an estimate; native pixel calipers independently verify actual paint.
- [Fact] Final gates: Node module-mocks suite 108/108; lint exit 0; production build complete; rendered HTML 2/2; full Chromium/WebKit 900-state matrix zero failures/spacing issues; visual regression script passes at 1440/768/390. Native sync 0.12s; restored SPM minimum 15.4 before Xcode `** BUILD SUCCEEDED **`; reinstalled/relaunched on iPhone 17, PID 13273, subsequent relaunch PID 13753. Logs `/Users/devin/ios11-*.log`; audit ledgers `/Users/devin/ios11-spacing/`; visual script artifacts moved to `/Users/devin/ios11-visual/`. Taste inspector returned 0 FAIL, 3 WARN on the existing book-setup screen (cream, title size, empty hero area); kept ADR 0006's approved look. No full manual inspection claim for all 900 automated states.
- [Fact] Captured and opened `/Users/devin/ios-shots/spacing-add-category.png` (software keyboard after submitting category; focused field, Add and Save visible), `spacing-askai-list.png` expanded and `spacing-askai-list-collapsed.png`. Opened 390px WebKit screenshots `/Users/devin/ios11-web-after/390-{category,askai-expanded,askai-collapsed}.png`, Chromium phone and WebKit desktop matrix counterparts, and taste phone/tablet/desktop renders. Close still dismisses after expansion. Baselines/measurements: `/Users/devin/ios11-web-before/`, `/Users/devin/ios11-native-calipers.log`.
- [Unknown] Physical-device/iOS 15.4 and landscape remain unverified. Suggested next skill: uiux-congress for further visual findings. Optional OCR emitted an unsupported VM GPU warning; used CoreGraphics calipers instead. No app environment or gate was blocked. Ephemeral external Playwright link is removed before commit; no dependency or shared config edits.

## Latest checkpoint — IOS9 dialog safe areas / IOS10 keyboard layout

- [Fact] Starting HEAD `cc571ee9c9bd6fd76e7ea37883577b6ef2c2719e` on `devin/1795084058-ios-capacitor`. User requested two separate local commits and no push. IOS9 CSS commit is `67e3693f94f282d6dc4982e4d5733bfc89718f64`; IOS10 adapter/tests are in the commit containing this checkpoint. No unrelated UI or financial changes.
- [Fact] Native Ask AI/size dialogs are centered within top/bottom safe insets with a reduced maximum height. Added legacy full-screen node-detail to the existing native garden-dialog top inset. Current garden dialog verified on screen; legacy node-detail/size routes checked in code only. Expanded Ask AI's border/Close clear status icons; Close retains its existing >=44px target and pressing it dismisses the expanded sheet.
- [Fact] Reproduced category submission moving the focused name input under the keyboard, because category insertion changes layout without another focus event. Native startup now observes body layout and window resize while the keyboard is visible, reusing existing field scrolling. Disposes both new subscriptions. Regression covers resize/layout, missing focus, hidden keyboard and cleanup; web startup remains unchanged.
- [Fact] Final 108 Node tests pass, lint exits 0, production build completes, rendered HTML passes 2/2, native sync finishes in 0.078s, Xcode reports `** BUILD SUCCEEDED **`. Restored app SPM to iOS 15.4 after sync. Reinstalled/relaunched on iOS 26.5 iPhone 17 (PID 10982). Logs: `/Users/devin/ios9-10-{tests,lint,build,rendered,ios,xcode}.log`. Chromium/WebKit spacing audit: 450 states each, zero failures (`/Users/devin/ios9-10-spacing.log`, ledgers in `/Users/devin/ios9-10-spacing/`).
- [Fact] Captured and opened `/Users/devin/ios-shots/fix-askai-safearea.png`, `fix-category-keyboard.png`, `fix-garden-safearea.png`, and category baseline `fix-category-keyboard-before.png`. Category screenshot follows submission with software keyboard still up and no manual scroll: focused New category name, Add category and Save allocations are visible. Simulator was paused while the parallel Safari check used it, then resumed on release. No commits pushed.
- [Unknown] Physical-device/iOS 15.4 and landscape appearance remain unverified. Suggested follow-up skill: uiux-congress for further native visual changes. Existing CI fixes through cc571ee were green; these local changes have not been sent to CI.

## Latest checkpoint — IOS8 visual CI focus handoff

- [Fact] Starting HEAD `78468a4` on `devin/1795084058-ios-capacitor`. PR 24 job 136727159452 (Lint, build & test) passed; visual job 136727273698 failed with `Screenshot capture failed`. The log tool truncates the middle, so its original assertion is unavailable. No infrastructure retry was used.
- [Fact] Ran the full screenshot script against both PR HEAD and fetched main `d82390c` in a separate worktree. Both failed at checkCategoryEdit line 103 on tablet: actual activity `2000 → 0` then `0 → 375`, rather than one `2000 → 375` edit. Logs: `/Users/devin/pr24-ci-repro.log` and `/Users/devin/pr24-main-repro.log`. Main's last CI was green; this is a timing-dependent failure, not an invariably broken main build.
- [Fact] `go()` defers heading focus with setTimeout. openAllocations clicked settings and allocation navigation without the focus handoff already used by navigate(). Changed those two clicks to navigate() so the test waits before clearing/typing. No application behavior, assertion, workflow, dependency or lockfile change. Existing category-edit regression is the public test seam.
- [Fact] Fixed screenshot script passes at 1440, 768 and 390px (`/Users/devin/pr24-ci-fixed.log`); lint and diff whitespace checks exit 0. Reused unchanged IOS7 application gates: 108 Node tests, production/rendered HTML, Pages/iOS/Xcode builds and 900-state spacing audit; only the screenshot driver changed. Current CI will independently rerun the workflow's application gates and screenshot/spacing scripts.
- [Inference] The reproduced focus race explains the visual CI failure; the exact original CI assertion cannot be confirmed from truncated logs. Push the separate fix and watch PR 24 with wait_mode all; final CI result is reported in the session completion message. Suggested follow-up skill: tdd for any newly exposed regression.

## Latest checkpoint — IOS7 PR 25 integration complete

- [Fact] Merge commit `8a25852a3773ca6944ebc37209c4eef4895bb83d` preserves main's redesign and native adapter wiring. The follow-up CSS fix is in the commit containing this checkpoint. Only `app/book/budget-app.tsx` conflicted; main's ProjectWorkspace UI won, with native startup at BudgetApp and native share/export/print calls inside ProjectWorkspace retained.
- [Fact] Fixed native selector regressions: `.product-topbar` now receives top/side safe-area insets; keyboard-open navigation hiding has enough specificity to beat redesigned mobile navigation; full-screen garden dialogs clear the status area. Native drag controls/branches suppress selection and callouts. Shared print CSS now hides the renamed product header; simulator print preview exposed the header/mode switch in the PDF before this fix.
- [Fact] Final gates after the last CSS change: all 108 Node tests pass (0 failures), lint exits 0, production build completes, rendered HTML passes 2/2, Pages builds in 108ms, iOS sync finishes in 0.099s, and Xcode reports `** BUILD SUCCEEDED **`. Logs: `/Users/devin/pr25-final-{tests,lint,build,rendered,pages,ios,xcode}.log`. Restored app SPM to iOS 15.4 after sync; all four Xcode deployment settings remain 15.4. Reinstalled and relaunched iOS 26.5 iPhone 17, PID 4898.
- [Fact] Walked book creation, project budget and category allocation, saved a paid entry, inspected Board totals ($5 approved / $1 paid / $4 room left), opened category and entry nodes, dragged a category with no selection callout or document movement, and scrolled the board. Software keyboard and Previous/Next/Done are visible; Save entry is reachable after Done and a swipe. Native report, Markdown and CSV sheets open; filenames are clean. Native print preview excludes the product header after the fix and Share produces a 37 KB PDF. Ask AI opens the native read-only pack share, cancellation displays `Sharing cancelled. Your book has not changed.` without a download offer, and Copy displays success. New book, allocation and paid entry survive termination, reinstall and relaunch.
- [Fact] Captured and opened screenshots in `/Users/devin/ios-shots/`: `pr25-start-budget.png`, `pr25-plan-category.png`, `pr25-log-spending.png`, `pr25-see-where-i-stand.png`, `pr25-share-report.png`, `pr25-board.png`, `pr25-board-categories.png`, `pr25-board-drag.png`, `pr25-node-detail.png`, `pr25-keyboard.png`, `pr25-native-report-share.png`, `pr25-markdown-export.png`, `pr25-csv-export.png`, `pr25-print-pdf.png`, `pr25-pdf-share.png`, `pr25-askai.png`, `pr25-askai-native-share.png`, `pr25-askai-cancel.png`, `pr25-relaunch.png`; initial regression evidence is `pr25-board-before.png`.
- [Fact] Additional screen-layout audit completed on Chromium and WebKit: 450 states each, 0 failures and 0 spacing issues, including 44px target checks. Evidence: `/Users/devin/pr25-spacing.log` and `/Users/devin/pr25-spacing/ledger-{chromium,webkit}.json`. Playwright was installed outside the repo at `/Users/devin/native-audit`; the temporary ignored node_modules symlink was removed. No dependency/lockfile changes.
- [Fact] Current ProjectGarden uses document scrolling and category shuffle, not the older freeform NodeBoard canvas; custom canvas pan/pinch are not exposed by this redesigned screen. Preserved main's behavior rather than adding gestures. Touch drag movement was checked, but cross-category drag/drop reorder and physical two-finger gestures were not checked. The small report currently spans two A4 pages in native print preview; no content was missing.
- [Unknown] Physical-device/iOS 15.4 execution, Safari standalone on device, third-party share delivery, actual Save to Files completion, printing to hardware, and elastic overscroll outside the tested drag remain unverified. No remaining native-specific visual regression was observed on the checked surfaces. No AI/domain/Worker/CI configuration changes were made beyond merged main content.

## IOS7 merge checkpoint (before walkthrough)

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `314ae227d20e4410c0d40083cb6ea6b0e037fc60`; merged main at `d82390c`. Only `app/book/budget-app.tsx` conflicted: retained main's workspace/components and outline CSV button; retained native registration once at BudgetApp startup and async export/share/print inside ProjectWorkspace. Ask AI branding auto-merged with native cancellation intact. CSS auto-merged. Main's domain/library/CI changes are merge content, not additional native edits.
- [Fact] All 108 Node tests (including rendered HTML), lint, production build, Pages and iOS build/sync passed. Restored the app SPM minimum to 15.4 after sync. Gate logs are `/Users/devin/pr25-*.log`.
- [Fact] Upstream font-license files have existing CRLF/trailing whitespace; left them unchanged. Native touch, keyboard, safe-area and OS-sheet walkthrough remains in progress and will be recorded in a follow-up fix/checkpoint commit.

## Latest checkpoint — IOS6 PR 21 merge

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `ac1a139efa484984e222dd482d6891310c6b25a8`; merged `origin/main` at `2e98ff0` without rebasing. IOS6 completes in the merge commit containing this checkpoint. Only `app/book/budget-app.tsx` conflicted. Kept PR 21 category draft commits, typed notifications, note modes, activity and Money flow recovery with native startup, report sharing, async file export and print. CSS auto-merged and retains safe-area coverage, 16px native fields and 44px targets. Ask AI native registration and cancellation remain intact.
- [Fact] All 66 Node tests, lint, production build, Pages build, native build/sync and simulator Xcode build passed. Restored the app SPM minimum to 15.4 after sync. Reinstalled and launched on the iOS 26.5 iPhone 17 simulator.
- [Fact] Inspected screenshots under `/Users/devin/ios-shots/`: `pr21-overview.png`, `pr21-money-flow-recovery.png`, `pr21-activity.png`, `pr21-notes-preview.png`, `pr21-keyboard.png`, `pr21-save.png`, `pr21-report-share.png` and `pr21-print.png`. Category amount commits appear once in activity. Removing the followed category recovers to Home & bills with its connected entries. Notes preview displays saved text. Numeric input stays above the keyboard with Previous/Next/Done; after Done, a normal swipe exposes Save spending. Report sharing opens the native sheet; print opens a one-page report preview. No content appeared behind the status area and no broken layout was observed on these surfaces.
- [Fact] Disabled Simulator's connected hardware keyboard to expose the software keyboard for verification. Simulator-only category edits/removal changed the local test book, not repository data.
- [Unknown] Physical-device behavior, third-party share delivery and printing to a printer were not checked. The browser Playwright screenshot workflow was merged but not run locally in this ticket; desktop/tablet visual acceptance remains with CI. Suggested follow-up skill: `.agent/skills/uiux-congress/SKILL.md` for any further visual changes.

## Latest checkpoint — IOS5 Ask AI cancellation

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `e9bf063`; IOS5 completes in the commit containing this checkpoint. Retained SHUAI's native AbortError handling and added cancellation/error coverage in `tests/ai-share.test.mjs`; updated the platform integration expectation.
- [Fact] Lint, production build, all 64 Node tests (including rendered HTML), native build/sync and Xcode simulator build passed. Plain `node --test tests/platform.test.mjs` fails with `TypeError: mock.module is not a function`; the existing module-mock tests require `--experimental-test-module-mocks`.
- [Fact] Restored the app SPM platform to 15.4 after sync, rebuilt, reinstalled and launched. Dismissing the native Ask AI share sheet shows `Sharing cancelled. Your book has not changed.` with no download offer. Inspected `/Users/devin/ios-shots/askai-cancel.png`.

## Latest checkpoint — IOS4 Ask AI merge

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `1d1dd66`; merged `origin/main` at `f4fd345` without rebasing. Only `app/book/budget-app.tsx` conflicted. Kept Ask AI imports/state and the native adapters, async exports and startup effect. Package/lockfile and shared CSS merged without manual dependency edits.
- [Fact] Native startup registers Ask AI text sharing and clears the hook on effect cleanup. Native cancellation maps to AbortError; the existing Ask AI UI's error handling remains unchanged. Browser and clipboard behavior are unchanged. Ticket: `.scratch/tickets/IOS4-ask-ai-integration.md`.
- [Fact] Lint, production build, all 63 Node tests (including rendered HTML, Ask AI and platform), Pages/native builds and simulator Xcode build succeeded. Restored the app SPM minimum to 15.4 after sync; Xcode deployment targets remain 15.4.
- [Fact] Reinstalled and launched on the booted iPhone 17 simulator. Inspected `/Users/devin/ios-shots/askai-sheet.png` and `askai-native-share.png`: Ask AI shows clipboard success; the native share sheet previews the read-only budget pack. Simulator clipboard independently contained the pack.
- [Unknown] Delivery to third-party AI apps and physical-device behavior are not verified. No additional IOS4 implementation remains.

## Latest checkpoint — IOS3 minimum version

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `fe7735166d25cbc4a483164c38b8037698d826d6`. IOS3 is complete in the commit containing this checkpoint. Ticket: `.scratch/tickets/IOS3-minimum-version.md`.
- [Fact] App/project deployment targets and app SPM platform are iOS 15.4. Plugin packages and domain/model code are unchanged. `build:ios` exits 0; simulator Xcode build prints `** BUILD SUCCEEDED **` after the final manifest edit.
- [Fact] Capacitor sync rewrites the app SPM platform to iOS 15.0, but preserves Xcode deployment targets at 15.4. Restored the app SPM minimum after sync and documented this manual step in `docs/ios.md`.

## Latest checkpoint — IOS2 simulator fixes

- [Fact] Branch `devin/1795084058-ios-capacitor`, starting commit `bb942c3`. IOS2 is complete in the commit containing this checkpoint. Ticket: `.scratch/tickets/IOS2-simulator-fixes.md`.
- [Fact] Native startup restores Previous/Next/Done. Focus changes scroll the active field after native keyboard resize. Mobile navigation hides while the native keyboard is open. Exports use unique cache folders with clean filenames and recursive cleanup. A fixed opaque top safe-area strip covers scrolled content; print hides the strip. Ask AI remains unchanged; its future share hookup is documented only.
- [Fact] Gates: platform 11 passed; domain/model/Markdown 39 passed; rendered HTML 2 passed; lint, production build, Pages build, native build/sync and simulator Xcode build exit 0. Typecheck retains the same three pre-existing Cloudflare errors documented under IOS1.
- [Fact] Reinstalled and launched the iOS simulator app. Inspected screenshots in `/Users/devin/ios-shots/`: `fix-keyboard.png` (numeric keypad and toolbar), `fix-scrolled-save.png` (opaque status area and reachable Save), `fix-report-share.png` and `fix-csv-share.png` (clean share-sheet names). iOS hides the extensions in these sheet titles; the cache file was named `budget-finance.csv` inside a UUID folder and disappeared after dismissal.
- [Unknown] Safari standalone and physical-device behavior were not visually verified. The safe-area rule is shared CSS, not native-only. No further IOS2 work is blocked; real-device acceptance and PR #23 integration are separate follow-ups.

## Latest checkpoint — IOS1 native wrapper

- [Fact] Branch `devin/1795084058-ios-capacitor`, based on `main` at `69468480b8b847426b86ea4da317cf126b799a34`. Current commit is the commit containing this checkpoint. Ticket: `.scratch/tickets/IOS1-capacitor.md`.
- [Fact] Capacitor 8.6.2 uses Swift Package Manager. The existing Pages client builds separately into `dist-ios`; Pages/Worker configuration and domain/schema/sync are unchanged. Build instructions: `docs/ios.md`.
- [Fact] Gates: domain/model/Markdown 39 passed; native adapter 9 passed; rendered HTML 2 passed; lint, Worker build, Pages build, native build/sync and simulator Xcode build exit 0.
- [Fact] Typecheck retains only three pre-existing Cloudflare errors (missing `cloudflare:workers`, `Fetcher`, `D1Database`). A clean `git archive main` with the same installed dependencies produces the same three errors.
- [Fact] Installed and launched `com.woussc.elliesbook` on iOS 26.5 iPhone 17. Inspected `/Users/devin/ios-shots/launch.png`: onboarding renders with safe-area spacing and dark status text.
- [Unknown] Native share destinations, print preview, keyboard interaction and physical-device behavior still need interactive verification. Adapter tests cover routing, empty exports, errors, cancellation and cache cleanup; they do not verify system sheets.

## Latest checkpoint — QA1 baseline money findings

- [Fact] Branch from `main` @ `5505b30`. Ticket: `.scratch/tickets/QA1-baseline-money-fixes.md`, completed in this change.
- [Fact] F1 fixed in `computeLifecycleLineage`: a `LifecycleTransition` between lines on different spending lines no longer reduces Open Commitment. Regression test `QA baseline F1` failed before the fix and passes after it.
- [Fact] F2–F5 live only in legacy Studio screens (`app/page.tsx`) and are left unchanged; see the ticket table. PR 16 `look-b-model.mjs` forecast gap is noted for PR 16.
- [Fact] `node --test tests/budget-domain.test.mjs`: 31 passed. `pnpm run lint`: exit 0. `pnpm run build`: exit 0. `node --test tests/rendered-html.test.mjs`: 4 passed. PR 15 `look-a-preview` + domain tests pass with this domain change.

## Latest checkpoint — PR13 intent regression

- [Fact] Branch `feat/wave-13-14`, starting commit `2cc9a02`. Ticket: `.scratch/tickets/PR13-intent-toggle.md`, completed in this change. Current commit: the commit containing this checkpoint (`git rev-parse HEAD`).
- [Fact] `main` at `ccc11e5` already merges PR13. `git diff main...feat/wave-13-14 -- app/page.tsx` was empty before this fix. The pre-merge comparison `main^1...feat/wave-13-14` shows W14-5 relaxed the required-intent guard without changing Single-mode family-wide removal.
- [Fact] The component regression test failed before the fix (Efficiency removed) and passes after it. Single-mode family replacement now applies only when selecting, not deselecting. V2 editor renders all Save blockers in an alert beside Save.
- [Fact] `node --test tests/*.test.mjs`: 34 passed, 0 failed. `pnpm run lint`: exit 0. `pnpm run build`: exit 0.
- [Fact] Extra `pnpm exec tsc --noEmit --incremental false`: exit 2, 15 errors. An untouched worktree at `2cc9a02` produces identical diagnostics after line/column normalization. Typecheck is not a CI step. No unrelated type fixes were made.
- [Fact] Local dev command: `pnpm run dev --host 0.0.0.0 --port 3000`, URL `http://localhost:3000/`, HTTP 200. Sidebar Setup -> Function Library -> Metadata tags. Projects: Setup -> Plan & Budgeting.
- [Unknown] Browser appearance and end-to-end Save interaction remain visually unverified. No Playwright screenshot or taste inspection was run. Next step: UI-test the QA sequence and validation alert.
- Suggested skills for UI verification: `.agent/skills/uiux-congress/SKILL.md`, `.agent/skills/design-taste-frontend/SKILL.md`.

> Address the user as **SHUAI**. Tag consequential claims with `[Fact]` / `[Inference]` / `[Assumption]` / `[Projection]` / `[Unknown]` (per AGENTS.md + ADR 0003).
> This file is written so a brand-new session with zero memory can resume confidently.
> **Checkpoint**: **Wave 12 COMPLETE (`110e2fd`, gate `25/25`), Wave 13 IMPLEMENTED in the local clone (gate `28/28`) & Wave 14 CLOSED (gate `30/30`, uncommitted, nothing pushed)** - latest. Prior waves (7-11) below remain for history.

---

## W13 - Verification Debt Closure, W8 Follow-ups & Cloudflare D1 Multi-Tenant Deployment Frontier (IMPLEMENTED 10 Nov 2026, local clone, uncommitted)

| Field | Value |
| :--- | :--- |
| **Current `main` HEAD SHA** | `[Fact]` `110e2fd` ("Merge pull request #12 — Wave 12 dark canvas re-theme complete", 26 Oct 2026). |
| **Mandatory green gate** | `[Fact]` `node --test tests/budget-domain.test.mjs` = **25/25 passing** on `main` @ `110e2fd`. |
| **CI-only gates** | `[Fact]` `pnpm install` fails HTTP 403 in this sandbox (no `node_modules`). `pnpm run lint`, `pnpm run build`, `tests/rendered-html.test.mjs`, `inspect.mjs --app`, and Playwright are CI-only (ADR 0003). |
| **Wave 13 Ticket Files** | `[Fact]` `.scratch/tickets/W13-verification-debt-and-w8-followups.md` (`W13-T1`, `W13-T2`, `W13-T3`) and `.scratch/tickets/W13-d1-multitenant-auth-deployment.md` (`W13-D1`, `W13-D2`, `W13-D3`, `W13-D4`). |
| **Hard Guardrails** | `[Fact]` Coordinate Invariance (ADR 0002) governs every ticket: do NOT touch `app/budget-domain.mjs`, `worker/index.ts`, `ci.yml`, `pages.yml`, `vite.config*`, or `AGENTS.md` §2. Do NOT touch open PR #4. |

### Completed vs. In-Progress vs. Proposed Ticket IDs
- `[Fact]` **Completed (`main` @ `110e2fd`)**:
  - **Waves 1–6**: Core domain engine (`app/budget-domain.mjs`), 14-table Drizzle schema (`db/schema.ts`), dual-mode graph + Obsidian vault round-trip, `/api/sync` baseline, approachability & mobile bottom-sheet redesign.
  - **Wave 7 (`W7-T1`..`W7-T5`)**: Graph-first default landing (`c44de9d`), plain-language dual-mode toggle (`ceef89f`), "open PO" jargon removal (`f1c987d`), 1440px `.eb-plan-table` fit + plain-language hybrid sync affordance (`4fa8068`).
  - **Wave 8 partial (`W8-candidate-A` CSS/test + `W8-candidate-B` basic re-anchor)**: Landed in `tests/budget-domain.test.mjs` (test #15, line 759, & test #20, lines 909-943), though `.scratch/tickets/W8-post-wave7-followups.md` was left marked `proposed` and `W8-candidate-A` still awaits SHUAI's keep/revert confirmation (`W13-T2`).
  - **Wave 10 (`WS-A`..`WS-D`)**: Quiet app-screen token architecture, training-mode removal, sample-data loader, shared 1:1 coordinate SVG edges, dependency-free markdown renderer (`app/markdown-render.tsx`), Setup common business intent.
  - **Wave 11 (`W11-T1`..`W11-T4`)**: Vendored `ui-ux-pro-max` + `impeccable` and wired `.agent/skills/uiux-congress/SKILL.md` + ADR 0007.
  - **Wave 12 (`W12-WS-A`, `W12-WS-B`, `W12-WS-C`, `W12-WS-D`)**: All 4 dark-canvas re-theme workstreams merged at `110e2fd`; domain gate advanced from `21/21` to **25/25**.
  - **Wave 13 `W13-T1` (10 Nov 2026)**: Wave 12 / Wave 8 status & gate-count debt closed (W12 ticket `done` at 25/25, ADR 0008 accepted, W8 ticket reconciled) and the `W8-candidate-B` hybrid sync UI guard hardened (three plain-language states + `fetch("/api/sync")` wiring + comment-only obsolete phrasing); gate 25/25 green.
  - **Wave 13 `W13-T2` (10 Nov 2026)**: 390px `.eb-plan-table` stacked cards kept & dark-tuned per Gate 1 (card `--eb-surface`, `1px --eb-line` separators, `--eb-muted` labels, tabular figures, zero banned ornament); test #20 extended; Open Items #1–#3 closed.
  - **Wave 13 `W13-D1` (10 Nov 2026)**: Multi-tenant schema (`workspaces`, `workspaceMembers`, `workspace_id` default `ws-local-default` on `businessFunctions` + `projects`) + `db/migrations/0001_canonical_and_workspaces.sql` (16 tables + tenant index, executed clean in real SQLite); gate 26/26 green.
  - **Wave 13 `W13-D2` (10 Nov 2026)**: `resolveSyncContext` (Access email + Bearer + workspace header, local-anonymous fallback), 403 tenant guard, 409 checksum guard, 10 mutable tables on `onConflictDoUpdate`, `budgetVersions` + `auditEvents` append-only, fresh SYNC audit row per write, GET hydrates from D1; gate 27/27 green; semantics verified in real SQLite.
  - **Wave 13 `W13-D3` (10 Nov 2026)**: Optional workspace id in the workbench (localStorage `ellies-book-workspace-sync-v1`, plain-language field by the backup button); `X-Ellie-Workspace-Id` sent when set, Bearer only from `sessionStorage` when configured; guarded sync copy verbatim; gate 28/28 green.
- `[Fact]` **In-Progress Ticket IDs**:
  - **None** (`0` in-progress tickets; working tree is clean on `main` @ `110e2fd`).
- `[Projection]` **Next Unblocked Frontier Tickets (Ready to Execute Immediately)**:
  1. **`W13-T3` (Unblocked in Build-Capable CI Env)**: Run `pnpm run lint && pnpm run build && node --test tests/rendered-html.test.mjs` + `inspect.mjs --app` at `1440px / 768px / 390px` (waivers on canvas only; zero waivers on data surfaces).
- `[Fact]` **Wave 13 implementation COMPLETE in the local clone (10 Nov 2026, uncommitted, nothing pushed)**: `W13-T1` (status debt + sync guard), `W13-T2` (390px cards kept & dark-tuned), `W13-D1` (schema + migration), `W13-D2` (auth/upsert sync), `W13-D3` (workbench wiring). Gate **28/28** green. Remaining: `W13-T3` (CI-only visual/build gate) and `W13-D4` (deferred live cutover; needs Cloudflare account/D1 ids + a separate approval).
- `[Projection]` **Deferred**:
  - **`W13-D4` (Live Cloudflare D1 Provisioning & Remote Cutover)**: **Deferred** until `W13-D1..D3` merge and SHUAI supplies the `[Unknown]` Cloudflare account / D1 `database_id` values outside the offline sandbox.

---

## W14 - Triage of the Qwen Wave 12 Review v2 Findings (TRIAGED 10 Nov 2026, no implementation)

| Field | Value |
| :--- | :--- |
| **Ticket file** | `[Fact]` `.scratch/tickets/W14-qwen-review-v2-triage.md` (triage only, no code changes). |
| **Source** | `[Fact]` Qwen review v2, 10 Nov 2026, full files in 32 chunks with grep verification (241 parsed, 143 verified, 98 dropped). Model gate said BLOCKED (36 blockers). Full record `.scratch/reviews/W12-qwen-review-v2.md`. |
| **Result** | `[Fact]` 15 plausible items triaged against the code at `110e2fd`: 4 REFUTED (W14-3, W14-6, W14-9, W14-12), 5 DROPPED as dead code (W14-4, W14-7, W14-8, W14-10, W14-11 — all in `void`-marked Legacy components), 4 DROPPED as intended (W14-1, W14-2, W14-5, W14-15), 2 DROPPED as unreachable (W14-13, W14-14). **Zero confirmed defects. No fix recommended.** Five optional polish notes recorded in the ticket. |
| **Decision needed** | `[Projection]` SHUAI's call: (A) close Wave 14 as triaged with zero fixes (recommended), (B) take up any optional polish note as a small implementation slice, or (C) second opinion from agy on the five dropped-as-intended items. |
| **Open note** | `[Fact]` The 107 polish findings from the v2 review were not triaged. They live only in `/kaggle/working/w12-review-v2.md` in the still-running Kaggle session; pull them into the repo before that session ends if SHUAI wants them kept.
| **Second opinion** | `[Fact]` SHUAI chose Option C (agy second opinion) 10 Nov 2026 ~21:04. First attempt: the agy run (Gemini 4 Argon, plan mode, bare `--continue`) was killed by a runtime restart at ~22:54 after ~1h46m with no verdict saved — its output lived in `/tmp`, which the restart wiped, and no resumable conversation was found. Nothing was changed in the repo (read-only run). `[Fact]` Re-run 11 Nov 2026 ~00:16 (SHUAI approved): fresh run failed at once with an explicit error — headless agy cannot run shell commands without a `command` permission it cannot prompt for, so `git show` was auto-denied ("jetski: no output produced"). The bare `--continue` resume then ran the full 10-minute bound and printed nothing (verdict file `.scratch/reviews/W14-agy-second-opinion.md` is 0 bytes). `[Inference]` The permission denial is the root cause of both the stalls and the long silent runs. `[Fact]` The prompt now lives in the repo at `.scratch/reviews/W14-agy-second-opinion-prompt.md` (no longer /tmp-only). `[Fact]` SHUAI then chose the no-permission route 11 Nov 2026 00:35: Jinggru extracted the cited code at `110e2fd` into `.scratch/reviews/W14-agy-input-110e2fd.md` and agy read only files. **Verdict landed 11 Nov 2026 ~00:40, saved at `.scratch/reviews/W14-agy-second-opinion.md`: AGREE 4 of 5, DISAGREE 1 of 5 (W14-5, should-fix/polish).** W14-5 flips to a real defect — the toggle blocks deselection unconditionally and the family can be switched to multi at runtime; Jinggru verified both claims plus two errors in its own W14-5 triage. Agy also found a W14-1 nuance (baseline total counts only the first item for multi-item unapproved projects, verified) and W14-2/W14-15 polish notes. None is a blocker.
| **Implementation slice** | `[Fact]` **Wave 14 CLOSED 11 Nov 2026.** SHUAI approved the fix slice 00:48. W14-F1 (`TagPicker.toggle` last-tag guard + "required" caption, `app/page.tsx`) and W14-F2 (baseline total sums all items, `app/ellies-book-workbench.tsx`) implemented in the local clone with one guard test each; domain gate **30/30** green (29/29 after F1, 30/30 after F2). Nothing committed, nothing pushed. Remaining frontier: W13-T3 (CI-only) and W13-D4 (deferred).

---

## W12 - Dark canvas re-theme + whole-app interaction model — COMPLETE (Merged at `110e2fd`)

| Field | Value |
| :--- | :--- |
| **Merged Commit SHA** | `[Fact]` `110e2fd` on `main` (Merge PR #12, 26 Oct 2026). |
| **Mandatory Gate** | `[Fact]` `node --test tests/budget-domain.test.mjs` = **25/25 passing** (advanced from `21/21` at W12 planning by adding 4 test suites: `WS-A`, `WS-B`, `WS-D`, `WS-C`). |
| **Governing ADR** | `[Fact]` **ADR 0008** `docs/adr/0008-dark-canvas-retheme-and-interaction-model.md` — supersedes ADR 0006 for the dark luminous canvas hero and amends ADR 0006 for legibility-disciplined dark data surfaces. |
| **Coordinate Invariance** | `[Fact]` Held across all four workstreams (ADR 0002): `app/budget-domain.mjs`, `db/schema.ts`, and `app/api/sync/route.ts` were untouched; `deriveNodeStatus`, bezier gradient ribbons, and `.eb-minimap` operate purely on view state. |

### Verified Wave 12 Workstream Outcomes (`25/25` green)
| Workstream | Verified Outcome (`[Fact]`) | Test Guard in `tests/budget-domain.test.mjs` |
| :--- | :--- | :--- |
| **W12-WS-A** (Foundation) | Dark `--eb-*` `:root` ramp (`#060910` ground, `#0e1320` sheet, `#161c2b` surface, `#1c2437` raised, `#e8ecf4` soft ink, `#35c08a` accent, status + canvas tokens), raised `.eb-nav-item.is-active` space marker, and `.eb-surface-tabs` top in-surface tab scaffold (2px accent underline). | Test #22 (lines 1024–1083) |
| **W12-WS-B** (Canvas Hero) | Dark luminous `.eb-graph-node` cards (`--eb-node-glow`), `deriveNodeStatus()` badge (`go`/`alert`/`warn`/`idle` resting), status-gradient bezier flow ribbons (`#eb-edge-grad-*`), right-docked vertical `.eb-canvas-controls`, bottom-right `.eb-minimap` writing `pan` only, and committed `.taste-skill/direction.json` scoped allow-list (`glass`, `gradient`, `heavy-shadow`, `icon-chips`). | Test #23 (lines 1085–1162) |
| **W12-WS-C** (Data Surfaces) | KPI strip with `renderSparkline()` (`.eb-sparkline`) + right-aligned `tabular-nums` lead figure at `--eb-step-h1`; dark-legible `.eb-plan-table` and canonical tables with pale-tint status pills, lightness-step hover (`--surface-2`), `--eb-accent-soft` selection, Reports switcher wired to `.eb-surface-tabs`, and zero gradient/shadow/glass on any data class. | Test #25 (lines 1247–1310) |
| **W12-WS-D** (Setup + Notes) | Setup dominant `.setup-intent` `h1` (`Common business intent`, `70ch`) over flat `--eb-sheet` `.definition-card` panels + bordered dark form inputs; Notes `.eb-md-document` (`16px`/`1.6`/`70ch`) via `renderMarkdownDocument()` with accent-lift `.eb-wikilink-pill` and `.eb-tag-pill` preserving `jumpToNode` and tag filtering; zero gradient/shadow/glass on any Setup/notes class. | Test #24 (lines 1164–1245) |

### Stale Gate Counts Corrected in This Handoff (`[Fact]`)
- Historical sections below record the gate count at the time each earlier wave landed (`Wave 7` = `19/19`, `Wave 10` = `20/20`, `Wave 11` / `Wave 12 plan` = `21/21`, `W12-WS-C branch` = `24/24`).
- The canonical current gate count on `main` @ `110e2fd` is **25/25**.

---

## W11 — UI/UX Congress Skills (PLANNED this session)

| Field | Value |
| :--- | :--- |
| **Branch** | `[Fact]` `feat/congress-uiux-skills`, off `main` @ `c6f71a0` (Wave 10 UI overhaul merged + live on Pages). |
| **Gate** | `[Fact]` `node --test tests/budget-domain.test.mjs` = **21/21** at branch creation (baseline, unaffected by docs/vendoring). |
| **Request** | `[Fact]` SHUAI: install two GitHub skills and blend them with the taste-skill into a single routed "congress of UI/UX design workflow". Skills: `ui-ux-pro-max` (MIT v2.15.0, `nextlevelbuilder/ui-ux-pro-max-skill`) + `impeccable` (**Apache 2.0** v4.7.1, `pbakaus/impeccable`). |
| **Reach** | `[Fact]` General web + npm + `git clone` BLOCKED (403). Both target repos reachable ONLY via the `gh` gateway (`gh api .../contents/<path> --jq .content | base64 -d`). Skills' scripts CANNOT run in-sandbox → vendored as REFERENCE. |
| **Task state** | `[Fact]` `.agents/tasks/task-congress-uiux-skills/` (context.json + FEAT-001..004 + task.json). |
| **Artifacts authored** | `[Fact]` `docs/VENDORING-PLAN-congress.md` (exact source→dest file sets + exclusions) and `.scratch/tickets/W11-uiux-congress.md` (T1-T4). |

### The blend (congress) — synthesis recorded
- `[Inference]` **taste-skill** (`.agent/skills/design-taste-frontend/`) = ART DIRECTION + the anti-slop VERIFICATION GATE (`scripts/inspect.mjs --app` at 1440/768/390 + critique rubric). Owns PASS/FAIL.
- `[Inference]` **ui-ux-pro-max** (`.agent/skills/ui-ux-pro-max/`) = DESIGN-INTELLIGENCE LIBRARY (styles / 192 palettes / font pairings / 119 UX guidelines / charts / 22 stacks) + design-system token architecture. Grounds decisions; does not mandate a look.
- `[Inference]` **impeccable** (`.agent/skills/impeccable/`) = CRAFT & POLISH LOOP (craft→critique→polish→harden verbs + craft-floor) applied in Operate mode during build and before the gate.
- `[Fact]` **Precedence rule (protects the shipped look)**: **ADR 0006's quiet light app-screen `--eb-*` system stays the binding visual system.** The congress blends PROCESS and taps the LIBRARY; it is NOT a licence to re-skin (no re-theme to kinpaku or any other palette) unless SHUAI explicitly redirects.

### What is DONE vs NEXT
- `[Fact]` DONE this session: all planning artifacts (task state, vendoring plan, W11 tickets, this handoff) + ADR 0007 authored (see below if present). Branch created; gate 21/21.
- `[Projection]` NEXT (coder fan-out, each keeps gate 21/21): **T1** vendor `ui-ux-pro-max` selected files; **T2** vendor `impeccable` selected files; **T3** author `docs/adr/0007-uiux-congress-design-workflow.md` + `.agent/skills/uiux-congress/SKILL.md` (if not already committed); **T4** wire AGENTS.md §3 + CLAUDE.md pointer + the two PROVENANCE/LICENSE pairs. `[Flag]` T4 edits AGENTS.md §3 (previously authorized). Orchestrator publishes; do NOT touch PR #4.

---

## 0. Snapshot (refresh-critical)

| Field | Value |
| :--- | :--- |
| **Git branch at handoff** | `feat/w7-graph-first-landing` (feature branch off `main`; **ALREADY PUSHED** — head of open PR #1 against `main`). |
| **Branch HEAD SHA** | `[Fact]` `4fa8068` ("fix(ux): plan table fits 1440px + clearer local/cloud backup (W7-T3, W7-T5)"). |
| **`main` base SHA** | `[Fact]` `fe0b7d1` ("docs(adr): record ADR 0002 graph-first canvas hero interface..."). |
| **Mandatory green gate** | `node --test tests/budget-domain.test.mjs` |
| **Gate result** | `[Fact]` **19/19 passing** on this branch at `4fa8068`. Progression this wave: 14 (`main`) → 15 (T1) → 16 (T2) → 18 (T4, +2) → 19 (T3/T5, +1). |
| **Can build/lint here?** | `[Fact]` NO. No `node_modules`; `pnpm install` fails HTTP 403. So `pnpm run lint`, `pnpm run build` (`vinext build`), and `tests/rendered-html.test.mjs` CANNOT run in this sandbox. They are CI-only (see ADR 0003). |
| **Can push / open PR here?** | `[Fact]` NO. Planner + coder never publish. The orchestrator pushes the branch and opens/updates the PR. |
| **Telegram notifier** | `[Fact]` Out of scope (no external network / bot). |

---

## 1. Objective

`[Fact]` Deliver the **Ellie's Book** product goal (README): bridge PLAN (projects / work / deliverables / notes) and REALITY (budgets / commitments / POs / invoices / actuals) via:
- Pillar 1: a visual node canvas + Obsidian knowledge graph as the HERO interface;
- Pillar 2: 100% auditable modular tables + clear plan-vs-reality charts;
- Pillar 3: adaptive mobile ops (capture / insight / 1-tap approvals at 390px).

`[Fact]` The core domain engine is DONE (Waves 1-6 committed). Wave 7 closed the **UX cohesion** frontier and made the two locked decisions first-class in the live user flow.

---

## 2. Locked Decisions (confirmed by SHUAI — now REALIZED in the live flow)

- `[Fact]` **Decision 1 (Persistence): HYBRID Local-First + Cloud D1/SQLite.** Matches ADR 0001 Decision 1. Realized in-flow by W7-T5: a persistent plain-language sync affordance ("Saved on this device" → "Backing up to the cloud…" → "Saved here and backed up to the cloud"), pure view-state `syncState: local|cloud|working`; the `/api/sync` contract and domain functions were NOT touched.
- `[Fact]` **Decision 2 (Canvas interaction): DUAL-MODE graph** — structured auto-layout financial DAG (`Project -> WorkPackage -> PurchaseItem -> SourcingAllocation -> Quotation/PO/Invoice`) PLUS a toggleable force/freeform Obsidian `[[wikilink]]` knowledge overlay. Matches ADR 0001 Decision 2 and ADR 0002. Realized in-flow by W7-T1 (graph-first default landing) + W7-T2 (plain-language dual-mode toggle: "Show on map" → "Spending flow" / "Spending flow + notes", pure view-state `showNoteLinks`).

---

## 3. Team Architecture (Kiro-native — see ADR 0003)

`[Fact]` AGENTS.md external-model roles (lead architect, Claude CLI executor, review subagents, Telegram gate) are NOT available in Kiro. They are remapped:
- **Orchestrator + Planner** = lead architect: strategy, spec, tickets, routing, publish.
- **`coder` subagent** = definitive vertical-slice TDD executor (one ticket at a time, commits on a feature branch).
- **`semantic-reviewer` subagent** = dual-gate behavioral/spec review (writes a verdict artifact).

`[Fact]` Preserved discipline: SHUAI address; epistemic tags; controlled language; no multi-step work without a `.scratch/tickets/` file; atomic test-green slices; handoff refresh per wave; 3-strike pivot rule.

`[Fact]` Adapted verification gate: `node --test tests/budget-domain.test.mjs` is the ONLY mandatory green gate in this sandbox. lint / build / rendered-html are CI-only and MUST run in a build-capable env or CI before merge.

`[Note]` ADR 0003 now names the lead-architect model as "Claude (latest model)". AGENTS.md §2 still names "Gemini 4 Argon (High)" — left intentionally unedited (AGENTS.md is SHUAI's operating contract / workspace rule file). See Open Item #3.

---

## 4. Verified ground truth (what exists)

- `[Fact]` `app/budget-domain.mjs`: pure dependency-free domain engine — allocations, budget versions, lifecycle lineage, graph projection, wikilink extraction / backlink index, Obsidian vault serialize/parse, hybrid sync receipt, canonical-table formatters. **UNCHANGED this wave** (Coordinate Invariance, ADR 0002).
- `[Fact]` `app/ellies-book-workbench.tsx`: the main UI. Graph Canvas, Inspector drawer, nodes/edges, wikilinks. `JourneyStep = "overview" | "graph" | "vault" | "tables" | "classic"`; **default is now the graph surface** (W7-T1).
- `[Fact]` `app/page.tsx`: legacy Function Budget Studio shell, reached via a "Setup" sidebar group.
- `[Fact]` `db/schema.ts`: populated Drizzle schema, ~14 canonical tables. **UNCHANGED this wave.**
- `[Fact]` `app/api/sync/route.ts`: GET/POST hybrid D1 + local-first sync endpoint. **UNCHANGED this wave.**
- `[Fact]` `tests/budget-domain.test.mjs`: **19 tests**. Includes `assert.doesNotMatch` source guards that forbid finance/dev jargon in visible copy, plus new W7 guards (graph-first default, "Show on map" lens gating of the inspector "Knowledge backlinks" row, "open PO" jargon removal, hybrid backup plain-language affordance).
- `[Fact]` ADRs: `0001` (hybrid + dual-graph), `0002` (graph-first + adaptive surfaces), `0003` (Kiro-native team + gate; references Claude latest model).

---

## 5. Wave 7 — COMPLETE (all five tickets, dual-gate APPROVED, committed + pushed)

`[Fact]` All on branch `feat/w7-graph-first-landing`:

| Ticket | Outcome (one line) | Commit |
| :--- | :--- | :--- |
| **W7-T1** | Graph-first default landing surface — realizes locked Decision 2 (graph is the hero). | `c44de9d` |
| **W7-T2** | Plain-language dual-mode canvas toggle: "Show on map" → "Spending flow" / "Spending flow + notes" (pure view-state `showNoteLinks`). | `ceef89f` |
| **W7-T4** | Removed residual "open PO" jargon → "Ordered, not yet paid" (heading/legend/inspector label/aria-label); accounting term kept only in `title` tooltips; seed KnowledgeNote (~line 679) intact; inspector "Knowledge backlinks" row gated on `showNoteLinks`. | `f1c987d` |
| **W7-T3** | Plan table fits 1440px — new `.eb-plan-table` CSS (`table-layout:fixed` + 6-col width budget + cell wrap; overrides global `white-space:nowrap`). | `4fa8068` |
| **W7-T5** | Mobile quick-capture confirmed short (Wave 6) + persistent plain-language hybrid local/cloud sync affordance (`syncState`, fail-safe failure copy, "Checksum"→"Reference"); `/api/sync` + domain untouched — realizes Decision 1 legibility. | `4fa8068` |

`[Fact]` Supporting commits on the branch: `c0afbe1` (ADR 0003 + refreshed HANDOFF + W7 backlog), `63433d5` (ADR 0003 lead-architect = Claude latest model).

`[Fact]` Coordinate Invariance (ADR 0002) held on every slice: `app/budget-domain.mjs`, `db/schema.ts`, `app/api/sync/route.ts` never changed.

`[Fact]` Review artifacts: `.agents/tasks/task-graph-first-ux-cohesion/` dated `*-review.md`. Note: `.agents/` is gitignored — local only, NOT committed.

---

## 6. Completed vs. next

`[Fact]` **Completed & committed:**
- Wave 1 — domain engine + Drizzle schema.
- Wave 2/3 — dual-mode graph + Obsidian UI + table workbench + charts.
- Wave 4 — Obsidian vault round-trip + `/api/sync` hybrid D1.
- Wave 5 — approachability redesign (single framed-sheet journey, plain-language copy).
- Wave 6 — plan-table consolidation, plain-language KPIs, mobile bottom-sheet forms.
- **Wave 7 — graph-first landing + end-to-end UX cohesion (this session; see §5).**

`[Projection]` **Next (see `.scratch/tickets/W8-post-wave7-followups.md`):** non-blocking follow-ups seeded as candidate tickets for a future session, plus the CI/visual verification pass and the ROADMAP §5 next step (Cloudflare D1 / multi-tenant auth deployment).

---

## 7. Open items (non-blocking — surfaced by dual-gate review; awaiting SHUAI where noted)

1. `[Closed W13-T2, 10 Nov 2026]` The Overview plan table HAS a 390px stacked-card layout (`@media (max-width: 680px)`, `content: attr(data-label)`, test #20) — the earlier "no true layout" reading was wrong. SHUAI decided Gate 1 (keep & dark-tune, 10 Nov 2026); W13-T2 dark-tuned it (card `--eb-surface`, `1px --eb-line` separators, `--eb-muted` labels, tabular figures, zero banned ornament) and extended test #20. Gate 25/25 green.
2. `[Closed W13-T1, 10 Nov 2026]` Pre-existing test guard `assert.match(src, /Hybrid Sync Snapshot/)` was re-anchored to the visible string "Saved here and backed up to the cloud" (test #15, line 759) and hardened in the hybrid-backup-surface test (all three plain-language states + `fetch("/api/sync")` wiring + comment-only obsolete phrasing). (W8-candidate-B.)
3. `[Closed — Gate 4, 10 Nov 2026]` AGENTS.md §2 still names "Gemini 4 Argon (High)" as lead architect while ADR 0003 now says Claude (latest model). SHUAI decided Gate 4: LEAVE AGENTS.md §2 untouched. No edit made; the discrepancy stands as a known record.
4. `[CI-only]` Visual confirmation at 1440px / 768px / 390px for the plan table (no clipping), the sync affordance (clean wrap), and the mobile capture sheet is still REQUIRED in a build-capable env — cannot be produced in this sandbox.

---

## 8. Required before merge (CI + visual) — reminder

`[Reminder]` In a build-capable env / CI, the orchestrator MUST run:
```
pnpm install && pnpm run lint && pnpm run build && node --test tests/rendered-html.test.mjs
```
plus the real-browser visual inspection at 1440px / 768px / 390px per Open Item #4. The domain gate `node --test tests/budget-domain.test.mjs` is already green at **19/19** on `4fa8068`.

---

## 9. Wave 10 (UI overhaul) PLANNED (ADR 0006 + W10 backlog): ready to fan out

`[Fact]` Planning branch `docs/w10-ui-overhaul-plan` off `main` (`321a72e`). Domain gate on `main` = **20/20**. Artifacts committed:
- `docs/adr/0006-ui-overhaul-taste-skill-direction.md`: the app-screen design direction from the vendored taste-skill (`.agent/skills/design-taste-frontend/`, `--app` rules). ADR number 0006 confirmed free (0004 is on PR #4; 0005 is on main).
- `.scratch/tickets/W10-ui-overhaul.md`: the parallel-safe workstream backlog.

`[Fact]` **Design direction (ADR 0006)**: evolve the existing `framed-sheet` shell. Palette = quiet tinted ground (not #fff), softened near-black ink (not #000), one calm accent under 5% of any screen on the action + one data element only, which answers "too harsh on the eyes". Type = few sizes far apart (13/16/20/24px, body =16px, one 24px h1), which answers "hard to track / not digestible". Nav model = LEFT sidebar switches spaces (grey active pill), TOP bar holds page-specific actions only. "Minimum information, maximum impact" = one question + one dominant element per surface, progressive disclosure, honest empty/zero states, colour means something. House rules: no gradients/glows/resting shadows/rainbow charts/fake dashboards/glass/eyebrows/tracked caps.

`[Fact]` **Workstreams** (exact files each owns, so they parallelize without collision):
- **WS-A (FOUNDATION, blocking)**: tokens + nav-shell restructure + remove training mode + add left-toolbar "Sample data / Developer" button + clean blank default. Files: `app/globals.css` (`:root` + shell/sidebar/top-bar), `app/ellies-book-workbench.tsx` (shell/header/sidebar ~2138-2340 + footer + `mode` prop removal), `app/page.tsx` (training removal + sample-data loader + mount).
- **WS-B**: Obsidian-like canvas (infinite pan/zoom, edges correct at any offset, fit-to-selected-node). Files: `app/ellies-book-workbench.tsx` graph subsystem (~881-905, ~1395-1458, ~2980-3320, edges SVG ~3193-3242), `app/globals.css` `.eb-canvas*`/`.eb-edge*`/`.eb-graph-node`. Root cause found: edges `<svg viewBox="0 0 1220 520">` is a fixed box while nodes pan/scale via CSS transform, so edges break past that bound. **Hard guardrail: ADR 0002 Coordinate Invariance (view state only; do NOT touch `budget-domain.mjs`).**
- **WS-C**: Notes markdown -> polished document. Files: `app/ellies-book-workbench.tsx` vault block (`renderNotePreviewWithWikilinks` ~1928, render ~3476-3760) + NEW in-repo `app/markdown-render.*`, `app/globals.css` `.eb-md*`/`.eb-vault*`. **Dependency recommendation: build a small dependency-free in-repo markdown renderer, NOT a new npm dep** (sandbox can't install; keeps domain engine pure; reuses the existing `[[wikilink]]`/`#tag` tokenizer). A real MD dep is a deferrable follow-up only if CI refreshes the lockfile.
- **WS-D**: Setup redesign (per-team tailored definitions under a common business intent). Files: `app/page.tsx` classic studio components, `app/globals.css` `.studio-*`/`.library-*`/`.definition-*`/`.tag-*`.

`[Inference]` **Parallelization**: WS-A merges first and owns/freezes the one shared region (`:root` tokens + shell/top-level state). Then WS-B / WS-C / WS-D run simultaneously on disjoint JSX blocks and disjoint CSS class families, so no further serialization is needed beyond each rebasing on post-WS-A `main`.

`[Fact]` **Guards that must stay green** (all in `tests/budget-domain.test.mjs`, 20/20): the pinned journey labels (`1. Workflow map`/`2. Overview`/`3. Notes`/`4. Reports &amp; export`), `useState<JourneyStep>("graph")` default, the "Show on map" lens + `showNoteLinks` wiring, the plain-language sync states, the mobile plan-card layout, and the `assert.doesNotMatch` finance/dev jargon guards. Accounting terms stay in `title`/tooltips only. Do NOT touch `budget-domain.mjs`, `db/schema.ts`, `/api/sync`, the Worker, `ci.yml`, `pages.yml`, or `vite.config.pages.ts`.

`[Fact]` **Verification per slice**: local `node --test tests/budget-domain.test.mjs` 20/20; CI `pnpm run lint` + `pnpm run build` + `tests/rendered-html.test.mjs` + `inspect.mjs --app` (0 FAIL at 1440/768/390) + Playwright; visual confirmation on the Pages preview `https://woussc.github.io/Ellies-Book/` after merge.
