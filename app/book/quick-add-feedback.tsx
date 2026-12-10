"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { money, round } from "./model.mjs";

export type SpendPulse = { delta: number; left: number; token: number } | null;

const PulseContext = createContext<SpendPulse>(null);

export function SpendPulseProvider({ pulse, children }: { pulse: SpendPulse; children: ReactNode }) {
  return <PulseContext.Provider value={pulse}>{children}</PulseContext.Provider>;
}

export function useSpendPulse() {
  return useContext(PulseContext);
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function AnimatedLeft({ value, currency = "USD" }: { value: number; currency?: string }) {
  const pulse = useSpendPulse();
  const token = pulse && pulse.left === value ? pulse.token : 0;
  const start = token && pulse ? round(value - pulse.delta) : value;
  const [frame, setFrame] = useState<{ token: number; amount: number } | null>(null);
  useEffect(() => {
    if (!token || prefersReducedMotion()) return;
    const began = performance.now();
    let handle = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - began) / 420);
      const eased = 1 - (1 - progress) ** 3;
      setFrame({ token, amount: round(start + (value - start) * eased) });
      if (progress < 1) handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    return () => cancelAnimationFrame(handle);
  }, [start, token, value]);
  const amount = !token || prefersReducedMotion() ? value : frame?.token === token ? frame.amount : start;
  return <>{money(amount, currency)}</>;
}

export function SpendDelta({ currency = "USD" }: { currency?: string }) {
  const pulse = useSpendPulse();
  if (!pulse || pulse.delta === 0 || pulse.left < 0) return null;
  const sign = pulse.delta < 0 ? "−" : "+";
  return <span className="quick-add-delta">{sign}{money(Math.abs(pulse.delta), currency)}</span>;
}
