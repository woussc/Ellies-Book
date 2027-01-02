import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ACTION_BUDGET_SET, ACTION_ENTRY_ADD, ACTION_ENTRY_CATEGORISE, ACTION_ENTRY_EDIT, NEVER_ACTIONS, PERMISSION_DEFAULTS, SIRI_LEFT_TO_SPEND,
  alwaysAllowEligible, assertNotNever, changedFields, cleanAlwaysAllowRules, createAlwaysAllowRule, isNeverAction, matchAlwaysAllow,
  permissionTier, shouldOfferAlwaysAllow, validAlwaysAllowRule,
} from "../app/book/ai-permissions.mjs";
import { makeLogEntry } from "../app/book/activity-model.mjs";
import { createMcpRequestHandler } from "../app/book/mcp-protocol.mjs";
import { agentOperationTier, validateAndNormalizeAgentProposal } from "../app/book/agent-proposal-model.mjs";
import { exampleBudget } from "../app/book/model.mjs";

const request = (id, method, params = {}) => JSON.stringify({ jsonrpc: "2.0", id, method, params });
const entry = { id: "EX0001", description: "Lunch", amount: 12, categoryId: "category-1", status: "planned", date: "2027-01-02", isNew: false };
const edit = (patch, before = entry) => ({ action: ACTION_ENTRY_EDIT, target: { kind: "entry", id: before.id }, before, after: { ...before, ...patch } });
const approvedRow = (change, n) => ({
  id: `AL${n}`, tier: "approved", actor: { type: "ai", label: "claude" }, action: change.action, target: change.target,
  before: change.before, after: change.after, amountChanged: false, budgetChanged: false, undoneAt: null,
});

test("the never-list is fixed and every never-action throws before dispatch", () => {
  assert.deepEqual([...NEVER_ACTIONS], ["delete_book", "change_members", "change_access", "export_data"]);
  assert.equal(SIRI_LEFT_TO_SPEND, "Left to spend");
  assert.equal(PERMISSION_DEFAULTS.alwaysAllowRepeatThreshold, 3);
  for (const action of NEVER_ACTIONS) {
    assert.throws(() => assertNotNever(action), RangeError, action);
    assert.equal(isNeverAction(action), true);
    assert.equal(permissionTier({ action }), "never");
  }
  // Spelling tricks fail closed.
  for (const action of ["Delete Book", "delete-book", "delete.book", "deleteBook", " EXPORT_DATA ", "changeMembers", "change:access"]) {
    assert.throws(() => assertNotNever(action), RangeError, action);
  }
  // A value that is not an action name also throws.
  for (const bad of [undefined, null, 5, "", "  ", {}]) assert.throws(() => assertNotNever(bad), TypeError);
  for (const fine of [ACTION_ENTRY_ADD, ACTION_ENTRY_CATEGORISE, ACTION_ENTRY_EDIT, ACTION_BUDGET_SET]) assert.doesNotThrow(() => assertNotNever(fine));
});

test("a never-action cannot be logged or stored as a rule", () => {
  for (const action of NEVER_ACTIONS) {
    assert.throws(() => makeLogEntry({ actor: { type: "ai", label: "claude" }, tier: "approved", action, target: { kind: "entry", id: "x" } }), RangeError);
    assert.equal(validAlwaysAllowRule({ id: "AA1", actionKind: action, scope: `${action}:entry:notes`, createdAt: "2027-01-02T00:00:00Z" }), false);
    assert.throws(() => createAlwaysAllowRule({ action, target: { kind: "entry", id: "x" }, before: { a: 1 }, after: { a: 2 } }), RangeError);
  }
});

