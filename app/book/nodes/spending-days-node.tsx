"use client";

import "./nodes.css";
import { NODE_KIND_TITLES } from "../node-model.mjs";
import type { BookNode } from "../node-model.mjs";
import type { FormatMoney, SpendingDaysData } from "./node-data";

export interface SpendingDaysNodeProps { node: BookNode; data: SpendingDaysData; formatMoney: FormatMoney }

export function SpendingDaysNode({ node, data, formatMoney }: SpendingDaysNodeProps) {
  const busy = data.days.filter((day) => day.paid > 0);
  const top = Math.max(0, ...data.days.map((day) => day.paid));
  const days = node.size === "s2x2" ? data.days.slice(-7) : data.days;
  const summary = `${busy.length} of ${data.days.length} days with spending`;
  return (
    <div className="tcn-node tcn-days">
      <div className="tcn-node-head">
        <span className="tcn-node-label">{NODE_KIND_TITLES.spending_days}</span>
        <span className="tcn-node-sub">{summary}</span>
      </div>
      {node.size === "strip" ? null : (
        <ol className="tcn-days-bars" aria-label="Paid per day">
          {days.map((day) => (
            <li key={day.date} title={`${day.label}: ${formatMoney(day.paid)}`}>
              <span className="tcn-days-bar" style={{ height: `${top > 0 ? Math.max(day.paid > 0 ? 8 : 2, (day.paid / top) * 100) : 2}%` }} />
              <span className="tcn-visually-hidden">{day.label}: {formatMoney(day.paid)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
