import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STAGE_LABELS } from "../app/book/money-types.mjs";
import { nativeIntakeRoute } from "../app/book/native-intake-model.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");

const NODE_WIDGET = "ios/App/FenuWidgets/NodeWidgetEntry.swift";
const WIDGETS = "ios/App/FenuWidgets/FenuWidgets.swift";
const SHARED = "ios/App/Shared/FenuWidgetShared.swift";

// Contract section 4.3.
const NODE_SIZE_TO_FAMILY = {
  circle: "accessoryCircular",
  s2x2: "systemSmall",
  m4x2: "systemMedium",
  l4x4: "systemLarge",
};
const NON_WIDGET_SIZES = ["pill", "strip", "full"];

function swiftFiles(dir) {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(path.join(ROOT, rel)).isDirectory()) return swiftFiles(rel);
    return name.endsWith(".swift") ? [rel] : [];
  });
}

/** The cases of `enum FenuNodeSize` in declaration order. */
function swiftNodeSizes() {
  const match = read(NODE_WIDGET).match(/enum FenuNodeSize: String, CaseIterable \{\s*case ([^\n]+)/);
  assert.ok(match, "FenuNodeSize must list the node sizes on one `case` line");
  return match[1].split(",").map((name) => name.trim());
}

/** Map of size -> family, or null when the Swift switch returns nil. */
function swiftFamilyMap() {
  const body = read(NODE_WIDGET).split("var widgetFamily: WidgetFamily? {")[1]?.split("\n    }\n")[0];
  assert.ok(body, "FenuNodeSize.widgetFamily must exist");
  const map = {};
  for (const [, sizes, family] of body.matchAll(/case ((?:\.\w+(?:,\s*)?)+):\s*return (nil|\.\w+)/g)) {
    for (const size of sizes.split(",").map((item) => item.trim().slice(1))) {
      map[size] = family === "nil" ? null : family.slice(1);
    }
  }
  return map;
}

test("every node size maps 1:1 to a widget family, in Swift and in the contract", () => {
  const map = swiftFamilyMap();
  for (const [size, family] of Object.entries(NODE_SIZE_TO_FAMILY)) {
    assert.equal(map[size], family, `${size} must map to ${family}`);
  }
  const families = Object.values(NODE_SIZE_TO_FAMILY);
  assert.equal(new Set(families).size, families.length, "no two node sizes share a family");
});

test("pill, strip and full produce no widget, across the real NodeSize list", async () => {
  const sizes = swiftNodeSizes();
  const map = swiftFamilyMap();
  assert.deepEqual([...sizes].sort(), [...Object.keys(NODE_SIZE_TO_FAMILY), ...NON_WIDGET_SIZES].sort(),
    "FenuNodeSize must mirror the closed NodeSize list");
  for (const size of sizes) {
    assert.ok(size in map, `${size} needs a case in FenuNodeSize.widgetFamily`);
    assert.equal(map[size] === null, NON_WIDGET_SIZES.includes(size), `${size} widget presence`);
  }
  // L3's node-model.mjs is the source of truth once it is on this branch.
  const nodeModel = path.join(ROOT, "app/book/node-model.mjs");
  if (existsSync(nodeModel)) {
    const { isWidgetable } = await import(pathToFileURL(nodeModel).href);
    for (const size of sizes) {
      assert.equal(isWidgetable(size), map[size] !== null, `isWidgetable(${size}) must agree with the Swift mapping`);
    }
  }
});

test("Left to spend declares the four node families and nothing else on iOS 16 and later", () => {
  const widgets = read(WIDGETS);
  assert.match(widgets, /return \[\.accessoryCircular, \.systemSmall, \.systemMedium, \.systemLarge\]/);
  assert.match(widgets, /\.supportedFamilies\(fenuLeftToSpendFamilies\(\)\)/);
  assert.match(widgets, /kind: String = "FenuLeftToSpendWidget"/, "the kind stays, so placed widgets keep working");
  const declared = ["accessoryCircular", "systemSmall", "systemMedium", "systemLarge"];
  assert.deepEqual(declared, Object.values(NODE_SIZE_TO_FAMILY));
  assert.match(widgets, /FenuNodeLeftToSpendEntryView\(entry: entry\)/);
});

test("fenu://add-spend opens add spend from every family, and + is a 44pt Link in medium and large", () => {
  const shared = read(SHARED);
  const node = read(NODE_WIDGET);
  assert.match(shared, /let fenuAddSpendURL = URL\(string: "fenu:\/\/add-spend"\)!/);
  const section = (name, next) => node.split(`// MARK: ${name}`)[1].split(`// MARK: ${next}`)[0];
  assert.match(section("circle", "s2x2"), /\.widgetURL\(fenuAddSpendURL\)/);
  assert.match(section("s2x2", "m4x2"), /\.widgetURL\(fenuAddSpendURL\)/);
  assert.doesNotMatch(section("s2x2", "m4x2"), /Link\(/, "systemSmall has one tap target");
  assert.match(node, /Link\(destination: fenuAddSpendURL\)/);
  assert.match(section("m4x2", "l4x4"), /plusLink/);
  assert.match(node, /static let plusSide: CGFloat = 44/);
  assert.match(node, /\.frame\(width: Self\.plusSide, height: Self\.plusSide\)/);
  assert.match(node, /private var left: Double\? \{ figures\?\.left \}/, "the value is FenuWidgetFigures.left");
  assert.match(node, /guard let left else \{ return "—" \}/, "nil left shows an em dash");
});

test("the web side routes fenu://add-spend to quick add and does not swallow other URLs", () => {
  assert.equal(nativeIntakeRoute("fenu://add-spend"), "quick-add");
  assert.equal(nativeIntakeRoute("fenu://capture"), "quick-add");
  assert.equal(nativeIntakeRoute("fenu://to-check"), "queue");
  for (const url of ["fenu://add-spend/x", "fenu://add-spend?x=1", "fenu://add-spend#", " fenu://add-spend", "fenu://toString", "fenu://__proto__"]) {
    assert.equal(nativeIntakeRoute(url), null, url);
  }
  const delegate = read("ios/App/App/AppDelegate.swift");
  assert.match(delegate, /func application\(_ app: UIApplication, open url: URL[^)]*\) -> Bool \{\s*return ApplicationDelegateProxy\.shared\.application\(app, open: url, options: options\)/,
    "AppDelegate hands every URL to Capacitor, so appUrlOpen reaches JS");
});

test("internal IDs are unchanged", () => {
  const project = read("ios/App/App.xcodeproj/project.pbxproj");
  const plist = read("ios/App/App/Info.plist");
  const shared = read(SHARED);
  assert.match(project, /com\.woussc\.elliesbook/);
  assert.match(shared, /group\.com\.woussc\.elliesbook\.shared/);
  assert.match(plist, /<string>fenu<\/string>/);
  assert.match(read(NODE_WIDGET), /FenuNodeLeftToSpendEntryView/);
  assert.match(shared, /enum FenuWidgetStore/);
  assert.match(read(WIDGETS), /struct FenuLeftToSpendWidget: Widget/);
  assert.match(shared, /fenu:\/\/add-spend/);
  assert.ok(existsSync(path.join(ROOT, NODE_WIDGET)));
});

test("the over-budget colour is written once in Swift and crimson is not used for it", () => {
  const offenders = swiftFiles("ios").filter((file) => /C81E32/i.test(read(file)));
  assert.deepEqual(offenders, [SHARED]);
  assert.doesNotMatch(read(SHARED), /0xC81E32/i, "the value is written as sRGB components");
  const all = swiftFiles("ios").map(read).join("\n");
  assert.doesNotMatch(all, /0xC81E32|#C81E32"/i, "no hex literal outside the comment in FenuWidgetShared.swift");
  assert.match(read(SHARED), /let fenuOverBudget = Color\(\.sRGB, red: 200 \/ 255, green: 30 \/ 255, blue: 50 \/ 255\)/);
  assert.match(read(SHARED), /let fenuOnOverBudget = Color\.white/);
  assert.match(read(SHARED), /--tc-over-budget/);
  const node = read(NODE_WIDGET);
  assert.match(node, /if isOver \{ return fenuOverBudget \}/);
  assert.match(node, /fenuOnOverBudget/);
  assert.doesNotMatch(all, /9F1239/i, "--tc-crimson is never used for over-budget");
});

test("stage labels mirror STAGE_LABELS and Committed never appears in Swift", () => {
  const dictionary = read(SHARED).split("let fenuStageLabels: [String: String] = [")[1].split("\n]")[0];
  const labels = Object.fromEntries([...dictionary.matchAll(/"(\w+)": "([^"]+)"/g)].map(([, code, label]) => [code, label]));
  assert.deepEqual(labels, { ...STAGE_LABELS });
  assert.equal(labels.committed, "Still to pay");
  for (const file of swiftFiles("ios")) {
    assert.doesNotMatch(read(file), /Committed/, `${file} must not show "Committed"`);
  }
  assert.doesNotMatch(read(WIDGETS), /status\.capitalized/, "stage labels come from fenuStageLabel");
  assert.match(read(NODE_WIDGET), /fenuStageLabel\(code\)/);
  assert.match(read(NODE_WIDGET), /stageLine\("committed"\)/, "the snapshot field stays committed");
});

test("widget fonts go through Font.custom with a relativeTo text style", () => {
  const node = read(NODE_WIDGET);
  assert.match(node, /\.custom\(heroName, size: size, relativeTo: \.largeTitle\)/);
  assert.match(node, /\.custom\(baseName, size: size, relativeTo: style\)/);
  assert.equal([...swiftFiles("ios/App/FenuWidgets"), ...swiftFiles("ios/App/Shared")].filter((f) => /\.(ttf|otf|woff2?)$/.test(f)).length, 0);
});

test("NodeWidgetEntry.swift joins the widget target and the render harness skips it", () => {
  const project = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.equal(project.match(/NodeWidgetEntry\.swift in Sources/g)?.length, 2, "one build file entry and one Sources phase entry");
  assert.match(project, /path = NodeWidgetEntry\.swift/);
  assert.match(read(WIDGETS), /#if TABCHECK_WIDGET_RENDER[\s\S]*?pacedBody[\s\S]*?#else[\s\S]*?FenuNodeLeftToSpendEntryView/);
});
