"use client";

// Activity log and AI permission hooks (docs/design/build3-contract.md §3.2 and §3.3).
// L3 mounts these in budget-app.tsx. This file never edits the shell and never touches storage for the book.
//
// The hook holds no book state of its own. It reads the current Budget, asks the pure functions in
// activity-model.mjs and ai-permissions.mjs what to do, and hands the next Budget to the caller's setBudget.
//   autonomous  addEntry and categoriseEntry write at once, log, and open the 5 s undo toast.
//   ask         requestEntryEdit and requestBudgetChange queue one request for the AiActionCard.
//               Nothing is written until approve(). An always-allow rule may approve a small change,
//               but never a budget or amount change: the gate runs again when the rule is matched.
//   never       assertNotNever runs before any dispatch.

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import type { Budget } from "./model.mjs";
import {
  UNDO_TOAST_MS, activityLogOf, aiAddEntry, aiCategoriseEntry, applyRequest, buildBudgetRequest, buildEntryEditRequest,
  toastRemainingMs, undoActivity, undoToast,
  type ActivityEntry, type AiActionRequest, type AiActorInput, type UndoToast,
} from "./activity-model.mjs";
import {
  alwaysAllowEligible, assertNotNever, cleanAlwaysAllowRules, createAlwaysAllowRule, matchAlwaysAllow, shouldOfferAlwaysAllow,
  type AlwaysAllowRule,
} from "./ai-permissions.mjs";

const rulesKey = (bookId: string) => `ellies-book:ai-always-allow:v1:${bookId}`;

function readRules(bookId: string): AlwaysAllowRule[] {
  try {
    return cleanAlwaysAllowRules(JSON.parse(localStorage.getItem(rulesKey(bookId)) ?? "[]"));
  } catch {
    return [];
  }
}

/** Always-allow rules for one book. Rules are revocable. A rule read from storage is validated first. */
export function usePermissions(bookId: string) {
  const [rules, setRules] = useState<AlwaysAllowRule[]>([]);
  const [error, setError] = useState("");
  const rulesRef = useRef<AlwaysAllowRule[]>([]);
  useEffect(() => {
    rulesRef.current = readRules(bookId);
    setRules(rulesRef.current);
    setError("");
  }, [bookId]);
  const write = useCallback((next: AlwaysAllowRule[]) => {
    rulesRef.current = next;
    setRules(next);
    try {
      localStorage.setItem(rulesKey(bookId), JSON.stringify(next));
      setError("");
    } catch {
      setError("TabCheck could not save this setting. It applies until you close the app.");
    }
  }, [bookId]);
  const addRule = useCallback((rule: AlwaysAllowRule) => {
    if (cleanAlwaysAllowRules([rule]).length) write([...rulesRef.current.filter((item) => item.scope !== rule.scope), rule]);
  }, [write]);
  const revokeRule = useCallback((id: string) => write(rulesRef.current.filter((rule) => rule.id !== id)), [write]);
  return { rules, rulesRef, addRule, revokeRule, error };
}

type SetBudget = (next: SetStateAction<Budget>) => unknown;
/** What the card shows after a change was written: a 5 s toast with Undo. */
export type ActivityToast = UndoToast;
/** The "Always allow this" offer. Only small, non-money changes ever get one. */
export type AlwaysAllowOffer = { request: AiActionRequest };

export type ActivityLogOptions = {
  budget: Budget;
  /** The shell's save function. It receives the next Budget. */
  setBudget: SetBudget;
  /** Injected for tests. Defaults to Date.now. */
  now?: () => number;
};

export type ActivityLogApi = ReturnType<typeof useActivityLog>;

