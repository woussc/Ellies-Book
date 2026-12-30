#!/usr/bin/env bash
# Temporary CI harness: compile the real TabCheck widget SwiftUI views into a
# throwaway simulator app, render PNGs with ImageRenderer, and copy them out.
# This target is not part of App, FenuWidgets, or FenuShare.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/artifacts/widget-renders}"
WORK="${RUNNER_TEMP:-/tmp}/tabcheck-widget-render"
APP="$WORK/TabCheckWidgetRender.app"
SDK="$(xcrun --sdk iphonesimulator --show-sdk-path)"
ARCH="$(uname -m)"
if [ "$ARCH" = "arm64" ]; then
  TARGET="arm64-apple-ios16.0-simulator"
else
  TARGET="x86_64-apple-ios16.0-simulator"
fi

rm -rf "$WORK" "$OUT"
mkdir -p "$APP" "$OUT"

xcrun swiftc \
  -sdk "$SDK" \
  -target "$TARGET" \
  -parse-as-library \
  -D TABCHECK_WIDGET_RENDER \
  -O \
  -framework SwiftUI \
  -framework UIKit \
  -framework WidgetKit \
  -framework AppIntents \
  -framework ActivityKit \
  -framework CoreText \
  -framework Foundation \
  -o "$APP/TabCheckWidgetRender" \
  "$ROOT/ios/App/Shared/FenuWidgetShared.swift" \
  "$ROOT/ios/App/Shared/FenuIncomingDraft.swift" \
  "$ROOT/ios/App/FenuWidgets/FenuWidgets.swift" \
  "$ROOT/ios/WidgetRenderHarness/TabCheckWidgetRender.swift"

cp "$ROOT/ios/WidgetRenderHarness/Info.plist" "$APP/Info.plist"

DEVICE_ID="$(python3 - <<'PY'
import json, subprocess
raw = subprocess.check_output(["xcrun", "simctl", "list", "devices", "available", "-j"], text=True)
data = json.loads(raw)
chosen = None
for runtime, devices in data.get("devices", {}).items():
    if "iOS" not in runtime:
        continue
    for device in devices:
        name = device.get("name", "")
        if device.get("isAvailable") and "iPhone" in name:
            chosen = device["udid"]
            if "iPhone 16" in name or "iPhone 17" in name:
                break
    if chosen and ("iPhone 16" in name or "iPhone 17" in name):
        break
if not chosen:
    raise SystemExit("no available iPhone simulator")
print(chosen)
PY
)"

echo "Using simulator $DEVICE_ID"
xcrun simctl boot "$DEVICE_ID" || true
xcrun simctl bootstatus "$DEVICE_ID" -b
xcrun simctl uninstall "$DEVICE_ID" com.woussc.elliesbook.widgetrender >/dev/null 2>&1 || true
xcrun simctl install "$DEVICE_ID" "$APP"
xcrun simctl launch "$DEVICE_ID" com.woussc.elliesbook.widgetrender

CONTAINER="$(xcrun simctl get_app_container "$DEVICE_ID" com.woussc.elliesbook.widgetrender data)"
STATUS="$CONTAINER/Documents/widget-renders/status.txt"
DEADLINE=$((SECONDS + 60))
until [ -f "$STATUS" ]; do
  if (( SECONDS >= DEADLINE )); then
    echo "Widget render harness did not write status.txt"
    exit 1
  fi
  sleep 1
done

cat "$STATUS"
if ! grep -qx "ok" "$STATUS"; then
  echo "Widget render harness failed"
  exit 1
fi

cp "$CONTAINER/Documents/widget-renders/"*.png "$OUT/"
python3 - <<PY
from pathlib import Path
out = Path("$OUT")
needed = [
    "spending-days-2026-12-light.png",
    "spending-days-2026-12-dark.png",
    "spending-days-2026-08-light.png",
    "spending-days-2026-08-dark.png",
    "left-to-spend-small-normal-light.png",
    "left-to-spend-small-normal-dark.png",
    "left-to-spend-small-over-light.png",
    "left-to-spend-small-over-dark.png",
    "left-to-spend-medium-normal-light.png",
    "left-to-spend-medium-normal-dark.png",
    "left-to-spend-medium-over-light.png",
    "left-to-spend-medium-over-dark.png",
]
missing = [name for name in needed if not (out / name).is_file() or (out / name).stat().st_size < 100]
if missing:
    raise SystemExit("missing widget renders: " + ", ".join(missing))
print(f"Wrote {len(needed)} widget renders to {out}")
PY
