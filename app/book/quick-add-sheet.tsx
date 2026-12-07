"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { money, type Budget } from "./model.mjs";
import {
  keypadAmount,
  keypadDisplay,
  keypadPush,
  quickAddCanSave,
  quickAddSaveLabel,
  quickAddSelection,
} from "./quick-add-model.mjs";
import "./quick-add.css";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "backspace"] as const;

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

export type QuickAddInput = { amount: number; label: string; categoryId: string };

export default function QuickAddSheet({
  budget,
  presetCategoryId,
  onSave,
  onClose,
  onPlan,
}: {
  budget: Budget;
  presetCategoryId?: string | null;
  onSave: (input: QuickAddInput) => string | null;
  onClose: () => void;
  onPlan: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const amountRef = useRef<HTMLParagraphElement>(null);
  const selection = quickAddSelection(budget, presetCategoryId);
  const [raw, setRaw] = useState("");
  const [label, setLabel] = useState("");
  const [categoryId, setCategoryId] = useState(selection.selectedId);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(0);
  const gesture = useRef<{ y: number } | null>(null);
  const actions = useRef<{ push: (key: string) => void; save: () => void; close: () => void }>({
    push() {},
    save() {},
    close() {},
  });
  const amount = keypadAmount(raw);
  const category = budget.categories.find((item) => item.id === categoryId) ?? selection.chips[0];
  const canSave = quickAddCanSave(amount) && !!category;
  const saveLabel = quickAddSaveLabel(amount, category?.name ?? "");

  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onClick = (event: MouseEvent) => {
      if (event.target === el) actions.current.close();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.key === "Enter" && !event.isComposing && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        actions.current.save();
        return;
      }
      if (typing) return;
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
    el?.addEventListener("click", onClick);
    el?.addEventListener("keydown", onKey);
    el?.showModal();
    amountRef.current?.focus();
    return () => {
      el?.removeEventListener("click", onClick);
      el?.removeEventListener("keydown", onKey);
      if (el?.open) el.close();
      previous?.focus({ preventScroll: true });
    };
  }, []);

  function push(key: string) {
    setRaw((current) => keypadPush(current, key));
    setError("");
  }

  function save() {
    if (!canSave || !category) return;
    const message = onSave({ amount, label, categoryId: category.id });
    if (message) setError(message);
  }

  useEffect(() => {
    actions.current = { push, save, close: onClose };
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
    gesture.current = { y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onHandleMove(event: PointerEvent<HTMLButtonElement>) {
    if (!gesture.current) return;
    setDrag(Math.max(0, event.clientY - gesture.current.y));
  }
  function onHandleUp() {
    if (!gesture.current) return;
    gesture.current = null;
    if (drag > 96) onClose();
    else setDrag(0);
  }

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
        />
        <div className="quick-add-toolbar">
          <h2 id="quick-add-title">Add a spend</h2>
          <button type="button" className="icon-button quick-add-close" aria-label="Close add a spend" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        {!budget.categories.length ? (
          <div className="quick-add-empty">
            <p>Add a category before logging a spend.</p>
            <button type="button" className="primary" onClick={onPlan}>Add a category</button>
          </div>
        ) : (
          <>
            <p className="quick-add-amount" tabIndex={-1} ref={amountRef} aria-live="polite" aria-atomic="true">
              <span className="sr-only">Amount {keypadDisplay(raw)} dollars</span>
              <span className="quick-add-amount-currency" aria-hidden="true">$</span>
              <span className="quick-add-amount-value" aria-hidden="true">{keypadDisplay(raw)}</span>
              <span className="quick-add-caret" aria-hidden="true" />
            </p>
            <label className="quick-add-for">
              <span>What’s it for? <span className="quick-add-optional">Optional</span></span>
              <input
                value={label}
                maxLength={100}
                autoComplete="off"
                enterKeyHint="done"
                placeholder={category?.name ?? "Category name"}
                onChange={(event) => setLabel(event.target.value)}
              />
            </label>
            <div className="quick-add-chips" role="group" aria-label="Category">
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
      </div>
    </dialog>
  );
}

export function QuickAddSnackbar({
  left,
  budgetSet,
  onUndo,
}: {
  left: number;
  budgetSet: boolean;
  onUndo: () => void;
}) {
  return (
    <div className="quick-add-snackbar" role="status">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
      <p>{budgetSet ? <>Left to spend <strong className="money">{money(left)}</strong></> : "Saved as paid"}</p>
      <button type="button" className="quick-add-undo" onClick={onUndo}>Undo</button>
    </div>
  );
}
