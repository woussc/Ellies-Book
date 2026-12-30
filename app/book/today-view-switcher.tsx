"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { TabCheckIcon } from "./tabcheck-icons";
import type { TodayView } from "./tabcheck-today-model.mjs";

const VIEW_OPTIONS: ReadonlyArray<{
  view: TodayView;
  label: string;
  icon: "mode-cards" | "mode-bubbles";
}> = [
  { view: "cards", label: "Cards", icon: "mode-cards" },
  { view: "bubbles", label: "Bubbles", icon: "mode-bubbles" },
];

export interface HoldTodayButtonOptions {
  onTap: () => void;
  onOpenMenu: () => void;
  holdMs?: number;
}

export interface HoldTodayButtonHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => void;
  onClick: (e: ReactMouseEvent<HTMLElement>) => void;
  onContextMenu: (e: ReactMouseEvent<HTMLElement>) => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => void;
}

export function useHoldTodayButton({
  onTap,
  onOpenMenu,
  holdMs = 500,
}: HoldTodayButtonOptions): HoldTodayButtonHandlers {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heldRef = useRef(false);
  const tapRef = useRef(onTap);
  const menuRef = useRef(onOpenMenu);
  useEffect(() => {
    tapRef.current = onTap;
    menuRef.current = onOpenMenu;
  }, [onTap, onOpenMenu]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  return useMemo<HoldTodayButtonHandlers>(
    () => ({
      onPointerDown: (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        clearTimer();
        heldRef.current = false;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* iOS may reject capture; the timer still runs. */
        }
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          heldRef.current = true;
          menuRef.current();
        }, holdMs);
      },
      onPointerUp: () => clearTimer(),
      onPointerCancel: () => clearTimer(),
      onPointerLeave: (e) => {
        // Touch pointers drift; keep the hold timer unless this is a mouse.
        if (e.pointerType === "mouse") clearTimer();
      },
      onClick: (e) => {
        clearTimer();
        if (heldRef.current) {
          heldRef.current = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        tapRef.current();
      },
      onContextMenu: (e) => {
        e.preventDefault();
        clearTimer();
        if (heldRef.current) return; // hold already opened the menu
        heldRef.current = false;
        menuRef.current();
      },
      onKeyDown: (e) => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault();
          clearTimer();
          menuRef.current();
        }
      },
    }),
    [clearTimer, holdMs],
  );
}

export interface TodayViewPopupProps {
  open: boolean;
  currentView: TodayView;
  onSelect: (view: TodayView) => void;
  onClose: () => void;
}

export function TodayViewPopup({ open, currentView, onSelect, onClose }: TodayViewPopupProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    const active = items
      ? Array.from(items).find((el) => el.getAttribute("aria-checked") === "true") ?? items[0]
      : undefined;
    active?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <>
      <div
        data-testid="tc-today-popup-backdrop"
        className="tc-today-popup-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        aria-label="Default Today view"
        className="tc-today-popup"
        onKeyDown={onMenuKeyDown}
      >
        <div className="tc-today-popup-title">
          Default Today view
        </div>
        {VIEW_OPTIONS.map(({ view, label, icon }) => {
          const checked = view === currentView;
          return (
            <button
              key={view}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              className="tc-today-popup-item"
              onClick={() => {
                onSelect(view);
                onClose();
              }}
            >
              <TabCheckIcon name={icon} size={20} />
              <span style={{ flex: 1 }}>{label}</span>
              <span aria-hidden="true" className="tc-today-popup-check">
                {checked ? "✓" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export interface DefaultTodayViewPreferenceProps {
  value: TodayView;
  onChange: (view: TodayView) => void;
}

export function DefaultTodayViewPreference({ value, onChange }: DefaultTodayViewPreferenceProps) {
  const hintId = "tc-default-today-view-hint";
  return (
    <fieldset
      className="tc-default-today-view"
      aria-describedby={hintId}
      style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
    >
      <legend style={{ padding: 0, marginBottom: 8, fontWeight: 600 }}>Default Today view</legend>
      <div
        style={{
          display: "inline-flex",
          gap: 4,
          padding: 4,
          borderRadius: 14,
          background: "rgba(0,0,0,0.06)",
        }}
      >
        {VIEW_OPTIONS.map(({ view, label, icon }) => {
          const checked = view === value;
          return (
            <label
              key={view}
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 10,
                background: checked ? "#fff" : "transparent",
                boxShadow: checked ? "0 1px 3px rgba(0,0,0,0.15)" : "none",
                fontWeight: checked ? 600 : 400,
                cursor: "pointer",
              }}
            >
              <input
                type="radio"
                name="tc-default-today-view"
                value={view}
                checked={checked}
                onChange={() => onChange(view)}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  margin: 0,
                  opacity: 0,
                  cursor: "pointer",
                }}
              />
              <TabCheckIcon name={icon} size={18} />
              <span>{label}</span>
            </label>
          );
        })}
      </div>
      <p id={hintId} style={{ margin: "8px 0 0", fontSize: 13, opacity: 0.65 }}>
        You can also press and hold Today in the bottom bar.
      </p>
    </fieldset>
  );
}
