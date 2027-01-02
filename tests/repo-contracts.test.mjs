import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { usableCardColor } from "../app/book/signal-model.mjs";
import * as moneyTypes from "../app/book/money-types.mjs";
import { LIBRARY_KEY } from "../app/book/library-model.mjs";
import { STORAGE_KEY } from "../app/book/model.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

test("TestFlight is a manual signed release with a profile and matching build number for all three targets", () => {
  const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/testflight.yml"), "utf8");
  const project = fs.readFileSync(path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
  assert.match(workflow, /^on:\n {2}workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^ {2}(push|pull_request|schedule):/m);
  assert.match(workflow, /xcodebuild archive[\s\S]+xcodebuild -exportArchive/);
  assert.match(workflow, /"destination": "upload"/);
  assert.match(workflow, /CURRENT_PROJECT_VERSION="\$BUILD_NUMBER"/);
  for (const [target, suffix] of [["APP", ""], ["WIDGET", ".widgets"], ["SHARE", ".share"]]) {
    const key = target.toLowerCase();
    assert.ok(workflow.includes(`secrets.IOS_${target}_PROFILE_BASE64`));
    assert.ok(workflow.includes(`("${key}", "com.woussc.elliesbook${suffix}")`));
    assert.ok(workflow.includes(`FENU_${target}_PROFILE="$(<"$signing/${key}.uuid")"`));
    assert.ok(project.includes(`PROVISIONING_PROFILE_SPECIFIER = "$(FENU_${target}_PROFILE)"`));
  }
  for (const target of ["App", "FenuWidgets", "FenuShare"]) {
    const plist = fs.readFileSync(path.join(ROOT, "ios/App", target, "Info.plist"), "utf8");
    assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>\$\(CURRENT_PROJECT_VERSION\)<\/string>/);
  }
});

function listFiles(dir, predicate) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

