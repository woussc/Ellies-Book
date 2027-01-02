"use client";

import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { NODE_SIZES, isWidgetable, sizeLabel } from "./node-model.mjs";
import type { BookNode, NodeSize } from "./node-model.mjs";

export interface NodeSizesMenuProps {
  node: BookNode;
  name: string;
  viewRows: number;
  onPick: (size: NodeSize) => void;
  onClose: () => void;
  // Shown outside Arrange mode so a long-press can lead on to moving nodes.
  onArrange?: () => void;
  // Takes the node off Today. The book's money is untouched; only the card goes.
  onRemove?: () => void;
}

// The keyboard and VoiceOver route to the same result as dragging a corner.
export function NodeSizesMenu({ node, name, viewRows, onPick, onClose, onArrange, onRemove }: NodeSizesMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]');
    const checked = items ? Array.from(items).find((item) => item.getAttribute("aria-checked") === "true") : undefined;
    (checked ?? items?.[0])?.focus();
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "Tab") {
      onClose();
      return;
    }
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (at + 1) % items.length;
    else if (event.key === "ArrowUp") next = (at - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next < 0) return;
    event.preventDefault();
    items[next]?.focus();
  };

  return (
    <>
      <div className="tcn-menu-backdrop" aria-hidden="true" onClick={onClose} />
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        aria-label={`Sizes for ${name}`}
        className="tcn-menu"
        onKeyDown={onKeyDown}
      >
        <div className="tcn-menu-title">Sizes · {name}</div>
        {NODE_SIZES[node.kind].map((size) => {
          const checked = size === node.size;
          return (
            <button
              key={size}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              className="tcn-menu-item"
              onClick={() => onPick(size)}
            >
              <span className="tcn-menu-size">{sizeLabel(size, viewRows)}</span>
              <span className="tcn-menu-note">{isWidgetable(size) ? "Widgetable" : "In app only"}</span>
              <span className="tcn-menu-check" aria-hidden="true">{checked ? "✓" : ""}</span>
            </button>
          );
        })}
        {onArrange ? (
          <button type="button" role="menuitem" tabIndex={-1} className="tcn-menu-item tcn-menu-arrange" onClick={onArrange}>
            Arrange nodes
          </button>
        ) : null}
        {onRemove ? (
          <button type="button" role="menuitem" tabIndex={-1} className="tcn-menu-item tcn-menu-remove" onClick={onRemove}>
            Remove from Today
          </button>
        ) : null}
      </div>
    </>
  );
}
