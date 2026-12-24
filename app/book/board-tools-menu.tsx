"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./board-tools-menu.css";

export default function BoardToolsMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="board-tools-menu" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="outline-button board-tools-trigger"
        aria-label="More tools"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">•••</span>
      </button>
      {open && (
        <>
          <button
            type="button"
            className="board-tools-backdrop"
            aria-label="Dismiss more tools"
            onClick={() => setOpen(false)}
          />
          <div
            id={menuId}
            className="board-tools-panel"
            role="menu"
            tabIndex={-1}
            aria-label="More tools"
            onClick={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
                trigger.current?.focus({ preventScroll: true });
              }
            }}
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}
