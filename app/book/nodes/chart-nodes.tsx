"use client";

import "./nodes.css";
import { NODE_KIND_TITLES } from "../node-model.mjs";
import type { BookNode } from "../node-model.mjs";
import type { ChartBreakdownData, ChartPaceData, ChartTrendData, FormatMoney } from "./node-data";

interface ChartProps<T> { node: BookNode; data: T; formatMoney: FormatMoney }

export function ChartTrendNode({ node, data, formatMoney }: ChartProps<ChartTrendData>) {
  const { points } = data;
  const top = Math.max(1, ...points.map((point) => point.paid));
  const width = 100;
  const height = 40;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const coords = points.map((point, index) => `${(index * step).toFixed(1)},${(height - (point.paid / top) * (height - 4) - 2).toFixed(1)}`);
  const last = points.at(-1);
  return (
    <div className="tcn-node tcn-chart">
      <div className="tcn-node-head">
        <span className="tcn-node-label">{NODE_KIND_TITLES.chart_trend}</span>
        {last ? <span className="tcn-node-sub">{last.label}: {formatMoney(last.paid)}</span> : null}
      </div>
      {node.size === "strip" || points.length === 0 ? (
        points.length === 0 ? <p className="tcn-empty">No paid spends yet.</p> : null
      ) : (
        <svg className="tcn-trend" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img"
          aria-label={`Paid per period: ${points.map((point) => `${point.label} ${formatMoney(point.paid)}`).join(", ")}`}>
          <polyline points={coords.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}

export function ChartBreakdownNode({ node, data, formatMoney }: ChartProps<ChartBreakdownData>) {
  const total = data.slices.reduce((sum, slice) => sum + slice.paid, 0);
  const shown = [...data.slices].sort((a, b) => b.paid - a.paid).slice(0, node.size === "s2x2" ? 3 : node.size === "m4x2" ? 4 : 8);
  return (
    <div className="tcn-node tcn-chart">
      <span className="tcn-node-label">{NODE_KIND_TITLES.chart_breakdown}</span>
      {total > 0 ? (
        <ul className="tcn-lines tcn-breakdown">
          {shown.map((slice) => (
            <li key={slice.id}>
              <span className="tcn-line-label">{slice.name}</span>
              <span className="tcn-line-amount">{formatMoney(slice.paid)} · {Math.round((slice.paid / total) * 100)}%</span>
              <span className="tcn-bar" aria-hidden="true"><span style={{ width: `${(slice.paid / total) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      ) : <p className="tcn-empty">No paid spends yet.</p>}
    </div>
  );
}

export function ChartPaceNode({ node, data, formatMoney }: ChartProps<ChartPaceData>) {
  const { budget, paid } = data;
  const elapsed = Math.min(1, Math.max(0, data.elapsed));
  const used = budget && budget > 0 ? paid / budget : 0;
  const over = budget !== null && paid > budget;
  const ahead = !over && budget !== null && used > elapsed + 0.05;
  const status = budget === null ? "No budget set" : over ? "Over budget" : ahead ? "Ahead of pace" : "On pace";
  const glyph = over || ahead ? "▲" : "●";
  return (
    <div className="tcn-node tcn-chart tcn-pace" data-over={over ? "true" : undefined}>
      <span className="tcn-node-label">{NODE_KIND_TITLES.chart_pace}</span>
      <span className="tcn-pace-status"><span aria-hidden="true">{glyph} </span>{status}</span>
      {node.size === "strip" || budget === null ? null : (
        <div className="tcn-pace-track" role="img" aria-label={`Spent ${Math.round(used * 100)} percent of budget, ${Math.round(elapsed * 100)} percent of the month gone`}>
          <span className="tcn-pace-spent" style={{ width: `${Math.min(1, used) * 100}%` }} />
          <span className="tcn-pace-time" style={{ left: `${elapsed * 100}%` }} />
        </div>
      )}
      {budget !== null && node.size !== "strip" ? <span className="tcn-node-sub">{formatMoney(paid)} of {formatMoney(budget)}</span> : null}
    </div>
  );
}