test("tiers: add and sort a new entry are autonomous, edits, budgets and amounts ask", () => {
  const fresh = { ...entry, isNew: true };
  assert.equal(permissionTier({ action: ACTION_ENTRY_ADD, target: { kind: "entry", id: "n" }, before: null, after: fresh }), "autonomous");
  assert.equal(permissionTier({ action: ACTION_ENTRY_CATEGORISE, target: { kind: "entry", id: "n" }, before: fresh, after: { ...fresh, categoryId: "category-2" } }), "autonomous");
  // Sorting an entry that is no longer new is an edit of an existing entry.
  assert.equal(permissionTier({ action: ACTION_ENTRY_CATEGORISE, target: { kind: "entry", id: "n" }, before: entry, after: { ...entry, categoryId: "category-2" } }), "ask");
  // Sorting must change the category and nothing else.
  assert.equal(permissionTier({ action: ACTION_ENTRY_CATEGORISE, target: { kind: "entry", id: "n" }, before: fresh, after: { ...fresh, categoryId: "category-2", note: "x" } }), "ask");
  assert.equal(permissionTier(edit({ description: "Dinner" })), "ask");
  assert.equal(permissionTier(edit({ amount: 13 })), "ask");
  assert.equal(permissionTier({ action: ACTION_BUDGET_SET, target: { kind: "budget", id: "b" }, before: { total: 1 }, after: { total: 2 } }), "ask");
  assert.equal(permissionTier({ action: "something.new" }), "ask");
  // An add that names an existing entry is not a plain add.
  assert.equal(permissionTier({ action: ACTION_ENTRY_ADD, target: { kind: "entry", id: "n" }, before: entry, after: { ...entry, amount: 99 } }), "ask");
});

test("amount and budget flags are derived from the data, so a caller cannot hide a change", () => {
  const sneaky = { ...edit({ amount: 500 }), amountChanged: false, budgetChanged: false };
  assert.deepEqual(changedFields(sneaky.before, sneaky.after), ["amount"]);
  assert.equal(alwaysAllowEligible(sneaky), false);
  assert.equal(alwaysAllowEligible(edit({ description: "Dinner" })), true);
  for (const field of ["amount", "originalAmount", "chargedAmount", "total", "allocations", "categories"]) {
    assert.equal(alwaysAllowEligible(edit({ [field]: 1 })), false, field);
  }
  assert.equal(alwaysAllowEligible({ ...edit({ description: "Dinner" }), amountChanged: true }), false);
  assert.equal(alwaysAllowEligible({ ...edit({ description: "Dinner" }), budgetChanged: true }), false);
  assert.equal(alwaysAllowEligible({ action: ACTION_BUDGET_SET, target: { kind: "budget", id: "b" }, before: { note: "a" }, after: { note: "b" } }), false);
});

test("always allow is never offered or created for a budget or amount change", () => {
  for (const change of [edit({ amount: 13 }), { action: ACTION_BUDGET_SET, target: { kind: "budget", id: "b" }, before: { total: 1 }, after: { total: 2 } }]) {
    assert.throws(() => createAlwaysAllowRule(change), /always ask/);
    const log = [1, 2, 3, 4, 5].map((n) => approvedRow(change, n));
    assert.equal(shouldOfferAlwaysAllow(log, change), false);
  }
});

test("a forged rule cannot match an amount or budget change", () => {
  const amountChange = edit({ amount: 13 });
  const small = createAlwaysAllowRule(edit({ description: "Dinner" }), { id: "AA1", now: "2027-01-02T00:00:00.000Z" });
  assert.equal(small.scope, "entry.edit:entry:description");
  // The scope string is forged to look like the amount change's scope.
  const forgedScope = { ...small, id: "AA2", scope: "entry.edit:entry:amount" };
  assert.equal(validAlwaysAllowRule(forgedScope), false);
  assert.equal(matchAlwaysAllow([forgedScope], amountChange), null);
  // A rule with the scope of a mixed change still cannot cover its amount.
  const mixed = edit({ description: "Dinner", amount: 13 });
  const forgedMixed = { ...small, id: "AA3", scope: "entry.edit:entry:amount+description" };
  assert.equal(matchAlwaysAllow([forgedMixed], mixed), null);
  // A budget action kind is rejected outright.
  const forgedBudget = { id: "AA4", actionKind: ACTION_BUDGET_SET, scope: `${ACTION_BUDGET_SET}:budget:total`, createdAt: "2027-01-02T00:00:00.000Z" };
  const budgetChange = { action: ACTION_BUDGET_SET, target: { kind: "budget", id: "b" }, before: { total: 1 }, after: { total: 2 } };
  assert.equal(validAlwaysAllowRule(forgedBudget), false);
  assert.equal(matchAlwaysAllow([forgedBudget], budgetChange), null);
  // A flag set to false on the change does not help the rule.
  assert.equal(matchAlwaysAllow([small, forgedScope, forgedMixed, forgedBudget], { ...amountChange, amountChanged: false, budgetChanged: false }), null);
  assert.deepEqual(cleanAlwaysAllowRules([small, forgedScope, forgedMixed, forgedBudget, null, "x"]).map((rule) => rule.id), ["AA1"]);
  // The honest rule still covers the small change it was made for, on any entry.
  assert.equal(matchAlwaysAllow([small], edit({ description: "Brunch" }, { ...entry, id: "EX0009" }))?.id, "AA1");
  assert.equal(matchAlwaysAllow([small], edit({ note: "x" })), null);
});

