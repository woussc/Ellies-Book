"use client";

import { useEffect, useState } from "react";
import { advanceCheckIns, checkInAlerts, monthCloseAlert, type CheckInAlert, type CheckInState, type MonthCloseDraft, type QuietHours } from "./check-in-model.mjs";
import type { Budget } from "./model.mjs";

const settingsKey = "ellies-book:check-in-quiet-hours:v1";
const deliveryKey = (id: string) => `ellies-book:check-ins:v1:${id}`;
const empty = { heldIds: [], deliveredIds: [] } as CheckInState;
type Delivery = { count: number; at: string };
type Snapshot = { alerts: CheckInAlert[]; lastDelivery: Delivery | null; settings: QuietHours | null; error: string };
const blank: Snapshot = { alerts: [], lastDelivery: null, settings: null, error: "" };

export function useCheckIns(budget: Budget, drafts: MonthCloseDraft[] | undefined, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>(blank);
  const [revision, tick] = useState(0);
  const key = deliveryKey(budget.id);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    function evaluate() {
      clearTimeout(timer);
      const now = new Date();
      let delay = 60_000 - now.getTime() % 60_000;
      try {
        const settings: QuietHours | null = JSON.parse(localStorage.getItem(settingsKey) ?? "null");
        const previous = localStorage.getItem(key);
        const store: { state: CheckInState; lastDelivery: Delivery | null } =
          previous ? JSON.parse(previous) : { state: empty, lastDelivery: null };
        const eligible: CheckInAlert[] = checkInAlerts(budget, now);
        if (drafts) eligible.push(...drafts.map(monthCloseAlert));
        const next = advanceCheckIns(eligible, store.state, now, settings);
        const heldCount = next.delivered.filter(item => item.held).length;
        const lastDelivery = heldCount ? { count: heldCount, at: now.toISOString() } : store.lastDelivery;
        const updated = JSON.stringify({ state: next.state, lastDelivery });
        if (updated !== previous && (previous || eligible.length)) localStorage.setItem(key, updated);
        const delivered = new Set(next.state.deliveredIds);
        setSnapshot({ alerts: eligible.filter(alert => delivered.has(alert.id)), settings, lastDelivery, error: "" });
        if (next.resumeAt) delay = Math.min(delay, Date.parse(next.resumeAt) - now.getTime());
      } catch {
        setSnapshot({ ...blank, error: "Check-ins could not read this device’s settings." });
      }
      timer = setTimeout(evaluate, delay);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === settingsKey || event.key === null) evaluate();
    }
    const initial = setTimeout(evaluate, 0);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", evaluate);
    document.addEventListener("visibilitychange", evaluate);
    return () => {
      clearTimeout(initial);
      clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", evaluate);
      document.removeEventListener("visibilitychange", evaluate);
    };
  }, [budget, drafts, enabled, key, revision]);

  function saveQuietHours(settings: QuietHours | null) {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
    tick(value => value + 1);
  }

  return { ...snapshot, saveQuietHours };
}
