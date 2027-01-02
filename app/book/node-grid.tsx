"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import "./node-grid.css";
import { NodeCard } from "./node-card";
import { NodeSizesMenu } from "./node-sizes-menu";
import { layoutRows, moveNode, removeNode, resizeNode, snapCell, snapSize } from "./node-layout.mjs";
import { FULL_ROWS, GRID_COLUMNS, NODE_KIND_TITLES, sizeFootprint, sizeLabel } from "./node-model.mjs";
import type { BookNode, NodeSize } from "./node-model.mjs";
import { HOLD_GESTURE_MS } from "./today-view-switcher";

export const NODE_GRID_GAP = 12;
// A press that drifts further than this is a scroll or a swipe, not a hold.
const HOLD_SLOP_PX = 8;

export interface NodeGridProps {
  nodes: BookNode[];
  onChange: (nodes: BookNode[]) => void;
  renderNode: (node: BookNode) => ReactNode;
  arrange: boolean;
  onArrangeChange: (arrange: boolean) => void;
  // Overrides the default kind title in accessible names, e.g. a category's own name.
  titleFor?: (node: BookNode) => string | undefined;
  onAddNode?: () => void;
  viewRows?: number;
}

type Gesture = { id: string; mode: "move" | "resize" };

function sameLayout(a: BookNode[], b: BookNode[]) {
  if (a.length !== b.length) return false;
  const byId = new Map(a.map((node) => [node.id, node]));
  return b.every((node) => {
    const other = byId.get(node.id);
    return other !== undefined && other.col === node.col && other.row === node.row && other.size === node.size;
  });
}

