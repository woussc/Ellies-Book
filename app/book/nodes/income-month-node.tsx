"use client";

import "./nodes.css";
import { STAGE_LABELS } from "../money-types.mjs";
import type { BookNode } from "../node-model.mjs";
import { isCompact } from "./node-data";
import type { FormatMoney, IncomeMonthData } from "./node-data";

export interface IncomeMonthNodeProps { node: BookNode; data: IncomeMonthData; formatMoney: FormatMoney }

export function IncomeMonthNode({ node, data, formatMoney }: IncomeMonthNodeProps) {
  const received = STAGE_LABELS.received;
  const expected = STAGE_LABELS.expected;
  if (isCompact(node.size)) {
    return (
      <div className="tcn-node tcn-income">
        <span className="tcn-node-label">{received}</span>
        <span className="tcn-node-value">{formatMoney(data.received)}</span>
      </div>
    );
  }
  const ratio = data.expected > 0 ? Math.min(1, data.received / data.expected) : 0;
  return (
    <div className="tcn-node tcn-income">
      <span className="tcn-node-label">Income this month</span>
      <div className="tcn-pair">
        <span><span className="tcn-node-label">{received}</span><span className="tcn-node-value">{formatMoney(data.received)}</span></span>
        <span><span className="tcn-node-label">{expected}</span><span className="tcn-node-value tcn-muted">{formatMoney(data.expected)}</span></span>
      </div>
      {node.size === "strip" ? null : (
        <div className="tcn-bar" role="img" aria-label={`${received} ${formatMoney(data.received)} of ${expected} ${formatMoney(data.expected)}`}>
          <span style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
    </div>
  );
}
