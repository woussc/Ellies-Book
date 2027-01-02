"use client";

import "./nodes.css";
import { STAGE_LABELS } from "../money-types.mjs";
import type { BookNode } from "../node-model.mjs";
import { isCompact } from "./node-data";
import type { ComingUpData, FormatMoney, MoneyLine } from "./node-data";

export interface ComingUpNodeProps { node: BookNode; data: ComingUpData; formatMoney: FormatMoney }

// How many rows each size has room for: Still to pay first, then the muted planned list.
const ROOM: Record<string, number> = { s2x2: 3, m4x2: 3, l4x4: 9, strip: 0 };

function Lines({ lines, formatMoney, muted }: { lines: MoneyLine[]; formatMoney: FormatMoney; muted?: boolean }) {
  return (
    <ul className="tcn-lines" data-muted={muted ? "true" : undefined}>
      {lines.map((line) => (
        <li key={line.id}>
          <span className="tcn-line-label">{line.label}{line.dueLabel ? <span className="tcn-line-due"> · {line.dueLabel}</span> : null}</span>
          <span className="tcn-line-amount">{formatMoney(line.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

export function ComingUpNode({ node, data, formatMoney }: ComingUpNodeProps) {
  const total = data.stillToPay.reduce((sum, line) => sum + line.amount, 0);
  const title = STAGE_LABELS.committed;

  if (isCompact(node.size) || node.size === "strip") {
    return (
      <div className="tcn-node tcn-coming" data-size-row={node.size === "strip" ? "true" : undefined}>
        <span className="tcn-node-label">{title}</span>
        <span className="tcn-node-value">{formatMoney(total)}</span>
      </div>
    );
  }

  const room = ROOM[node.size] ?? 3;
  const due = data.stillToPay.slice(0, room);
  const planned = data.planned.slice(0, Math.max(1, room - due.length));
  return (
    <div className="tcn-node tcn-coming">
      <div className="tcn-node-head">
        <span className="tcn-node-label">{title}</span>
        <span className="tcn-node-value">{formatMoney(total)}</span>
      </div>
      {due.length ? <Lines lines={due} formatMoney={formatMoney} /> : <p className="tcn-empty">Nothing waiting to be paid.</p>}
      {planned.length ? (
        <>
          <span className="tcn-node-label tcn-subhead">{STAGE_LABELS.planned}</span>
          <Lines lines={planned} formatMoney={formatMoney} muted />
        </>
      ) : null}
    </div>
  );
}
