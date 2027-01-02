"use client";

import "./nodes.css";
import { NodeHeroAmount } from "../node-card";
import { NODE_KIND_TITLES } from "../node-model.mjs";
import type { BookNode } from "../node-model.mjs";
import { isCompact } from "./node-data";
import type { FormatMoney, LeftToSpendData } from "./node-data";

export interface LeftToSpendNodeProps {
  node: BookNode;
  data: LeftToSpendData;
  formatMoney: FormatMoney;
  onAddSpend?: () => void;
  onOpenBreakdown?: () => void;
}

export function LeftToSpendNode({ node, data, formatMoney, onAddSpend, onOpenBreakdown }: LeftToSpendNodeProps) {
  const over = data.leftToSpend < 0;
  const amount = formatMoney(Math.abs(data.leftToSpend));
  const compact = isCompact(node.size);
  const detail = data.budget === null ? "No budget set" : `${formatMoney(data.paid)} paid of ${formatMoney(data.budget)}`;

  return (
    <div className="tcn-node tcn-lts" data-over={over ? "true" : undefined}>
      <button type="button" className="tcn-node-main" onClick={onOpenBreakdown} disabled={!onOpenBreakdown}>
        {compact ? null : <span className="tcn-node-label">{NODE_KIND_TITLES.left_to_spend}</span>}
        <NodeHeroAmount value={amount} over={over} />
        {compact ? <span className="tcn-node-label">{over ? "Over" : "Left"}</span> : <span className="tcn-node-sub">{detail}</span>}
        {!compact && data.stillToPay > 0 ? <span className="tcn-node-sub">{formatMoney(data.stillToPay)} still to pay</span> : null}
      </button>
      <button type="button" className="tcn-add" aria-label="Add spend" onClick={onAddSpend} disabled={!onAddSpend}>
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}
