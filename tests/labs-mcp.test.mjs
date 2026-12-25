import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const labs = readFileSync(new URL("../app/book/labs-mcp.tsx", import.meta.url), "utf8");

test("LAN start requires confirmation", () => {
  assert.match(labs, /setConfirmLan\(true\)/);
  assert.match(labs, /Share on Wi-Fi/);
});

test("L108 copy mentions not encrypted", () => {
  assert.match(labs, /This connection isn't encrypted, so skip public or shared Wi-Fi/);
});

test("native copyMcpSetup no longer calls navigator.clipboard", () => {
  assert.match(labs, /copyNativeMcpSetup/);
  const nativeBlock = labs.slice(labs.indexOf("native ? <>"), labs.indexOf("</> : <>"));
  assert.doesNotMatch(nativeBlock, /navigator\.clipboard/);
});

test("native Labs copy has no bearer or token in user-visible strings", () => {
  const nativeBlock = labs.slice(labs.indexOf("native ? <>"), labs.indexOf("</> : <>"));
  assert.doesNotMatch(nativeBlock, /bearer/i);
  assert.doesNotMatch(nativeBlock.replaceAll("tokenExpiresAt", "expiresAt"), /\btoken\b/i);
});

test("rotate button present when running", () => {
  assert.match(labs, /New connection details/);
  assert.match(labs, /New connection details/);
  assert.match(labs, /rotateNativeMcpConnector/);
});