test("always allow is offered after the threshold of matching approvals, not before", () => {
  const change = edit({ description: "Dinner" });
  const log = (n) => Array.from({ length: n }, (_, i) => approvedRow(change, i));
  assert.equal(shouldOfferAlwaysAllow(log(2), change), false);
  assert.equal(shouldOfferAlwaysAllow(log(3), change), true);
  assert.equal(shouldOfferAlwaysAllow([...log(2), { ...approvedRow(change, 9), undoneAt: "2027-01-02T00:00:00Z" }], change), false);
  assert.equal(shouldOfferAlwaysAllow([...log(2), { ...approvedRow(change, 9), ruleId: "AA1" }], change), false);
  assert.equal(shouldOfferAlwaysAllow(log(3), change, { rules: [createAlwaysAllowRule(change, { id: "AA1" })] }), false);
  assert.equal(shouldOfferAlwaysAllow(log(3), change, { threshold: 4 }), false);
});

test("the MCP surface exposes no never-tool and blocks every never-call before dispatch", () => {
  const book = exampleBudget();
  const before = structuredClone(book);
  for (const proposalAccess of [false, true]) {
    const handle = createMcpRequestHandler(() => book, "Could not read.", { proposalAccess });
    const listed = JSON.parse(handle(request(1, "tools/list"))).result.tools.map((tool) => tool.name);
    assert.ok(listed.length > 0);
    for (const name of listed) assert.equal(isNeverAction(name), false, name);
    for (const action of [...NEVER_ACTIONS, "deleteBook", "Export Data", "change-members"]) {
      const response = JSON.parse(handle(request(2, "tools/call", { name: action, arguments: {} })));
      assert.equal(response.error.code, -32602, action);
      assert.match(response.error.message, /never lets AI/, action);
    }
  }
  assert.deepEqual(book, before);
  const capabilities = JSON.parse(createMcpRequestHandler(() => book, "x", { proposalAccess: true })(request(3, "tools/call", { name: "get_agent_capabilities", arguments: {} })));
  assert.deepEqual(capabilities.result.structuredContent.neverActions, [...NEVER_ACTIONS]);
});

test("proposal policy hard-blocks never-operations and labels each operation's tier", () => {
  const book = exampleBudget();
  const now = "2027-01-02T12:00:00.000Z";
  for (const type of NEVER_ACTIONS) {
    const proposal = validateAndNormalizeAgentProposal(book, { inputHash: "h", operations: [{ type }] }, now);
    assert.equal(proposal.validation.valid, false, type);
    assert.match(JSON.stringify(proposal.validation.errors), /never lets AI/, type);
    assert.equal(agentOperationTier({ type }), "never");
  }
  assert.equal(agentOperationTier({ type: "createPlannedExpense", description: "Tea", amount: 3 }), "autonomous");
  assert.equal(agentOperationTier({ type: "attachNote", targetType: "expense", targetId: "EX0001", note: "n" }), "ask");
  for (const type of ["assignAllocation", "createCategory", "createProjectShell", "createExpectedIncome", "createRepeatRuleDraft", "unknownThing"]) {
    assert.equal(agentOperationTier({ type, amount: 5 }), "ask", type);
  }
});

test("the card and hook keep the always-allow gate and the 5 s undo wired in", () => {
  const card = readFileSync(new URL("../app/book/ai-action-card.tsx", import.meta.url), "utf8");
  const hook = readFileSync(new URL("../app/book/use-activity-log.ts", import.meta.url), "utf8");
  assert.match(card, /alwaysAllowEligible\(offer!\.request\)/);
  assert.match(card, /!isMoney\(offer!\.request\)/);
  assert.match(card, />Undo</);
  assert.match(hook, /assertNotNever\(request\.action\)/);
  assert.match(hook, /matchAlwaysAllow\(rulesRef\.current, request\)/);
  assert.match(hook, /UNDO_TOAST_MS/);
});
