"use client";

import "./nodes.css";
import { NODE_KIND_TITLES } from "../node-model.mjs";
import type { BookNode } from "../node-model.mjs";
import { isCompact } from "./node-data";
import type { AiInboxData } from "./node-data";

export interface AiInboxNodeProps { node: BookNode; data: AiInboxData; onOpen?: () => void }

export function AiInboxNode({ node, data, onOpen }: AiInboxNodeProps) {
  const count = Math.max(0, Math.floor(data.pending));
  const summary = count === 0 ? "Nothing waiting for you" : `${count} ${count === 1 ? "proposal" : "proposals"} waiting for you`;
  return (
    <div className="tcn-node tcn-inbox" data-pending={count > 0 ? "true" : undefined}>
      <button type="button" className="tcn-node-main tcn-inbox-main" onClick={onOpen} disabled={!onOpen} aria-label={`${NODE_KIND_TITLES.ai_inbox}: ${summary}`}>
        <span className="tcn-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>
        {isCompact(node.size) ? null : (
          <span className="tcn-inbox-text">
            <span className="tcn-node-label">{NODE_KIND_TITLES.ai_inbox}</span>
            <span className="tcn-node-sub">{summary}</span>
          </span>
        )}
      </button>
    </div>
  );
}
