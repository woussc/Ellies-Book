# Run Fenu on iOS

Use a Mac with Xcode 26 or newer, Node 22.13 or newer and pnpm 9.15.9.
The project uses Swift Package Manager. CocoaPods is not needed.

[Fact] The app requires iOS 15.4 or newer for WebKit's `crypto.randomUUID()` support.
[Fact] Capacitor sync regenerates the app SPM manifest with iOS 15.0. Restore
`platforms: [.iOS("15.4")]` in `ios/App/CapApp-SPM/Package.swift` after sync.
The Xcode app deployment target stays at 15.4.

```sh
pnpm install --frozen-lockfile
pnpm run build:ios
pnpm run ios:open
```

In Xcode, select the App scheme and an iPhone simulator, then press Run.
For a real iPhone, select your signing team in App → Signing & Capabilities.
Use your own bundle identifier if your team cannot sign `com.woussc.elliesbook`.
For the signed release path, see [Fenu on TestFlight](testflight.md).

The native build uses the same client entry, components and styles as GitHub
Pages. It builds relative asset URLs into `dist-ios`, then copies them into the
iOS project. Run `build:ios` again after web changes. Do not commit these copied
assets or Xcode build outputs. `build:pages` still builds into `dist-pages` with
the `/Ellies-Book/` base path.

The iPhone Home Screen keeps Left to spend, Spending days, Coming up, and Left
to spend & Capture. The Lock Screen widget stays. Budget block, Budget blocks,
and Live Activities are retired. Profile → iPhone status now controls only the
app icon badge, stored as `ellies-book:native-status-enabled`. If an earlier
TestFlight build left a Live Activity showing, launch ends it once. That cleanup
still needs the original ActivityKit attributes type.

Left to spend follows the Board node sizes 1:1 (`FenuNodeSize` in
`ios/App/FenuWidgets/NodeWidgetEntry.swift`): circle is `accessoryCircular`,
s2x2 is `systemSmall`, m4x2 is `systemMedium` and l4x4 is `systemLarge`. Pill,
strip and full nodes make no widget. Tapping the whole circular or small widget
opens `fenu://add-spend`. In medium and large, the `+` is a Link to the same URL
with a 44 × 44 pt frame. The app hands every `fenu://` URL to Capacitor, and
`nativeIntakeRoute` maps `fenu://add-spend` to the quick-add sheet. The widget
keeps the `FenuLeftToSpendWidget` kind, so placed widgets carry over. iOS 15
keeps the small and medium pace view. A negative Left to spend uses
`fenuOverBudget`, which mirrors `--tc-over-budget`.

On iOS, report sharing opens the system share sheet. File exports first write
UTF-8 text to the app cache, then offer Save to Files, AirDrop and other share
destinations. The temporary file is removed after the sheet closes. Printing
opens the iOS print preview using the existing report print styles. Expand the
preview to save or share a PDF. No cloud service is needed.

The keyboard resizes the native web view; the focused field scrolls into view.
The native Previous/Next/Done bar stays available, including on numeric keypads.
File exports keep their original names inside unique temporary cache folders.
The app follows the device light or dark appearance and uses safe-area spacing around the chrome. Dark mode paints the page canvas `#0E0E10`, and the native launch screen, status bar, and web view use the same canvas so no light band shows. Today Cards and Bubbles follow the v13 rules in [v13 Today](design/v13-today.md). Commercial fonts TT Norms and Montreux Grotesk are not stored in this public repository, and the signed TestFlight workflow has no existing step that injects them.
Saved books stay in this app's Application Support/Fenu file store, separate from Safari's storage and from fragile WebKit localStorage.

Before release, test report sharing, Markdown/CSV export, print preview and
keyboard navigation on a real iPhone and iPad. Simulator launch alone does not
verify the available share destinations or a physical printer.

Adapter tests (Node 22.13 or newer):

```sh
node --experimental-test-module-mocks --test tests/platform.test.mjs
```

[Fact] Ask AI registers native sharing at startup. “Share to AI app” opens the
iOS share sheet with the read-only pack text. “Copy for AI” uses the clipboard.
