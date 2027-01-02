"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { newProjectActivity } from "./activity-model.mjs";
import {
  FIRST_RUN_CURRENCIES,
  createFirstRunProject,
  defaultFirstRunCurrency,
  firstRunQuestion,
  parseFirstRunAmount,
} from "./first-run-model.mjs";
import type { Budget } from "./model.mjs";
import { localDate } from "./model.mjs";
import { firstRunQuickAddCue } from "./quick-add-url.mjs";
import "./first-run-setup.css";

const noSubscription = () => () => {};
const browserToday = () => localDate();
// The server has no clock that matches the browser's (timezone, month boundary). Hydration
// therefore renders no date, and the browser fills in the month straight after.
const serverToday = () => "";

type PendingLaunch = { amountRaw: string; note: string; categoryQuery: string; categoryId: string | null };

export default function FirstRunSetup({
  actor,
  ready = true,
  pendingLaunch = null,
  onCreate,
  onExample,
  onRestore,
}: {
  actor: string;
  ready?: boolean;
  pendingLaunch?: PendingLaunch | null;
  onCreate: (bookName: string, project: Budget) => void;
  onExample: () => void;
  onRestore: (file?: File) => void;
}) {
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [error, setError] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  const pendingCue = firstRunQuickAddCue(pendingLaunch, currency);
  const today = useSyncExternalStore(noSubscription, browserToday, serverToday);

  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => amountRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  useEffect(() => {
    if (currencyTouched) return;
    const next = defaultFirstRunCurrency(navigator.language);
    // Server render has no browser locale, so the first paint stays USD.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (next !== currency) setCurrency(next);
  }, [currency, currencyTouched]);

  useEffect(() => {
    if (error) amountRef.current?.focus();
  }, [error]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseFirstRunAmount(amount);
    if (!parsed.ok) {
      setError(parsed.error);
      requestAnimationFrame(() => amountRef.current?.focus());
      return;
    }
    setError("");
    try {
      const started = createFirstRunProject({ amount: parsed.amount, currency });
      onCreate(started.bookName, {
        ...started.project,
        ...newProjectActivity(actor, started.project.name),
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Enter an amount from 0.01 to 1,000,000,000.");
      requestAnimationFrame(() => amountRef.current?.focus());
    }
  }

  return (
    <div className="first-run-setup">
      <form className="first-run-card" noValidate onSubmit={submit}>
        <p className="first-run-kicker">TabCheck</p>
        <h1>{firstRunQuestion(today)}</h1>
        <p className="first-run-lead">One number opens Today. Home, food, getting around, family, and a little extra already share it.</p>
        {pendingCue ? <p className="first-run-pending">{pendingCue}</p> : null}
        <label className="first-run-amount" htmlFor="first-run-amount">
          Monthly budget
          <input
            id="first-run-amount"
            ref={amountRef}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "first-run-amount-error" : undefined}
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              if (error) setError("");
            }}
          />
        </label>
        <label className="first-run-currency" htmlFor="first-run-currency">
          Currency
          <select
            id="first-run-currency"
            value={currency}
            onChange={(event) => {
              setCurrencyTouched(true);
              setCurrency(event.target.value);
            }}
          >
            {FIRST_RUN_CURRENCIES.map((code) => (
              <option key={code} value={code}>{code === "SGD" ? "SGD — Singapore dollars" : "USD — US dollars"}</option>
            ))}
          </select>
        </label>
        {error && (
          <p className="first-run-error" id="first-run-amount-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary first-run-cta" type="submit">
          Open my board
        </button>
        <div className="first-run-hatches">
          <button type="button" className="first-run-hatch" onClick={onExample}>
            Try sample book
          </button>
          <label className="first-run-hatch first-run-restore">
            Restore backup
            <input
              type="file"
              accept=".md,.fenu,.fennuma,.fenu.json,text/markdown,application/json"
              onChange={(event) => {
                onRestore(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        </div>
      </form>
    </div>
  );
}

// Build 3 onboarding lives in onboarding-flow.tsx. It is re-exported here so the current mount
// keeps working until budget-app.tsx (L3) swaps FirstRunSetup for OnboardingFlow.
export { default as OnboardingFlow } from "./onboarding-flow";
export type { OnboardingFlowProps, BookSeed } from "./onboarding-flow";
