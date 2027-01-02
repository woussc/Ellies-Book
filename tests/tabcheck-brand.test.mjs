import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("visible TabCheck branding replaces Fenu in the web app, PWA, and Settings copy", () => {
  const layout = read("app/layout.tsx");
  const pages = read("pages-preview/index.html");
  const app = read("app/book/budget-app.tsx");
  const firstRun = read("app/book/first-run-setup.tsx");
  const firstRunCss = read("app/book/first-run-setup.css");
  const ai = read("app/book/ai-services-page.tsx");
  const ask = read("app/book/ask-your-ai.tsx");
  const capacitor = read("capacitor.config.ts");

  assert.match(layout, /title:\s*"TabCheck"/);
  assert.match(layout, /title:\s*"TabCheck"/);
  assert.match(layout, /appleWebApp:\s*\{[\s\S]*title:\s*"TabCheck"/);
  assert.doesNotMatch(layout, /Fenu/);
  assert.match(pages, /<title>TabCheck<\/title>/);
  assert.match(app, /<TopChrome/);
  assert.match(app, /TabCheckLogo/);
  assert.match(app, /<span>Budget check-in<\/span>/);
  assert.match(app, /Prepared with TabCheck · Saved locally, shared by/);
  assert.doesNotMatch(app, />fenu</);
  assert.match(firstRun, /first-run-kicker">TabCheck</);
  assert.match(firstRunCss, /text-transform:\s*none/);
  assert.match(ai, /TabCheck does not run a relay server/);
  assert.doesNotMatch(ai, /Fenu does not run a relay server/);
  assert.match(ask, /TabCheck does not send it to a server/);
  assert.match(capacitor, /appName:\s*"TabCheck"/);
  assert.match(capacitor, /appId:\s*'com\.woussc\.elliesbook'/);
});

test("Settings keeps the existing actions and adds a warm early-testers credit", () => {
  const settings = read("app/book/account-pages.tsx");
  const css = read("app/book/account-pages.css");
  for (const label of ["Books & backup", "Activity", "AI services", "Legend", "Labs"]) {
    assert.ok(settings.includes(label), label);
  }
  assert.match(settings, /Thanks to early testers/);
  assert.match(settings, /SHUAI \(Build 1\)/);
  assert.match(settings, /Built as a buy-once, local-first indie app\. Early testers who spot rough edges earn a permanent spot here\./);
  assert.ok(settings.indexOf("Legend") < settings.indexOf("Thanks to early testers"));
  assert.ok(settings.indexOf("Thanks to early testers") < settings.indexOf("<summary>Labs</summary>"));
  assert.match(css, /\.profile-early-testers[\s\S]*min-height:\s*44px/);
  assert.doesNotMatch(settings, /Stored in your iCloud/);
});

test("iOS visible names say TabCheck while bundle IDs, schemes, and storage stay put", () => {
  const appPlist = read("ios/App/App/Info.plist");
  const sharePlist = read("ios/App/FenuShare/Info.plist");
  const widgetPlist = read("ios/App/FenuWidgets/Info.plist");
  const widgets = read("ios/App/FenuWidgets/FenuWidgets.swift");
  const intents = read("ios/App/App/FenuAppIntents.swift");
  const shared = read("ios/App/Shared/FenuWidgetShared.swift");
  const share = read("ios/App/FenuShare/ShareViewController.swift");

  assert.match(appPlist, /<key>CFBundleDisplayName<\/key>\s*<string>TabCheck<\/string>/);
  assert.match(appPlist, /<string>fenu<\/string>/);
  assert.match(appPlist, /com\.woussc\.elliesbook/);
  assert.match(sharePlist, /<string>TabCheck<\/string>/);
  assert.match(widgetPlist, /<string>TabCheck<\/string>/);
  assert.match(widgets, /configurationDisplayName\("TabCheck Lock Screen"\)/);
  assert.doesNotMatch(widgets, /Place one budget card from TabCheck on your Home Screen/);
  assert.doesNotMatch(widgets, /See the budget cards you pulled out in TabCheck/);
  assert.match(intents, /TypeDisplayRepresentation = "TabCheck category"/);
  assert.doesNotMatch(shared, /Show one card pulled out in TabCheck/);
  assert.match(share, /Text\("TabCheck"\)/);
  assert.match(read("ios/App/App/App.entitlements"), /group\.com\.woussc\.elliesbook\.shared/);
});

test("user-facing brand docs use TabCheck and keep backup identifiers", () => {
  const readme = read("README.md");
  const testflight = read("docs/testflight.md");
  const ia = read("docs/design/information-architecture.md");
  const quickAdd = read("docs/design/quick-add.md");
  assert.match(readme, /^# TabCheck/m);
  assert.match(readme, /formerly Fenu/);
  assert.match(readme, /\.fenu\.json/);
  assert.match(readme, /ellies-book:library:v1\.md/);
  assert.match(testflight, /TabCheck/);
  assert.doesNotMatch(testflight, /App Store Connect → Fenu/);
  assert.match(ia, /TabCheck/);
  assert.match(quickAdd, /TabCheck is a till-first budget book/);
  assert.match(read("AGENTS.md"), /Product name is TabCheck/);
  assert.match(read("AGENTS.md"), /ellies-book:\*/);
});

test("the top chrome keeps the accessible names the browser audits click", () => {
  const chrome = read("app/book/top-chrome.tsx");
  assert.match(chrome, /aria-label=\{`Switch book or project: \$\{bookName\}`\}/);
  assert.match(chrome, /aria-label="Open your profile"/);
});
