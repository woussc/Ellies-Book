"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { NODE_KIND_TITLES, sizeFootprint, sizeLabel } from "./node-model.mjs";
import type { BookNode } from "./node-model.mjs";

// Matches the 120 ms fade in node-grid.css that replaces the spring for reduced motion.
export const REDUCED_MOTION_FADE_MS = 120;

export interface NodeCardProps {
  node: BookNode;
  viewRows: number;
  arrange: boolean;
  selected: boolean;
  moving: boolean;
  resizing: boolean;
  title?: string;
  children?: ReactNode;
  onCardPointerDown?: (event: ReactPointerEvent<HTMLElement>, node: BookNode) => void;
  onHandlePointerDown?: (event: ReactPointerEvent<HTMLElement>, node: BookNode) => void;
  onOpenSizes?: (node: BookNode) => void;
}

export function nodeAccessibleName(node: BookNode, viewRows: number, title?: string) {
  const name = title ?? NODE_KIND_TITLES[node.kind];
  return `${name}, ${sizeLabel(node.size, viewRows)}${node.widgetable ? ", widgetable" : ""}`;
}

function WidgetGlyph() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false">
      <rect x="0.5" y="0.5" width="4.5" height="4.5" rx="1.2" fill="currentColor" />
      <rect x="7" y="0.5" width="4.5" height="4.5" rx="1.2" fill="currentColor" />
      <rect x="0.5" y="7" width="4.5" height="4.5" rx="1.2" fill="currentColor" />
      <rect x="7" y="7" width="4.5" height="4.5" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export function NodeCard({
  node, viewRows, arrange, selected, moving, resizing, title, children,
  onCardPointerDown, onHandlePointerDown, onOpenSizes,
}: NodeCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mounted = useRef(false);
  const { w, h } = sizeFootprint(node.size, viewRows);

  // Reduced motion: the spring is off, so a moved or resized node fades in over 120 ms.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: REDUCED_MOTION_FADE_MS, easing: "linear" });
  }, [node.col, node.row, node.size]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!arrange || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpenSizes?.(node);
    }
  };

  const style = { "--tcn-col": node.col, "--tcn-row": node.row, "--tcn-w": w, "--tcn-h": h } as CSSProperties;

  return (
    <div
      ref={ref}
      className="tcn-card"
      style={style}
      data-node-id={node.id}
      data-kind={node.kind}
      data-size={node.size}
      data-widgetable={node.widgetable ? "true" : "false"}
      data-arrange={arrange ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      data-moving={moving ? "true" : undefined}
      data-resizing={resizing ? "true" : undefined}
      role={arrange ? "group" : undefined}
      aria-label={arrange ? nodeAccessibleName(node, viewRows, title) : undefined}
      aria-roledescription={arrange ? "arrangeable node" : undefined}
      tabIndex={arrange ? 0 : undefined}
      onPointerDown={(event) => onCardPointerDown?.(event, node)}
      onKeyDown={onKeyDown}
    >
      <div className="tcn-content">{children}</div>
      {arrange ? (
        <>
          <div className="tcn-tags" aria-hidden="true">
            <span className="tcn-size-label">{sizeLabel(node.size, viewRows)}</span>
            {node.widgetable ? (
              <span className="tcn-widgetable"><WidgetGlyph />Widgetable</span>
            ) : null}
          </div>
          <span
            className="tcn-handle"
            data-resize-handle=""
            aria-hidden="true"
            onPointerDown={(event) => onHandlePointerDown?.(event, node)}
          />
        </>
      ) : null}
    </div>
  );
}

// A hero amount in Montreux Grotesk. Over budget it uses --tc-status-over-fg and
// says "Over by" in words, so colour is never the only signal. Pass the amount
// without its sign: a negative Left to spend shows its absolute value.
export function NodeHeroAmount({ value, over = false }: { value: string; over?: boolean }) {
  return (
    <span className="tcn-hero-amount" data-over={over ? "true" : undefined}>
      {over ? <span className="tcn-over-label">Over by </span> : null}
      <span className="tcn-hero-value">{value}</span>
    </span>
  );
}
