"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import "./node-today.css";
import { NodeAddSheet } from "./node-add-sheet";
import { NodeGrid } from "./node-grid";
import { addNode } from "./node-layout.mjs";
import type { BookNode } from "./node-model.mjs";
import { nodeLayoutKey, readNodeLayout, writeNodeLayout } from "./node-storage.mjs";
import { bookStorage } from "./book-persistence.mjs";
import { money } from "./model.mjs";
import type { Budget } from "./model.mjs";
import { renderNode } from "./nodes";
import type { NodeData } from "./nodes";

export interface NodeTodayProps {
  budget: Budget;
  data: NodeData;
  onAddSpend: () => void;
  // Left to spend: the dated breakdown stream for every category.
  onOpenBreakdown: () => void;
  // A category node: the same stream, filtered to that category.
  onOpenCategory: (categoryId: string) => void;
  onOpenInbox: () => void;
  onOpenEntries: () => void;
  heading?: ReactNode;
  askYourAi?: ReactNode;
  extras?: ReactNode;
}

// Today in Cards view: the node grid, saved beside the book. The nodes only show figures the
// book already has. Moving, resizing, adding or removing one never touches an entry or a total.
export default function NodeToday({
  budget, data, onAddSpend, onOpenBreakdown, onOpenCategory, onOpenInbox, onOpenEntries, heading, askYourAi, extras,
}: NodeTodayProps) {
  const [nodes, setNodes] = useState<BookNode[]>(() => readNodeLayout(bookStorage, budget));
  const [arrange, setArrange] = useState(false);
  const [adding, setAdding] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  // A book that never saved a layout keeps the one it was shown, so the node ids stay the same.
  useEffect(() => {
    let missing = false;
    try {
      missing = bookStorage.getItem(nodeLayoutKey(budget.id)) === null;
    } catch {
      /* Storage can be blocked. The layout then lasts until the page closes. */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reports a browser write that failed
    if (missing && !writeNodeLayout(bookStorage, budget.id, nodes)) setUnsaved(true);
    // Only the first layout is saved here. Later changes are saved by `change`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budget.id]);

  const change = useCallback((next: BookNode[]) => {
    setNodes(next);
    setUnsaved(!writeNodeLayout(bookStorage, budget.id, next));
  }, [budget.id]);

  const formatMoney = useCallback((amount: number) => money(amount, budget.bookCurrency), [budget.bookCurrency]);
  const categoryNames = useMemo(() => new Map(budget.categories.map((category) => [category.id, category.name])), [budget.categories]);
  const titleFor = useCallback((node: BookNode) => {
    if (node.kind !== "category") return undefined;
    const id = node.config.categoryId;
    return typeof id === "string" ? categoryNames.get(id) : undefined;
  }, [categoryNames]);

  const extrasBlock = askYourAi || extras ? <div className="tc-extras">{askYourAi}{extras}</div> : null;

  return (
    <section className="tc-today tcn-today" data-view="cards">
      {heading}
      <NodeGrid
        nodes={nodes}
        onChange={change}
        arrange={arrange}
        onArrangeChange={setArrange}
        titleFor={titleFor}
        onAddNode={() => setAdding(true)}
        renderNode={(node) => renderNode({
          node, data, formatMoney, onAddSpend, onOpenBreakdown, onOpenCategory, onOpenInbox,
        })}
      />
      {unsaved ? (
        <p className="tcn-today-note" role="status">This layout is not saved on this device. It lasts until you close the page.</p>
      ) : null}
      {arrange ? null : (
        <div className="tcn-today-links">
          <button type="button" className="tcn-toolbar-button" onClick={() => setArrange(true)}>Arrange</button>
          <button type="button" className="tcn-toolbar-button" onClick={onOpenEntries}>All entries</button>
        </div>
      )}
      {extrasBlock}
      {adding ? (
        <NodeAddSheet
          nodes={nodes}
          categories={budget.categories}
          onClose={() => setAdding(false)}
          onAdd={(node) => {
            change(addNode(nodes, node));
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}