test("pure domain models have no browser DOM, React, or Capacitor dependencies", () => {
  const modelFiles = [
    path.join(ROOT, "app/budget-domain.mjs"),
    path.join(ROOT, "app/book/model.mjs"),
    ...listFiles(path.join(ROOT, "app/book"), (f) => f.endsWith("-model.mjs")),
  ];

  const forbidden = [
    /\bfrom\s+["'](react|react-dom|next\/|@capacitor\/)/,
    /\b(?:window|document)\s*\.\s*[a-zA-Z_$]/,
    /\b(?:localStorage|sessionStorage)\b/,
  ];

  for (const file of modelFiles) {
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    for (const pattern of forbidden) {
      assert.doesNotMatch(
        source,
        pattern,
        `${rel} must stay pure (matched forbidden pattern ${pattern})`,
      );
    }
  }
});

test("every pure model module in app/book has a sibling .d.mts type declaration", () => {
  const modelFiles = [
    path.join(ROOT, "app/book/model.mjs"),
    ...listFiles(path.join(ROOT, "app/book"), (f) => f.endsWith("-model.mjs")),
  ];
  for (const file of modelFiles) {
    const dts = file.replace(/\.mjs$/, ".d.mts");
    assert.ok(
      fs.existsSync(dts),
      `Missing TypeScript declaration file ${path.relative(ROOT, dts)} for ${path.relative(ROOT, file)}`,
    );
  }
});

test("iOS deployment target stays at 15.4 in SPM manifest and Xcode project", () => {
  const spmPath = path.join(ROOT, "ios/App/CapApp-SPM/Package.swift");
  const spm = fs.readFileSync(spmPath, "utf8");
  assert.match(
    spm,
    /platforms:\s*\[\.iOS\("15\.4"\)\]/,
    "ios/App/CapApp-SPM/Package.swift must keep platforms: [.iOS(\"15.4\")] (cap sync resets it to 15.0)",
  );

  const pbxPath = path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj");
  const pbx = fs.readFileSync(pbxPath, "utf8");
  const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(targets.length > 0, "Expected IPHONEOS_DEPLOYMENT_TARGET entries in project.pbxproj");
  for (const target of targets) {
    assert.equal(target, "15.4", `Expected IPHONEOS_DEPLOYMENT_TARGET = 15.4, got ${target}`);
  }
});


test("native iOS capabilities are declared consistently", () => {
  const plist = fs.readFileSync(path.join(ROOT, "ios/App/App/Info.plist"), "utf8");
  assert.doesNotMatch(plist, /NSSupportsLiveActivities/, "Live Activities are retired, so the support flag must leave Info.plist");
  assert.match(plist, /NSAllowsLocalNetworking/);
  assert.match(plist, /<string>fenu<\/string>/, "widgets must be able to deep-link into the app");
  assert.match(plist, /read-only MCP connector/, "local-network permission copy must describe the MCP connector honestly");

  const pbx = fs.readFileSync(path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
  assert.match(pbx, /name = FenuWidgets;/);
  assert.match(pbx, /FenuWidgets\.appex in Embed App Extensions/);
  assert.match(pbx, /com\.woussc\.elliesbook\.widgets/);
  assert.equal((pbx.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) || []).length, 2, "Debug and Release app builds must both use the shared-app-group entitlements");
  assert.equal((pbx.match(/CODE_SIGN_ENTITLEMENTS = FenuWidgets\/FenuWidgets\.entitlements;/g) || []).length, 2, "Debug and Release widget builds must both use the shared-app-group entitlements");

  for (const file of ["ios/App/App/App.entitlements", "ios/App/FenuWidgets/FenuWidgets.entitlements"]) {
    const entitlements = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.match(entitlements, /group\.com\.woussc\.elliesbook\.shared/, `${file} must use the shared app group`);
  }

  const appPrivacy = fs.readFileSync(path.join(ROOT, "ios/App/App/PrivacyInfo.xcprivacy"), "utf8");
  const widgetPrivacy = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/PrivacyInfo.xcprivacy"), "utf8");
  assert.match(appPrivacy, /NSPrivacyAccessedAPICategoryUserDefaults/);
  assert.match(appPrivacy, /1C8F\.1/, "app-group UserDefaults use must be declared for App Store privacy validation");
  assert.match(widgetPrivacy, /NSPrivacyAccessedAPICategoryUserDefaults/);
  assert.match(widgetPrivacy, /1C8F\.1/, "widget extension app-group UserDefaults use must be declared");
  assert.match(pbx, /FenuWidgets\/PrivacyInfo\.xcprivacy|PrivacyInfo\.xcprivacy in Resources/, "widget privacy manifest must be included in the extension bundle");

  const plugin = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuNativePlugin.swift"), "utf8");
  for (const method of ["setBadge", "syncSnapshot", "startMcp", "stopMcp", "getMcpStatus", "rotateMcp", "copyMcpSetup", "saveSecret", "readSecret", "deleteSecret", "readBookFile", "writeBookFile", "aiRequest"]) {
    assert.ok(plugin.includes(`CAPPluginMethod(name: "${method}"`), `FenuNativePlugin must expose ${method}`);
  }
  assert.doesNotMatch(plugin, /CAPPluginMethod\(name: "startLiveActivity"/, "no plugin method may start a Live Activity");
  assert.doesNotMatch(plugin, /CAPPluginMethod\(name: "stopLiveActivity"/, "stopping leftover Live Activities is launch cleanup, not a JS API");
  assert.doesNotMatch(plugin, /Activity<FenuActivityAttributes>\.request/, "no code path may start a Live Activity");
  assert.doesNotMatch(plugin, /activity\.update/, "no code path may update a Live Activity");
  const fileStore = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuBookFileStore.swift"), "utf8");
  assert.match(fileStore, /applicationSupportDirectory/, "native books must live in Application Support, not WebKit localStorage");
  assert.match(fileStore, /appendingPathComponent\("Fenu"/, "native books must use the Application Support/Fenu directory");
  assert.match(fileStore, /options: \.atomic/, "native book writes must be atomic");
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "ios/App/App/App.entitlements"), "utf8"), /ubiquity|icloud/i, "iCloud Drive entitlements stay deferred");
  const appDelegate = fs.readFileSync(path.join(ROOT, "ios/App/App/AppDelegate.swift"), "utf8");
  assert.match(appDelegate, /endRetiredLiveActivitiesOnceOnLaunch/, "launch must end Live Activities left by an earlier TestFlight build");
  assert.match(appDelegate, /Activity<FenuActivityAttributes>\.activities/, "cleanup must find leftover activities through the original attributes type");
  assert.match(appDelegate, /await activity\.end\(dismissalPolicy: \.immediate\)/, "leftover Live Activities must end immediately on launch");
  assert.doesNotMatch(plugin, /reloadTimelines\(ofKind: "FenuHomeWidget"\)/, "retired Budget blocks widgets must not be reloaded");
  assert.doesNotMatch(plugin, /reloadTimelines\(ofKind: "FenuBlockWidget"\)/, "retired Budget block widgets must not be reloaded");
  assert.match(plugin, /reloadTimelines\(ofKind: "FenuStageTwoWidget"\)/, "Left to spend & Capture widgets must refresh when the book syncs");
  assert.match(plugin, /reloadTimelines\(ofKind: "FenuCaptureAccessory"\)/, "Lock Screen widgets must refresh when the book syncs");
  assert.match(plugin, /reloadTimelines\(ofKind: "FenuLeftToSpendWidget"\)/, "v13 Left to spend widgets must refresh when the book syncs");
  assert.match(plugin, /reloadTimelines\(ofKind: "FenuSpendingDaysWidget"\)/, "v13 Spending days widgets must refresh when the book syncs");
  assert.match(plugin, /reloadTimelines\(ofKind: "FenuComingUpWidget"\)/, "v13 Coming up widgets must refresh when the book syncs");
  assert.match(plugin, /NWListener/, "the native MCP connector must use a real network listener");
  assert.match(plugin, /authorization.*Bearer/, "MCP connections must require the Keychain-backed bearer token");
  assert.match(plugin, /kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/, "provider secrets must stay in this-device-only Keychain storage");
  assert.match(plugin, /URLSessionConfiguration\.ephemeral/, "native AI provider requests must avoid ambient cookies and response caches");
  assert.match(plugin, /session\.bytes/, "native AI provider requests must use local streaming URLSession networking without a server proxy");
  assert.match(plugin, /256 \* 1024/, "native AI provider responses must stay byte-bounded before reaching JavaScript");
  assert.doesNotMatch(plugin, /print\(.*secret|NSLog\(.*secret/i, "native provider secrets must not be logged");
  assert.match(plugin, /resumeIfNeeded/, "the MCP connector must resume after a foreground return");
  const scene = fs.readFileSync(path.join(ROOT, "ios/App/App/SceneDelegate.swift"), "utf8");
  assert.match(scene, /sceneDidEnterBackground[\s\S]*pauseForBackground/, "scene lifecycle must pause the MCP listener in background");
  assert.match(scene, /sceneDidBecomeActive[\s\S]*resumeIfNeeded/, "scene lifecycle must resume the MCP listener in foreground");

  const widgets = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/FenuWidgets.swift"), "utf8");
  const shared = fs.readFileSync(path.join(ROOT, "ios/App/Shared/FenuWidgetShared.swift"), "utf8");
  for (const removed of ["FenuBlockWidget", "FenuHomeWidget", "FenuLiveActivityWidget", "SelectFenuBlockIntent", "FenuHomeWidgetEntryView", "ActivityConfiguration"]) {
    assert.equal(widgets.includes(removed), false, `widgets must not include retired ${removed}`);
  }
  assert.doesNotMatch(shared, /SelectFenuBlockIntent/, "the retired Budget block picker must leave shared widget code");
  assert.match(shared, /struct FenuActivityAttributes: ActivityAttributes/, "leftover Live Activity cleanup still needs the original attributes type");
  assert.match(shared, /ActivityKit types stay so launch cleanup can end activities started by an earlier TestFlight build/);
});


test("the native Share extension advertises and accepts standard and Mail-specific email", () => {
  const plist = fs.readFileSync(path.join(ROOT, "ios/App/FenuShare/Info.plist"), "utf8");
  const share = fs.readFileSync(path.join(ROOT, "ios/App/FenuShare/ShareViewController.swift"), "utf8");
  for (const type of ["public.email-message", "com.apple.mail.email"]) {
    assert.ok(plist.includes(`UTI-CONFORMS-TO "${type}"`));
    assert.ok(share.includes(`("${type}", "email")`));
  }
});

test("saved shortcut category IDs resolve against the current period within the original project", () => {
  const intents = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuAppIntents.swift"), "utf8");
  assert.ok(intents.includes('fenuCategoryKey([snapshot.bookId ?? "", category.id])'));
  assert.match(intents, /func entities\(for identifiers:[\s\S]*?Self\.matches\(id, category: \$0, in: snapshot\)/);
  assert.match(intents, /func matches\(_ id:[\s\S]*?id\.hasPrefix\(project\), id\.hasSuffix\(suffix\)/);
  assert.match(intents, /FenuShortcutCategoryQuery\.matches\(categoryKey, category: \$0, in: snapshot\)/);
});

test("shortcut category name lookup trims both names before case-insensitive matching", () => {
  const intents = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuAppIntents.swift"), "utf8");
  assert.match(intents, /func entities\(matching string:[\s\S]*?string\.trimmingCharacters\(in: \.whitespacesAndNewlines\)[\s\S]*?\$0\.name\.trimmingCharacters\(in: \.whitespacesAndNewlines\)\.caseInsensitiveCompare\(query\) == \.orderedSame/);
});

test("Room left can run without a category and uses native text options for category picks", () => {
  const intents = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuAppIntents.swift"), "utf8");
  const roomLeft = intents.split("struct FenuRoomLeftIntent: AppIntent {")[1].split("struct FenuLogSpendIntent")[0];
  assert.match(intents, /struct FenuRoomLeftCategoryOptions: DynamicOptionsProvider\s*\{\s*func results\(\) async throws -> IntentItemCollection<String>/);
  assert.match(roomLeft, /optionsProvider: FenuRoomLeftCategoryOptions\(\)\)\s*var category: String\?/);
  assert.match(roomLeft, /else \{\s*name = "the whole budget"\s*left = snapshot\.budgetSet \? snapshot\.remaining : nil/);
});

test("Room left donates both general and snapshot-backed category phrases", () => {
  const intents = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuAppIntents.swift"), "utf8");
  assert.ok(intents.includes('AppShortcut(intent: FenuRoomLeftIntent(), phrases: ["How much room is left in \\(.applicationName)"'));
  assert.ok(intents.includes('AppShortcut(intent: FenuCategoryRoomLeftIntent(), phrases: ["How much room left in \\(\\.$category) in \\(.applicationName)"'));
  assert.match(intents, /struct FenuShortcutCategory: AppEntity[\s\S]*?static let defaultQuery = FenuShortcutCategoryQuery\(\)/);
  assert.match(intents, /struct FenuShortcutCategoryQuery: EntityStringQuery[\s\S]*?FenuWidgetSnapshot\.stored\(\)/);
});

test("every successful iOS snapshot sync refreshes the App Shortcut parameters", () => {
  const plugin = fs.readFileSync(path.join(ROOT, "ios/App/App/FenuNativePlugin.swift"), "utf8");
  const sync = plugin.split("func syncSnapshot(")[1].split("@objc func listIncomingDrafts")[0];
  assert.match(sync, /\.set\(json, forKey: FenuWidgetStore\.snapshotKey\)\s*if #available\(iOS 17\.0, \*\) \{\s*FenuAppShortcuts\.updateAppShortcutParameters\(\)/);
});

test("widget timelines combine the snapshot count with pending drafts for its project and period", () => {
  const store = fs.readFileSync(path.join(ROOT, "ios/App/Shared/FenuIncomingDraft.swift"), "utf8");
  const widgets = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/FenuWidgets.swift"), "utf8");
  const count = store.split("static func pendingCount")[1].split("static func source")[0];
  assert.match(count, /index\.pathExtension == "pending"[\s\S]*?Data\(contentsOf: index\)[\s\S]*?entry\.projectId == projectId, entry\.period == period/);
  assert.doesNotMatch(count, /pending\(\)|Data\(contentsOf: payload\)/);
  assert.match(store, /func enqueue[\s\S]*?WidgetCenter\.shared\.reloadTimelines\(ofKind: "FenuStageTwoWidget"\)\s*WidgetCenter\.shared\.reloadTimelines\(ofKind: "FenuCaptureAccessory"\)/);
  assert.match(widgets, /let incoming = try\? FenuIntakeStore\.pendingCount\(projectId: projectId, period: period\) \{\s*snapshot\?\.toCheckCount = count \+ incoming/);
});

test("native draft index is readable after first unlock without relaxing payload protection", () => {
  const store = fs.readFileSync(path.join(ROOT, "ios/App/Shared/FenuIncomingDraft.swift"), "utf8");
  assert.match(store, /encode\(entry\)\.write\(to: index, options: \[\.atomic, \.completeFileProtectionUntilFirstUserAuthentication\]\)/);
  assert.match(store, /encode\(draft\)\.write\(to: pending, options: \[\.atomic, \.completeFileProtection\]\)/);
  assert.match(store, /attachment\.write\(to: original, options: \[\.atomic, \.completeFileProtection\]\)/);
  assert.match(store, /func acknowledge[\s\S]*?try remove\(payload\)\s*try remove\(payload\.deletingPathExtension\(\)\.appendingPathExtension\("pending"\)\)/);
});

test("iOS widgets label the remaining budget Left to spend", () => {
  const widgets = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/FenuWidgets.swift"), "utf8");
  assert.match(widgets, /"Left to spend"/);
  assert.match(widgets, /configurationDisplayName\("Left to spend & Capture"\)/);
  assert.match(widgets, /See left to spend and open Capture from the Home Screen/);
  assert.match(widgets, /See left to spend or open Capture from the Lock Screen/);
  assert.doesNotMatch(widgets, /Room left|room left/);
});

test("Stage 2 widgets bundle the Fenu fonts and mark and support all four approved sizes", () => {
  const project = fs.readFileSync(path.join(ROOT, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
  const plist = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/Info.plist"), "utf8");
  const widgets = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/FenuWidgets.swift"), "utf8");
  const resources = project.split("F1000000000000000000000F /* Resources */ = {")[1].split("runOnlyForDeploymentPostprocessing")[0];
  assert.match(plist, /<key>UIAppFonts<\/key>\s*<array>\s*<string>manrope-variable\.ttf<\/string>\s*<string>plex-mono-500\.ttf<\/string>/);
  for (const filename of ["manrope-variable.ttf", "plex-mono-500.ttf", "Widget Assets.xcassets"]) {
    assert.ok(resources.includes(`${filename} in Resources`));
  }
  assert.match(widgets, /Image\("FenuWidgetMark"\)/);
  assert.match(widgets, /\.supportedFamilies\(\[\.systemSmall, \.systemMedium\]\)/);
  assert.doesNotMatch(widgets, /FenuHomeWidgetProvider/);
  assert.match(widgets, /FenuTabCheckWidgetProvider/);
  assert.match(widgets, /kind: String = "FenuLeftToSpendWidget"/);
  assert.match(widgets, /\.supportedFamilies\(\[\.accessoryRectangular, \.accessoryCircular\]\)/);
});

test("retired Budget block widgets and Live Activities leave every bundle while kept kinds remain", () => {
  const widgets = fs.readFileSync(path.join(ROOT, "ios/App/FenuWidgets/FenuWidgets.swift"), "utf8");
  const shared = fs.readFileSync(path.join(ROOT, "ios/App/Shared/FenuWidgetShared.swift"), "utf8");
  assert.doesNotMatch(widgets, /FenuHomeWidget/);
  assert.doesNotMatch(widgets, /FenuBlockWidget/);
  assert.doesNotMatch(widgets, /FenuLiveActivityWidget/);
  assert.doesNotMatch(widgets, /configurationDisplayName\("Budget block"\)/);
  assert.doesNotMatch(widgets, /configurationDisplayName\("Budget blocks"\)/);
  assert.match(widgets, /StaticConfiguration\(kind: "FenuStageTwoWidget"/);
  assert.match(widgets, /StaticConfiguration\(kind: "FenuCaptureAccessory"/);
  assert.match(widgets, /kind: String = "FenuLeftToSpendWidget"/);
  assert.match(widgets, /kind: String = "FenuSpendingDaysWidget"/);
  assert.match(widgets, /kind: String = "FenuComingUpWidget"/);
  assert.match(widgets, /configurationDisplayName\("Left to spend & Capture"\)/);
  assert.match(widgets, /configurationDisplayName\("TabCheck Lock Screen"\)/);
  assert.match(widgets, /configurationDisplayName\("Left to spend"\)/);
  assert.match(widgets, /configurationDisplayName\("Spending days"\)/);
  assert.match(widgets, /configurationDisplayName\("Coming up"\)/);

  const legacy = widgets.split("private struct FenuLegacyWidgets: WidgetBundle {")[1].split("private struct FenuAccessoryWidgets")[0];
  const accessory = widgets.split("private struct FenuAccessoryWidgets: WidgetBundle {")[1].split("private struct FenuModernWidgets")[0];
  const modern = widgets.split("private struct FenuModernWidgets: WidgetBundle {")[1].split("// MARK:")[0];
  for (const kind of ["FenuLeftToSpendWidget()", "FenuSpendingDaysWidget()", "FenuComingUpWidget()"]) {
    assert.ok(legacy.includes(kind), `legacy bundle must keep ${kind}`);
    assert.ok(accessory.includes(kind), `accessory bundle must keep ${kind}`);
  }
  assert.ok(accessory.includes("FenuStageTwoWidget()"));
  assert.ok(accessory.includes("FenuCaptureAccessory()"));
  assert.match(modern, /FenuAccessoryWidgets\(\)\.body/);
  assert.doesNotMatch(legacy, /FenuHomeWidget|FenuBlockWidget|FenuLiveActivityWidget|FenuStageTwoWidget|FenuCaptureAccessory/);
  assert.doesNotMatch(accessory, /FenuHomeWidget|FenuBlockWidget|FenuLiveActivityWidget/);
  assert.doesNotMatch(modern, /FenuBlockWidget|FenuLiveActivityWidget/);

  assert.match(shared, /var tabcheckWidgets: FenuTabCheckWidgets\?/);
  assert.match(shared, /var remaining: Double/);
  assert.match(shared, /var blocks: \[FenuWidgetBlock\]\?/, "older stored snapshots still decode through the blocks field");
});

test("Profile iPhone status now controls only the app icon badge", () => {
  const profile = fs.readFileSync(path.join(ROOT, "app/book/account-pages.tsx"), "utf8");
  const native = fs.readFileSync(path.join(ROOT, "app/book/native-system.ts"), "utf8");
  const pluginTypes = fs.readFileSync(path.join(ROOT, "app/book/native-plugin.d.mts"), "utf8");
  assert.match(native, /ellies-book:native-status-enabled/);
  assert.match(profile, /iPhone status/);
  assert.match(profile, /Turn on badge/);
  assert.match(profile, /Turn off badge/);
  assert.doesNotMatch(profile, /lock-screen|Dynamic Island|Live Activit/i);
  assert.doesNotMatch(native, /startLiveActivity|stopLiveActivity|liveActivity/);
  assert.doesNotMatch(pluginTypes, /startLiveActivity|stopLiveActivity/);
  assert.match(native, /setBadge/);
});

test("iPhone landscape and dual-screen adaptation hooks stay present", () => {
  const css = fs.readFileSync(path.join(ROOT, "app/book/apple-system.css"), "utf8");
  assert.match(css, /horizontal-viewport-segments:\s*2/, "dual-screen devices must receive an explicit two-pane layout hook");
  assert.match(css, /orientation:\s*landscape/, "iPhone landscape must compact chrome while preserving touch targets");
  assert.match(css, /min-height:\s*44px/, "compact iPhone navigation must preserve 44px touch targets");
  assert.match(css, /env\(safe-area-inset-bottom/, "adaptive layouts must respect iPhone safe areas");
  assert.match(css, /padding-inline:\s*max\(40px, env\(safe-area-inset-left/, "iPhone landscape content must stay clear of the horizontal sensor safe area");
});

test("Fenu Clear Signal tokens and visual guardrails hold across app CSS", () => {
  const globals = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
  assert.match(globals, /color-scheme:\s*light;/, "Light appearance keeps color-scheme light");
  assert.match(globals, /@media \(prefers-color-scheme:\s*dark\)[\s\S]*--bg:\s*#0E0E10;/, "Dark appearance overrides the shared canvas token at the root");
  assert.match(globals, /@media \(prefers-color-scheme:\s*dark\)[\s\S]*color-scheme:\s*dark;/, "Dark appearance sets color-scheme dark");
  assert.match(globals, /--font:\s*-apple-system/, "Primary font token must lead with the Apple system font stack");

  const requiredTokens = [
    "--primary-action",
    "--danger",
    "--signal-confirmed",
    "--signal-planned",
    "--signal-committed",
    "--signal-paid",
    "--signal-left",
  ];
  for (const token of requiredTokens) {
    assert.ok(globals.includes(`${token}:`), `app/globals.css must define Clear Signal token ${token}`);
  }

  const cssFiles = listFiles(path.join(ROOT, "app"), (f) => f.endsWith(".css"));
  const bannedPatterns = [
    { name: "glass/backdrop-filter", re: /backdrop-filter\s*:/i },
    { name: "CSS gradient", re: /\b(?:linear|radial|conic)-gradient\s*\(/i },
    { name: "infinite ambient animation", re: /animation[^;]*\binfinite\b/i },
    { name: "legacy DM Sans / Lora font", re: /\b(?:DM Sans|Lora)\b/i },
  ];

  for (const file of cssFiles) {
    const css = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    for (const { name, re } of bannedPatterns) {
      assert.doesNotMatch(css, re, `${rel} violates visual guardrail: no ${name}`);
    }
  }
});

test("Clear Signal category colors exclude action orange, warning red, and confirmed green", () => {
  assert.equal(usableCardColor("#f47932"), false, "Action orange must not be usable as a category color");
  assert.equal(usableCardColor("#b84509"), false, "Accent orange must not be usable as a category color");
  assert.equal(usableCardColor("#b62d38"), false, "Warning red must not be usable as a category color");
  assert.equal(usableCardColor("#287447"), false, "Confirmed green must not be usable as a category color");

  assert.equal(usableCardColor("#b1a0eb"), true, "Calm violet should be usable as a category color");
  assert.equal(usableCardColor("#61c6d0"), true, "Calm teal should be usable as a category color");
  assert.equal(usableCardColor("#cbd2e6"), true, "Calm slate-blue should be usable as a category color");
});

test("app modules do not call crypto.randomUUID() at module top level (Workerd safety)", () => {
  const codeFiles = listFiles(
    path.join(ROOT, "app"),
    (f) => /\.(mjs|ts|tsx)$/.test(f) && !f.endsWith(".d.mts"),
  );
  for (const file of codeFiles) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    const rel = path.relative(ROOT, file);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^(?:export\s+)?(?:const|let|var)\s+\w+\s*=\s*crypto\.randomUUID\(/.test(line)) {
        assert.fail(`${rel}:${i + 1} calls crypto.randomUUID() at module top level`);
      }
    }
  }
});

test("README relative links resolve to files that exist in the repository", () => {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const links = [...readme.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.ok(links.length > 0, "README.md must keep its relative documentation links");
  for (const href of links) {
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const target = href.split("#")[0];
    assert.equal(
      fs.existsSync(path.join(ROOT, target)),
      true,
      `README.md links to missing path ${href}`,
    );
  }
});

test("Ask AI docs describe the Capacitor iOS share path that ships on main", () => {
  const guide = fs.readFileSync(path.join(ROOT, "docs/guides/ask-ai.md"), "utf8");
  assert.match(guide, /Capacitor iOS app is in this repository/);
  assert.match(guide, /@capacitor\/share/);
  assert.match(guide, /\[Run Fenu on iOS\]\(\.\.\/ios\.md\)/);
  assert.doesNotMatch(guide, /Native packaging and the plugin are not included here/);
  assert.doesNotMatch(guide, /future Capacitor wrapper/);
});

test("pruned agent scratch and vendored skill directories do not creep back into the repo", () => {
  for (const rel of [".scratch", ".agent", ".agents", ".taste-skill", "CLAUDE.md", "skills-lock.json"]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, rel)),
      false,
      `${rel} was pruned by the ablation eval and should not be re-introduced`,
    );
  }
});


test('native MCP connector enforces scoped expiring tokens revocation and rate limits',()=>{
 const swift=fs.readFileSync(path.join(ROOT,'ios/App/App/FenuNativePlugin.swift'),'utf8');
 assert.match(swift,/connectorToken\(scope: String\)/);
 assert.match(swift,/FenuMcpTokenIssuer/);
 assert.match(fs.readFileSync(path.join(ROOT,'ios/App/App/FenuMcpAccessGate.swift'),'utf8'),/lifetime: TimeInterval = 3600/);
 assert.match(swift,/FenuKeychain\.delete\(account: "mcp-connector"\)/);
 assert.match(swift,/consumeRateAllowance\(\)/);
 assert.match(swift,/requestTimes\.count < 60/);
 assert.match(swift,/bodyRequestsProposalCapability/);
 assert.match(swift,/!tokenScope\.contains\("propose"\)/);
 assert.match(swift,/allowNotes: call\.getBool\("allowNotes"\)/);
 assert.match(swift,/window\.fenuMcpHandle\(\\\(literal\),\\\(scopeLiteral\)\)/);
});

// ---- Build 3 data and CI contracts (L1). docs/design/build3-contract.md is the source of truth.
// Later lanes append their own tests below this block and do not edit it.

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");

test("money-types.mjs carries the Build 3 enums, labels and schema version from contract section 1.1", () => {
  const contract = {
    ENTRY_STATUSES: ["planned", "committed", "paid"],
    INCOME_STATUSES: ["expected", "received"],
    BUDGET_STATUSES: ["draft", "approved"],
    ENTRY_KINDS: ["spend", "income", "transfer", "card_payment"],
    ACCOUNT_TYPES: ["cash", "bank", "credit_card", "ewallet", "other"],
    BOOK_CURRENCIES: ["USD", "SGD", "EUR", "GBP", "JPY", "AUD", "CAD"],
  };
  for (const [name, values] of Object.entries(contract)) {
    assert.deepEqual(moneyTypes[name], values, name);
    assert.ok(Object.isFrozen(moneyTypes[name]), `${name} is frozen`);
  }
  assert.equal(moneyTypes.DEFAULT_BOOK_CURRENCY, "USD");
  assert.equal(moneyTypes.SCHEMA_VERSION, 3);
  assert.deepEqual(moneyTypes.STAGE_LABELS, {
    planned: "Planned", committed: "Still to pay", paid: "Paid",
    expected: "Expected", received: "Received", draft: "Draft", approved: "Approved",
  });
  assert.ok(Object.isFrozen(moneyTypes.STAGE_LABELS));
  const declarations = read("app/book/money-types.d.mts");
  for (const name of ["EntryStatus", "IncomeStatus", "BudgetStatus", "EntryKind", "AccountType", "BookCurrency", "CurrencyCode",
    "IsoDate", "IsoDateTime", "Actor", "Account", "Entry", "IncomeEntry", "AnyEntry", "BudgetAllocation", "BudgetPlan", "Member", "Book"])
    assert.match(declarations, new RegExp(`export (type|interface) ${name}\\b`), `${name} is declared`);
});

test("Build 3 is a fresh start: one rejection message, no migrators, shims or old-backup paths", () => {
  const message = "This book was made by an earlier TabCheck build and can't be opened in Build 3.";
  assert.equal(moneyTypes.EARLIER_BUILD_MESSAGE, message);
  const code = listFiles(path.join(ROOT, "app"), (f) => /\.(mjs|ts|tsx)$/.test(f) && !f.endsWith(".d.mts"));
  const offenders = [];
  for (const file of code) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, "utf8");
    if (/migrat(e|or|ion)s?\b/i.test(path.basename(file))) offenders.push(`${rel}: file name`);
    if (text.includes(message) && rel !== "app/book/money-types.mjs") offenders.push(`${rel}: repeats the message, import EARLIER_BUILD_MESSAGE`);
    if (/schemaVersion\s*(===?|!==?|<|<=)\s*[012]\b/.test(text)) offenders.push(`${rel}: branches on an old schemaVersion`);
    if (/\bmigrate(Book|Library|Budget|Schema|V\d)\w*\s*\(/.test(text)) offenders.push(`${rel}: calls a migrator`);
  }
  assert.deepEqual(offenders, []);
  const model = read("app/book/model.mjs");
  assert.match(model, /b\.schemaVersion !== SCHEMA_VERSION\) throw new Error\(EARLIER_BUILD_MESSAGE\)/);
});

test("saved-data keys, bundle IDs and the fenu:// scheme keep their original names", () => {
  assert.equal(LIBRARY_KEY, "ellies-book:library:v1.md");
  assert.equal(STORAGE_KEY, "ellies-book:book:v1.md");
  assert.match(read("capacitor.config.ts"), /appId: 'com\.woussc\.elliesbook'/);
  assert.match(read("ios/App/App/App.entitlements"), /group\.com\.woussc\.elliesbook\.shared/);
  assert.match(read("app/book/mcp-protocol.mjs"), /fenu:\/\//);
  assert.match(read("app/book/native-intake-model.mjs"), /fenu:\/\//);
});

test("over-budget colour comes from a token: no hard-coded #C81E32 in app code, no --tc-crimson for over-budget", () => {
  const appCode = listFiles(path.join(ROOT, "app"), (f) => /\.(mjs|ts|tsx)$/.test(f));
  const hardCoded = appCode.filter((f) => /#C81E32/i.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f));
  assert.deepEqual(hardCoded, []);
  const css = listFiles(path.join(ROOT, "app"), (f) => f.endsWith(".css"));
  const wrong = [];
  for (const file of css) {
    const rel = path.relative(ROOT, file);
    if (/tokens?\.css$/.test(rel)) continue;
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (/--tc-crimson/.test(line) && /over/i.test(line)) wrong.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(wrong, []);
});

test("Left to spend, transfers and stage words are defined once in the L1 model", () => {
  const model = read("app/book/model.mjs");
  assert.match(model, /export function leftToSpend\(/);
  assert.match(model, /isSpendEntry\(e\) && \(!categoryId/, "totals() counts spends only");
  assert.match(read("app/book/budget-draft-model.mjs"), /export const deleteBudgetDraft = discardBudgetDraft/);
  const contract = read("docs/design/build3-contract.md");
  assert.match(contract, /^### 1\.5 Account balances/m, "the account balance rule is written down");
});

test("CI job names in docs/DEVELOPMENT.md match the workflows and verify runs every gate", () => {
  const ci = read(".github/workflows/ci.yml"), ios = read(".github/workflows/ios-build.yml");
  const guide = read("docs/DEVELOPMENT.md");
  const jobs = [
    [ci, "build-and-test", "Lint, build & test"],
    [ci, "visual-screenshots", "Playwright visual screenshots (1440 / 768 / 390)"],
    [ios, "ios-simulator-build", "Unsigned iOS Simulator build"],
  ];
  for (const [workflow, id, name] of jobs) {
    assert.match(workflow, new RegExp(`^  ${id}:\\n    name: ${name.replace(/[()/&]/g, "\\$&")}$`, "m"), `${id} keeps its name`);
    assert.ok(guide.includes(`\`${id}\``) && guide.includes(name), `${id} and "${name}" are in docs/DEVELOPMENT.md`);
  }
  const verify = JSON.parse(read("package.json")).scripts.verify;
  for (const step of ["lint", "typecheck", "check:reachability", "test:unit", "test:native", "build", "node --test tests/rendered-html.test.mjs"])
    assert.ok(verify.includes(step), `verify runs ${step}`);
});

// L3 (Build 3): fonts, tokens and over-budget colour.
test("tokens expose --font-hero and --font-base with system fallbacks, and --tc-font-* alias them", () => {
  const tokens = fs.readFileSync(path.join(ROOT, "app/book/tabcheck-tokens.css"), "utf8");
  assert.match(tokens, /--font-hero:\s*'Montreux Grotesk',[^;]*-apple-system[^;]*sans-serif;/);
  assert.match(tokens, /--font-base:\s*'TT Norms',[^;]*-apple-system[^;]*sans-serif;/);
  assert.match(tokens, /--tc-font-hero:\s*var\(--font-hero\);/);
  assert.match(tokens, /--tc-font-base:\s*var\(--font-base\);/);
  assert.doesNotMatch(tokens, /never bundle in shared zips/i, "the old private-fonts header is false since 2 Jan 2027");
  assert.match(tokens, /2 Jan 2027/);
});

test("over-budget uses --tc-status-over-fg (#C81E32); --tc-crimson stays the brand accent", () => {
  const tokens = fs.readFileSync(path.join(ROOT, "app/book/tabcheck-tokens.css"), "utf8");
  assert.match(tokens, /:root\s*{[\s\S]*?--tc-status-over-fg:\s*#C81E32;/);
  assert.match(tokens, /:root\s*{[\s\S]*?--tc-crimson:\s*#9F1239;/);
  const grid = fs.readFileSync(path.join(ROOT, "app/book/node-grid.css"), "utf8");
  assert.match(grid, /\.tcn-hero-amount\[data-over\]\s*{\s*color:\s*var\(--tc-status-over-fg\);/);
  assert.doesNotMatch(grid, /--tc-crimson/);
});

test("#C81E32 is never hard-coded in app code outside the token files", () => {
  const tokenFiles = new Set(["app/book/tabcheck-tokens.css", "app/book/build3-tokens.css"]);
  const files = [
    ...listFiles(path.join(ROOT, "app"), (f) => /\.(css|tsx?|mjs|mts)$/.test(f)),
    ...listFiles(path.join(ROOT, "pages-preview"), (f) => /\.(css|tsx?|mjs|mts|html)$/.test(f)),
  ];
  const offenders = files
    .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
    .filter((rel) => !tokenFiles.has(rel))
    .filter((rel) => /c81e32/i.test(fs.readFileSync(path.join(ROOT, rel), "utf8")));
  assert.deepEqual(offenders, []);
});

test("node grid, chrome and bottom bar UI never show the word Committed and keep Insights off the bar", () => {
  const files = ["node-card.tsx", "node-grid.tsx", "node-sizes-menu.tsx", "top-chrome.tsx", "bottom-bar.tsx"];
  for (const name of files) {
    const source = fs.readFileSync(path.join(ROOT, "app/book", name), "utf8");
    assert.doesNotMatch(source, /Committed/, `${name} must use the "Still to pay" label`);
  }
  const bar = fs.readFileSync(path.join(ROOT, "app/book/bottom-bar.tsx"), "utf8");
  assert.doesNotMatch(bar, /Insights|nav-insights/);
  const chrome = fs.readFileSync(path.join(ROOT, "app/book/top-chrome.css"), "utf8");
  assert.match(chrome, /\.tct-chrome\s*{[^}]*background:\s*transparent;/);
});
