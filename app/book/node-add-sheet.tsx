"use client";

import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { NODE_KIND_LIST, NODE_KIND_TITLES, createNode, newNodeId, sizeLabel, DEFAULT_NODE_SIZE } from "./node-model.mjs";
import type { BookNode, NodeKind } from "./node-model.mjs";

export interface NodeAddSheetProps {
  nodes: readonly BookNode[];
  categories: readonly { id: string; name: string }[];
  onAdd: (node: BookNode) => void;
  onClose: () => void;
}

interface Choice { key: string; label: string; kind: NodeKind; config: Record<string, unknown> }

// What can still be added. Each kind appears once on Today, and each category once.
export function addableChoices(nodes: readonly BookNode[], categories: readonly { id: string; name: string }[]): Choice[] {
  const shown = new Set(nodes.map((node) => node.kind));
  const shownCategories = new Set(nodes.filter((node) => node.kind === "category").map((node) => node.config.categoryId));
  const kinds = NODE_KIND_LIST.filter((kind) => kind !== "category" && !shown.has(kind))
    .map((kind): Choice => ({ key: kind, label: NODE_KIND_TITLES[kind], kind, config: {} }));
  const perCategory = categories.filter((category) => !shownCategories.has(category.id))
    .map((category): Choice => ({ key: `category:${category.id}`, label: `Category · ${category.name}`, kind: "category", config: { categoryId: category.id } }));
  return [...perCategory, ...kinds];
}

// The "Add node" sheet. Charts and Spending days are offered here, not in the starter set.
export function NodeAddSheet({ nodes, categories, onAdd, onClose }: NodeAddSheetProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const choices = addableChoices(nodes, categories);

  useEffect(() => {
    (ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]') ?? ref.current)?.focus();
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
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (at + 1) % items.length;
    else if (event.key === "ArrowUp") next = (at - 1 + items.length) % items.length;
    if (next < 0) return;
    event.preventDefault();
    items[next]?.focus();
  };

  return (
    <>
      <div className="tcn-menu-backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={ref} role="menu" tabIndex={-1} aria-label="Add a node to Today" className="tcn-menu tcn-add-sheet" onKeyDown={onKeyDown}>
        <div className="tcn-menu-title">Add to Today</div>
        {choices.length === 0 ? <p className="tcn-menu-empty">Everything is already on Today.</p> : null}
        {choices.map((choice) => (
          <button
            key={choice.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="tcn-menu-item"
            onClick={() => onAdd(createNode(choice.kind, { id: newNodeId(), config: choice.config }))}
          >
            <span className="tcn-menu-size">{choice.label}</span>
            <span className="tcn-menu-note">{sizeLabel(DEFAULT_NODE_SIZE[choice.kind])}</span>
          </button>
        ))}
      </div>
    </>
  );
}
