"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Budget, Expense, IncomeEntry } from "./model.mjs";
import {
  keypadAmount,
  keypadDisplay,
  keypadPush,
  QUICK_ADD_UNDO_MS,
  quickAddBalance,
  quickAddCanSave,
  quickAddCurrencyMark,
  quickAddDatePlan,
  quickAddSaveLabel,
  quickAddSelection,
} from "./quick-add-model.mjs";
import { SignalIcon, SignalStage } from "./signal-display";
import "./quick-add.css";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "backspace"] as const;
const STAGES = ["planned", "committed", "paid"] as const;
const INCOME_STAGES = [
  { status: "expected", label: "Expected", icon: "committed", tone: "planned" },
  { status: "received", label: "Received", icon: "confirmed", tone: "paid" },
] as const;

function keyLabel(key: string) {
  if (key === "backspace") return "Delete last digit";
  if (key === ".") return "Decimal point";
  return key;
}

function BackspaceGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-6-7 6-7Z" />
      <path d="m11 10 5 5m0-5-5 5" />
    </svg>
  );
}

export type QuickAddInput = { amount: number; label: string; categoryId: string; status: Expense["status"] };

export default function QuickAddSheet({
  budget,
  presetCategoryId,
  onSave,
  onSaveIncome,
  onCapture,
  onClose,
  onPlan,
}: {
  budget: Budget;
  presetCategoryId?: string | null;
  onSave: (input: QuickAddInput) => string | null;
  onSaveIncome: (amount: number, label: string, status: IncomeEntry["status"]) => string | null;
  onCapture: (source: "receipt" | "statement" | "paste", file?: File) => void;
  onClose: () => void;
  onPlan: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLParagraphElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const receiptInput = useRef<HTMLInputElement>(null);
  const selection = quickAddSelection(budget, presetCategoryId);
  const datePlan = quickAddDatePlan(budget);
  const [raw, setRaw] = useState("");
  const [mode, setMode] = useState<"Spend" | "Income">("Spend");
  const [label, setLabel] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [categoryId, setCategoryId] = useState(selection.selectedId);
  const [status, setStatus] = useState<Expense["status"]>("paid");
  const [incomeStatus, setIncomeStatus] = useState<IncomeEntry["status"]>("received");
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(0);
  const gesture = useRef<{ y: number; distance: number } | null>(null);
  const dragged = useRef(0);
  const actions = useRef<{ push: (key: string) => void; save: () => void; close: () => void; canSave: () => boolean }>({
    push() {},
    save() {},
    close() {},
    canSave: () => false,
  });
  const amount = keypadAmount(raw);
  const display = keypadDisplay(raw);
  const mark = quickAddCurrencyMark();
  const category = budget.categories.find((item) => item.id === categoryId) ?? selection.chips[0];
  const income = mode === "Income";
  const canSave = quickAddCanSave(amount) && (income || !!category);
  const saveLabel = income ? "Save income" : quickAddSaveLabel(amount, category?.name ?? "");

  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onClick = (event: MouseEvent) => {
      if (event.target === el) actions.current.close();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target;
      const note = target instanceof HTMLInputElement && target.classList.contains("quick-add-note-input");
      if (event.key === "Enter" && !event.isComposing && note) {
        event.preventDefault();
        if (actions.current.canSave()) actions.current.save();
        else target.blur();
        return;
      }
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === "Backspace") {
        event.preventDefault();
        actions.current.push("backspace");
      } else if (event.key === "." || event.key === ",") {
        event.preventDefault();
        actions.current.push(".");
      } else if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        actions.current.push(event.key);
      }
    };
    const viewport = window.visualViewport;
    const syncKeyboard = () => {
      if (!viewport) return;
      const obscured = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      el?.style.setProperty("--quick-add-keyboard", `${Math.round(obscured)}px`);
    };
    el?.addEventListener("click", onClick);
    el?.addEventListener("keydown", onKey);
    viewport?.addEventListener("resize", syncKeyboard);
    viewport?.addEventListener("scroll", syncKeyboard);
    el?.showModal();
    amountRef.current?.focus();
    chipsRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
    const header = toolbarRef.current;
    const down = (event: globalThis.PointerEvent) => {
      if (event.button !== 0 || (event.target as Element).closest("button")) return;
      gesture.current = { y: event.clientY, distance: 0 };
      header?.setPointerCapture(event.pointerId);
    };
    const move = (event: globalThis.PointerEvent) => {
      if (!gesture.current || event.currentTarget !== header) return;
      const distance = Math.max(0, event.clientY - gesture.current.y);
      gesture.current.distance = distance;
      setDrag(distance);
    };
    const up = () => {
      if (!gesture.current) return;
      const distance = gesture.current.distance;
      gesture.current = null;
      if (distance > 96) actions.current.close();
      else setDrag(0);
    };
    header?.addEventListener("pointerdown", down);
    header?.addEventListener("pointermove", move);
    header?.addEventListener("pointerup", up);
    header?.addEventListener("pointercancel", up);
    return () => {
      el?.removeEventListener("click", onClick);
      el?.removeEventListener("keydown", onKey);
      viewport?.removeEventListener("resize", syncKeyboard);
      viewport?.removeEventListener("scroll", syncKeyboard);
      header?.removeEventListener("pointerdown", down);
      header?.removeEventListener("pointermove", move);
      header?.removeEventListener("pointerup", up);
      header?.removeEventListener("pointercancel", up);
      if (el?.open) el.close();
      previous?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (noteOpen) noteRef.current?.focus();
  }, [noteOpen]);

  function push(key: string) {
    setRaw((current) => keypadPush(current, key));
    setError("");
  }

  function save() {
    if (!canSave) return;
    const message = income ? onSaveIncome(amount, label, incomeStatus) : category ? onSave({ amount, label, categoryId: category.id, status }) : null;
    if (message) setError(message);
  }

  useEffect(() => {
    actions.current = { push, save, close: onClose, canSave: () => canSave };
  });

  function onChipKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = selection.chips.findIndex((chip) => chip.id === category?.id);
    const next = selection.chips[(index + (event.key === "ArrowRight" ? 1 : -1) + selection.chips.length) % selection.chips.length];
    if (!next) return;
    setCategoryId(next.id);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-category="${next.id}"]`)?.focus();
  }

  function onHandleDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    gesture.current = { y: event.clientY, distance: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onHandleMove(event: PointerEvent<HTMLButtonElement>) {
    if (!gesture.current) return;
    const distance = Math.max(0, event.clientY - gesture.current.y);
    gesture.current.distance = distance;
    setDrag(distance);
  }
  function onHandleUp() {
    if (!gesture.current) return;
    const distance = gesture.current.distance;
    dragged.current = distance;
    gesture.current = null;
    if (distance > 96) onClose();
    else setDrag(0);
  }
  function onHandleClick() {
    if (dragged.current > 8) {
      dragged.current = 0;
      return;
    }
    onClose();
  }

  const amountStyle = { "--chars": display.length + mark.length + 1 } as CSSProperties;

  return (
    <dialog
      ref={dialog}
      className="quick-add-dialog"
      aria-labelledby="quick-add-title"
      style={drag ? { transform: `translateY(${drag}px)` } : undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="quick-add-sheet">
        <button
          type="button"
          className="quick-add-handle"
          aria-label="Drag down to close"
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          onClick={onHandleClick}
        />
        <div className="quick-add-toolbar" ref={toolbarRef}>
          <h2 id="quick-add-title">{income ? "Add income" : "Add a spend"}</h2>
          <button type="button" className="icon-button quick-add-close" aria-label={income ? "Close add income" : "Close add a spend"} onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        <div className="workspace-segments" role="group" aria-label="Record type">
          {(["Spend", "Income"] as const).map(option => <button type="button" key={option} aria-pressed={mode === option} onClick={() => { setMode(option); setError(""); }}>{option}</button>)}
        </div>
        {!income && !budget.categories.length ? (
          <div className="quick-add-empty">
            <p>Add a category before logging a spend.</p>
            <button type="button" className="primary" onClick={onPlan}>Add a category</button>
          </div>
        ) : (
          <>
            <p className="quick-add-amount" tabIndex={-1} ref={amountRef} style={amountStyle} aria-live="polite" aria-atomic="true">
              <span className="sr-only">Amount {display}</span>
              <span className="quick-add-amount-currency" aria-hidden="true">{mark}</span>
              <span className="quick-add-amount-value" aria-hidden="true">{display}</span>
              <span className="quick-add-caret" aria-hidden="true" />
            </p>
            {datePlan.clamped && <p className="quick-add-date">Logs to {datePlan.label}</p>}
            {income && <div className="quick-add-stages quick-add-income-stages" role="group" aria-label="Income stage">
              {INCOME_STAGES.map(stage => (
                <button key={stage.status} type="button" aria-pressed={stage.status === incomeStatus} onClick={() => setIncomeStatus(stage.status)}>
                  <span className={`signal-stage signal-${stage.tone}`}><SignalIcon kind={stage.icon} />{stage.label}</span>
                </button>
              ))}
            </div>}
            {!income && <><div className="quick-add-stages" role="group" aria-label="Stage">
              {STAGES.map(stage => (
                <button key={stage} type="button" aria-pressed={stage === status} onClick={() => setStatus(stage)}>
                  <SignalStage stage={stage} />
                </button>
              ))}
            </div>
            <div className="quick-add-chips-wrap">
              <div className="quick-add-chips" role="group" aria-label="Category" ref={chipsRef}>
                {selection.chips.map((chip) => (
                  <button
                    type="button"
                    key={chip.id}
                    className="quick-add-chip"
                    data-category={chip.id}
                    aria-pressed={chip.id === category?.id}
                    onClick={() => setCategoryId(chip.id)}
                    onKeyDown={onChipKey}
                  >
                    {chip.name}
                  </button>
                ))}
              </div>
            </div></>}
            {noteOpen ? (
              <label className="quick-add-for">
                <span className="sr-only">Note</span>
                <input
                  ref={noteRef}
                  className="quick-add-note-input"
                  value={label}
                  maxLength={100}
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder="Note (optional)"
                  onChange={(event) => setLabel(event.target.value)}
                />
              </label>
            ) : (
              <button type="button" className="quick-add-note" onClick={() => setNoteOpen(true)}>Add note</button>
            )}
            <div className="quick-add-keys" role="group" aria-label="Amount keypad">
              {KEYS.map((key) => (
                <button type="button" key={key} className="quick-add-key" aria-label={keyLabel(key)} onClick={() => push(key)}>
                  {key === "backspace" ? <BackspaceGlyph /> : key}
                </button>
              ))}
            </div>
            {error && <p className="quick-add-error" role="alert">{error}</p>}
            <button type="button" className="primary quick-add-save" aria-disabled={!canSave} onClick={save}>
              {saveLabel}
            </button>
          </>
        )}
        <div className="quick-add-capture" role="group" aria-label="Capture instead">
          <span>Capture instead:</span>
          <input type="file" hidden ref={receiptInput} aria-label="Choose receipt photo" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={event => {
            const file = event.target.files?.[0];
            if (file) onCapture("receipt", file);
            event.target.value = "";
          }}/>
          {(["receipt", "statement", "paste"] as const).map(source => <button key={source} type="button" className="outline-button" onClick={() => source === "receipt" ? receiptInput.current?.click() : onCapture(source)}>{source[0].toUpperCase() + source.slice(1)}</button>)}
        </div>
      </div>
    </dialog>
  );
}

export function QuickAddSnackbar({
  left,
  budgetSet = true,
  text,
  onUndo,
  onExpire,
  focusUndo = false,
}: {
  left?: number;
  budgetSet?: boolean;
  text?: string;
  onUndo: () => void;
  onExpire: () => void;
  focusUndo?: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(QUICK_ADD_UNDO_MS);
  const onExpireRef = useRef(onExpire);
  const undoButton = useRef<HTMLButtonElement>(null);
  const messageId = useId();
  useEffect(() => {
    onExpireRef.current = onExpire;
  });
  useEffect(() => {
    if (paused) return;
    const started = performance.now();
    const id = window.setTimeout(() => onExpireRef.current(), remaining.current);
    return () => {
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
      window.clearTimeout(id);
    };
  }, [paused]);
  useEffect(() => {
    if (focusUndo) undoButton.current?.focus({ preventScroll: true });
  }, [focusUndo]);
  const message = text ?? quickAddBalance(left ?? 0, budgetSet).text;
  return (
    <div
      className="quick-add-snackbar"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
      <p id={messageId}>{message}</p>
      <button ref={undoButton} type="button" className="quick-add-undo" aria-describedby={messageId} onClick={onUndo}>Undo</button>
    </div>
  );
}
