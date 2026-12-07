"use client";

import { useEffect, useRef, type ReactNode, type Ref } from "react";
import "./bottom-message.css";

export type BottomMessage = {
  id: string;
  text: string;
  tone?: "neutral" | "success" | "error" | "info";
  icon?: ReactNode;
  action?: { label: string; onClick: () => void };
  dismissLabel?: string;
  onDismiss?: () => void;
};

/**
 * One bottom slot. The region stays mounted so a later message is announced
 * once, and only the newest message is shown. Holding the slot (pointer,
 * touch, or focus) is reported so callers can pause their timers.
 */
export function BottomMessages({
  messages,
  onHoldChange,
  rootRef,
}: {
  messages: BottomMessage[];
  onHoldChange?: (held: boolean) => void;
  rootRef?: Ref<HTMLDivElement>;
}) {
  const hold = useRef({ hover: false, focus: false, touch: false });

  function publish() {
    const next = hold.current.hover || hold.current.focus || hold.current.touch;
    onHoldChange?.(next);
  }

  useEffect(() => {
    if (messages.length) return;
    hold.current = { hover: false, focus: false, touch: false };
    onHoldChange?.(false);
  }, [messages.length, onHoldChange]);

  const message = messages.at(-1);
  const tone = message?.tone ?? "neutral";
  const toast = tone === "success" || tone === "error" || tone === "info";
  return (
    <div
      className="bottom-messages"
      ref={rootRef}
      aria-live="polite"
      aria-atomic="true"
      onPointerEnter={() => { hold.current.hover = true; publish(); }}
      onPointerLeave={() => { hold.current.hover = false; hold.current.touch = false; publish(); }}
      onPointerDown={() => { hold.current.touch = true; publish(); }}
      onPointerUp={() => { hold.current.touch = false; publish(); }}
      onPointerCancel={() => { hold.current.touch = false; publish(); }}
      onFocus={() => { hold.current.focus = true; publish(); }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          hold.current.focus = false;
          publish();
        }
      }}
    >
      {message && (
          <div
            key={message.id}
            data-message-id={message.id}
            className={`bottom-message bottom-message-${tone}${toast ? ` toast toast-${tone}` : ""}`}
          >
            {message.icon}
            <p>{message.text}</p>
            {message.action && (
              <button type="button" className="undo-action" onClick={message.action.onClick}>{message.action.label}</button>
            )}
            {message.onDismiss && (
              <button type="button" className="icon-button" aria-label={message.dismissLabel ?? "Dismiss"} onClick={message.onDismiss}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
              </button>
            )}
          </div>
      )}
    </div>
  );
}