export function useActivityLog({ budget, setBudget, now = Date.now }: ActivityLogOptions) {
  const permissions = usePermissions(budget.id);
  const { rulesRef } = permissions;
  const [queue, setQueue] = useState<AiActionRequest[]>([]);
  const [toast, setToast] = useState<ActivityToast | null>(null);
  const [offer, setOffer] = useState<AlwaysAllowOffer | null>(null);
  const [error, setError] = useState("");
  const budgetRef = useRef(budget);
  useEffect(() => {
    budgetRef.current = budget;
  }, [budget]);
  const currency = budget.bookCurrency ?? "USD";

  // The toast closes itself after UNDO_TOAST_MS. The log keeps Undo after that.
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), toastRemainingMs(toast, now()));
    return () => clearTimeout(timer);
  }, [toast, now]);

  const commit = useCallback((next: Budget, entry: ActivityEntry | null) => {
    budgetRef.current = next;
    setBudget(next);
    setError("");
    if (entry) setToast(undoToast(entry, now(), next.bookCurrency ?? "USD", UNDO_TOAST_MS));
    else setToast(null);
  }, [setBudget, now]);

  const fail = useCallback((caught: unknown) => {
    setError(caught instanceof Error ? caught.message : "TabCheck could not do that.");
    return null;
  }, []);

  /** Run a request that is allowed to write: the person approved it, or a rule covers it. */
  const apply = useCallback((request: AiActionRequest, ruleId?: string) => {
    const result = applyRequest(budgetRef.current, request, { ruleId });
    commit(result.budget, result.entry);
    if (!ruleId && shouldOfferAlwaysAllow(activityLogOf(result.budget), request, { rules: rulesRef.current })) setOffer({ request });
    return result.entry;
  }, [commit, rulesRef]);

  /** Queue an ask request, or apply it at once when an always-allow rule covers it. */
  const enqueue = useCallback((request: AiActionRequest) => {
    assertNotNever(request.action);
    const rule = matchAlwaysAllow(rulesRef.current, request);
    if (rule) return apply(request, rule.id);
    setQueue((current) => [...current, request]);
    return null;
  }, [apply, rulesRef]);

  // --- autonomous ---------------------------------------------------------------------------------

  const addEntry = useCallback((input: Record<string, unknown>, actor: AiActorInput, proposalId?: string) => {
    try {
      const result = aiAddEntry(budgetRef.current, input, { actor, proposalId });
      commit(result.budget, result.entry);
      return result.entry;
    } catch (caught) {
      return fail(caught);
    }
  }, [commit, fail]);

  /** A new entry is sorted at once. Any other entry comes back as a request for the card. */
  const categoriseEntry = useCallback((input: { entryId: string; categoryId?: string; categoryName?: string }, actor: AiActorInput, proposalId?: string) => {
    try {
      const result = aiCategoriseEntry(budgetRef.current, input, { actor, proposalId });
      if (result.kind === "applied") {
        commit(result.budget, result.entry);
        return result.entry;
      }
      if (result.kind === "ask") return enqueue(result.request);
      return null;
    } catch (caught) {
      return fail(caught);
    }
  }, [commit, enqueue, fail]);

  // --- ask ----------------------------------------------------------------------------------------

  const requestEntryEdit = useCallback((input: { entryId: string; patch: Record<string, unknown> }, actor: AiActorInput, proposalId?: string) => {
    try {
      return enqueue(buildEntryEditRequest(budgetRef.current, input, { actor, proposalId }));
    } catch (caught) {
      return fail(caught);
    }
  }, [enqueue, fail]);

  const requestBudgetChange = useCallback((input: { total?: number; allocations?: { categoryId: string; amount: number }[] }, actor: AiActorInput, proposalId?: string) => {
    try {
      // A budget request is always money, so no rule can match it. enqueue still runs the gate.
      return enqueue(buildBudgetRequest(budgetRef.current, input, { actor, proposalId }));
    } catch (caught) {
      return fail(caught);
    }
  }, [enqueue, fail]);

  const pending = queue[0] ?? null;

  /** The person tapped Approve on the card. */
  const approve = useCallback(() => {
    const request = queue[0];
    if (!request) return null;
    setQueue((current) => current.slice(1));
    try {
      return apply(request);
    } catch (caught) {
      return fail(caught);
    }
  }, [queue, apply, fail]);

  /** The person declined. Nothing was written, so there is nothing to undo. */
  const decline = useCallback(() => setQueue((current) => current.slice(1)), []);

  // --- undo ---------------------------------------------------------------------------------------

  /** Undo one logged change, from the toast or from the log. If the target changed since, the card asks first. */
  const undo = useCallback((logId: string) => {
    try {
      const result = undoActivity(budgetRef.current, logId);
      if (result.kind === "undone") {
        commit(result.budget, null);
        return result.entry;
      }
      setToast(null);
      setQueue((current) => [...current, result.request]);
      return null;
    } catch (caught) {
      return fail(caught);
    }
  }, [commit, fail]);

  const dismissToast = useCallback(() => setToast(null), []);

  // --- always allow -------------------------------------------------------------------------------

  /** Create a rule from the last approved change. Throws nothing: an amount or budget change never gets a rule. */
  const acceptAlwaysAllow = useCallback(() => {
    const current = offer;
    setOffer(null);
    if (!current || !alwaysAllowEligible(current.request)) return null;
    try {
      const rule = createAlwaysAllowRule(current.request);
      permissions.addRule(rule);
      return rule;
    } catch (caught) {
      return fail(caught);
    }
  }, [offer, permissions, fail]);

  const declineAlwaysAllow = useCallback(() => setOffer(null), []);

  const log = useMemo(() => [...activityLogOf(budget)].reverse(), [budget]);

  return {
    log, toast, pending, queued: queue.length, offer, error, currency,
    rules: permissions.rules, revokeRule: permissions.revokeRule, permissionsError: permissions.error,
    addEntry, categoriseEntry, requestEntryEdit, requestBudgetChange,
    approve, decline, undo, dismissToast, acceptAlwaysAllow, declineAlwaysAllow,
  };
}