export function NodeGrid({
  nodes, onChange, renderNode, arrange, onArrangeChange, titleFor, onAddNode, viewRows = FULL_ROWS,
}: NodeGridProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<BookNode[] | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sizesFor, setSizesFor] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const cell = width > 0 ? (width - (GRID_COLUMNS - 1) * NODE_GRID_GAP) / GRID_COLUMNS : 0;
  const pitch = cell + NODE_GRID_GAP;

  const latest = useRef({ nodes, onChange, pitch, viewRows, arrange });
  useEffect(() => {
    latest.current = { nodes, onChange, pitch, viewRows, arrange };
  });
  const endGesture = useRef<(() => void) | null>(null);
  const held = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);

  // ResizeObserver reports the first size before paint, so the grid never shows unmeasured.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => endGesture.current?.(), []);

  const shown = preview ?? nodes;
  const rows = layoutRows(shown, viewRows);
  const nameOf = useCallback((node: BookNode) => titleFor?.(node) ?? NODE_KIND_TITLES[node.kind], [titleFor]);

  const openSizes = useCallback((id: string) => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedId(id);
    setSizesFor(id);
  }, []);

  const closeSizes = useCallback(() => {
    setSizesFor(null);
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) target.focus();
  }, []);

  const pickSize = (node: BookNode, size: NodeSize) => {
    const next = resizeNode(nodes, node.id, size, { viewRows });
    if (next !== nodes && !sameLayout(next, nodes)) {
      onChange(next);
      setAnnouncement(`${nameOf(node)} is now ${sizeLabel(size, viewRows)}`);
    }
    closeSizes();
  };

  const removeFromMenu = (node: BookNode) => {
    onChange(removeNode(nodes, node.id, { viewRows }));
    setAnnouncement(`${nameOf(node)} removed from Today`);
    setSelectedId((current) => (current === node.id ? null : current));
    setSizesFor(null);
    returnFocus.current = null;
  };

  // Arrange mode: a body drag moves the node, a corner drag resizes it. pointermove
  // writes a transform and nothing else. Layout is packed again only when the snapped
  // cell or size changes.
  const beginGesture = (event: ReactPointerEvent<HTMLElement>, node: BookNode, mode: Gesture["mode"]) => {
    const card = event.currentTarget.closest<HTMLElement>("[data-node-id]");
    const { pitch: unit, nodes: base, viewRows: rowsInView } = latest.current;
    if (!card || !(unit > 0)) return;
    endGesture.current?.();
    event.preventDefault();
    try {
      card.setPointerCapture(event.pointerId);
    } catch {
      /* Capture can be refused; window-level pointer events still arrive on most browsers. */
    }
    const { w, h } = sizeFootprint(node.size, rowsInView);
    const startX = node.col * unit;
    const startY = node.row * unit;
    const originX = event.clientX;
    const originY = event.clientY;
    let key = mode === "move" ? `${node.col},${node.row}` : node.size;
    let latestPreview: BookNode[] | null = null;
    setSelectedId(node.id);
    setGesture({ id: node.id, mode });

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== event.pointerId) return;
      const dx = move.clientX - originX;
      const dy = move.clientY - originY;
      if (mode === "move") {
        card.style.transform = `translate3d(${startX + dx}px, ${startY + dy}px, 0) scale(1.03)`;
        const { col, row } = snapCell(startX + dx, startY + dy, unit, w);
        const cellKey = `${col},${row}`;
        if (cellKey === key) return;
        key = cellKey;
        latestPreview = moveNode(base, node.id, col, row, { viewRows: rowsInView });
        setPreview(latestPreview);
        return;
      }
      const size = snapSize(node.kind, w + dx / unit, h + dy / unit, { viewRows: rowsInView });
      if (size === key) return;
      key = size;
      latestPreview = resizeNode(base, node.id, size, { viewRows: rowsInView });
      setPreview(latestPreview);
    };
    const finish = (commit: boolean) => {
      card.removeEventListener("pointermove", onMove);
      card.removeEventListener("pointerup", onUp);
      card.removeEventListener("pointercancel", onCancel);
      if (card.hasPointerCapture?.(event.pointerId)) card.releasePointerCapture(event.pointerId);
      card.style.transform = "";
      endGesture.current = null;
      setPreview(null);
      setGesture(null);
      if (commit && latestPreview && !sameLayout(latestPreview, base)) {
        latest.current.onChange(latestPreview);
        const moved = latestPreview.find((item) => item.id === node.id);
        if (moved) {
          setAnnouncement(mode === "move"
            ? `${nameOf(node)} moved to row ${moved.row + 1}, column ${moved.col + 1}`
            : `${nameOf(node)} is now ${sizeLabel(moved.size, rowsInView)}`);
        }
      }
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId === event.pointerId) finish(true);
    };
    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId === event.pointerId) finish(false);
    };
    card.addEventListener("pointermove", onMove);
    card.addEventListener("pointerup", onUp);
    card.addEventListener("pointercancel", onCancel);
    endGesture.current = () => finish(false);
  };

  // Outside Arrange mode, holding a node opens its Sizes menu.
  const beginHold = (event: ReactPointerEvent<HTMLElement>, node: BookNode) => {
    held.current = false;
    const originX = event.clientX;
    const originY = event.clientY;
    const timer = window.setTimeout(() => {
      stop();
      held.current = true;
      openSizes(node.id);
    }, HOLD_GESTURE_MS);
    const onMove = (move: PointerEvent) => {
      if (Math.hypot(move.clientX - originX, move.clientY - originY) > HOLD_SLOP_PX) stop();
    };
    function stop() {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const onCardPointerDown = (event: ReactPointerEvent<HTMLElement>, node: BookNode) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (arrange) beginGesture(event, node, "move");
    else beginHold(event, node);
  };
  const onHandlePointerDown = (event: ReactPointerEvent<HTMLElement>, node: BookNode) => {
    event.stopPropagation();
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (arrange) beginGesture(event, node, "resize");
  };

  const sizesNode = sizesFor ? shown.find((node) => node.id === sizesFor) : undefined;
  const selected = selectedId ? shown.find((node) => node.id === selectedId) : undefined;
  const stageStyle = {
    "--tcn-cell": `${cell}px`,
    "--tcn-pitch": `${pitch}px`,
    "--tcn-gap": `${NODE_GRID_GAP}px`,
    height: rows > 0 ? `${rows * pitch - NODE_GRID_GAP}px` : 0,
  } as CSSProperties;

  return (
    <section className="tcn-grid" aria-label="Today nodes" data-arrange={arrange ? "true" : undefined}>
      {arrange ? (
        <div className="tcn-toolbar" role="toolbar" aria-label="Arrange nodes">
          <p className="tcn-toolbar-hint">Drag a node to move it. Drag its corner to resize.</p>
          <div className="tcn-toolbar-actions">
            <button
              type="button"
              className="tcn-toolbar-button"
              aria-haspopup="menu"
              disabled={!selected}
              onClick={() => selected && openSizes(selected.id)}
            >
              Sizes
            </button>
            {onAddNode ? (
              <button type="button" className="tcn-toolbar-button" onClick={onAddNode}>Add node</button>
            ) : null}
            <button type="button" className="tcn-toolbar-button tcn-toolbar-done" onClick={() => onArrangeChange(false)}>
              Done
            </button>
          </div>
        </div>
      ) : null}
      {/* Capture phase: a hold that opened the Sizes menu must not also click the node inside. */}
      <div
        ref={stageRef}
        className="tcn-stage"
        data-measured={width > 0 ? "true" : "false"}
        style={stageStyle}
        onClickCapture={(event) => {
          if (!held.current) return;
          held.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        onFocus={(event) => {
          const id = (event.target as HTMLElement).closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
          if (arrange && id) setSelectedId(id);
        }}
        onContextMenu={(event) => {
          const id = (event.target as HTMLElement).closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
          if (!id) return;
          event.preventDefault();
          openSizes(id);
        }}
      >
        {shown.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            viewRows={viewRows}
            arrange={arrange}
            selected={arrange && selectedId === node.id}
            moving={gesture?.id === node.id && gesture.mode === "move"}
            resizing={gesture?.id === node.id && gesture.mode === "resize"}
            title={titleFor?.(node)}
            onCardPointerDown={onCardPointerDown}
            onHandlePointerDown={onHandlePointerDown}
            onOpenSizes={(target) => openSizes(target.id)}
          >
            {renderNode(node)}
          </NodeCard>
        ))}
      </div>
      <div className="tcn-live" role="status" aria-live="polite">{announcement}</div>
      {sizesNode ? (
        <NodeSizesMenu
          node={sizesNode}
          name={nameOf(sizesNode)}
          viewRows={viewRows}
          onPick={(size) => pickSize(sizesNode, size)}
          onRemove={() => removeFromMenu(sizesNode)}
          onClose={closeSizes}
          onArrange={arrange ? undefined : () => {
            setSizesFor(null);
            onArrangeChange(true);
          }}
        />
      ) : null}
    </section>
  );
}
