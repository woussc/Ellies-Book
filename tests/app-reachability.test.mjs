import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { ALLOWLIST, findUnreachableAppFiles } from "../scripts/check-app-reachability.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

test("every app file is reachable from a production entry or the held allow-list", () => {
  assert.deepEqual(findUnreachableAppFiles(), []);
  for (const [file, reason] of Object.entries(ALLOWLIST)) {
    assert.ok(reason.trim().length > 12, `${file} needs a short allow-list reason`);
  }
});

test("the reachability check fails when an app file is deliberately unreachable", () => {
  const probe = path.join(ROOT, "app/book/_unreachable-probe.ts");
  writeFileSync(probe, "export const unreachableProbe = true;\n");
  try {
    const result = spawnSync(process.execPath, ["scripts/check-app-reachability.mjs"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /app\/book\/_unreachable-probe\.ts/);
  } finally {
    unlinkSync(probe);
  }
});
