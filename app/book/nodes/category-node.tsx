"use client";

import "./nodes.css";
import { NodeHeroAmount } from "../node-card";
import { NODE_KIND_TITLES } from "../node-model.mjs";
import type { BookNode } from "../node-model.mjs";
import { isCompact } from "./node-data";
import type { CategoryData, FormatMoney } from "./node-data";

export interface CategoryNodeProps {
  node: BookNode;
  data: CategoryData | undefined;
  formatMoney: FormatMoney;
  // Tap: opens the dated breakdown stream for this category.
  onOpen?: () => void;
}

export function CategoryNode({ node, data, formatMoney, onOpen }: CategoryNodeProps) {
  if (!data) {
    return (
      <div className="tcn-node tcn-category">
        <span className="tcn-node-label">{NODE_KIND_TITLES.category}</span>
        {isCompact(node.size) ? null : <span className="tcn-node-sub">Choose a category</span>}
      </div>
    );
  }
  const left = data.allocated - data.paid - data.stillToPay;
  const over = left < 0;
  const used = data.allocated > 0 ? Math.min(1, (data.paid + data.stillToPay) / data.allocated) : over ? 1 : 0;
  const amount = formatMoney(Math.abs(left));

  const compact = isCompact(node.size);
  const body = compact ? (
    <>
      <span className="tcn-node-label">{data.name}</span>
      <NodeHeroAmount value={amount} over={over} />
    </>
  ) : (
    <>
      <span className="tcn-node-label">{data.name}</span>
      <NodeHeroAmount value={amount} over={over} />
      <span className="tcn-node-sub">{over ? "" : "left · "}{formatMoney(data.paid)} paid of {formatMoney(data.allocated)}</span>
      {node.size === "strip" ? null : (
        <div className="tcn-bar" role="img" aria-label={`${Math.round(used * 100)} percent of ${data.name} used`} data-over={over ? "true" : undefined}>
          <span style={{ width: `${used * 100}%` }} />
        </div>
      )}
    </>
  );
  return (
    <div className="tcn-node tcn-category" data-over={over ? "true" : undefined}>
      {onOpen ? (
        <button
          type="button"
          className="tcn-node-main"
          onClick={onOpen}
          aria-label={`${data.name}, ${over ? "over by" : "left"} ${amount}. Open its entries`}
        >
          {body}
        </button>
      ) : body}
    </div>
  );
}
